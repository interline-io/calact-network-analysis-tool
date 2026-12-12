// Phase 1: the feed versions a run uses, the active ones in the query area or
// exactly those a query lists. Everything downstream takes feed version sha1s
// (stops, flex) as input.

import { convertBbox, mergePolygons, polygonBbox, type Bbox, type GraphQLClient, type QueryArea } from '~~/src/core'
import {
  applyExactFeedVersions,
  applyFeedVersionOverrides,
  feedVersionQuery,
  feedVersionsByIdsQuery,
  unavailableFeedVersionsProblem,
  type FeedGql,
  type FeedVersion,
  type FeedVersionSummaryRow,
  type UnavailableFeedVersion,
} from '~~/src/tl'
import { geographyIdsQuery, geographyLayerQuery, missingGeographiesProblem } from '~~/src/tl/census'
import { isRunRefusal, type RunRefusal } from '../progress-stream'
import { phaseDone, type PhaseEmit } from './common'

const FEED_VERSION_PAGE_SIZE = 100

export interface FeedVersionsPhaseConfig extends QueryArea {
  geoDatasetName: string
  // Picker overrides: onestop_id → fv_id. Record (not Map) for BFF JSON.
  feedVersionOverrides?: Record<string, number>
  // Picker-excluded onestop_ids. Dropped before any stop/route fetch.
  excludedFeeds?: string[]
  // Run the versions in feedVersionOverrides and no others, without
  // searching the area for feeds.
  exactFeedVersions?: boolean
}

// Why a run can't go on: its census geographies aren't all in its dataset, or
// feed versions it lists aren't available
export interface FeedVersionsRefusal extends RunRefusal {
  // The listed versions it can't use, if any
  unavailable: UnavailableFeedVersion[]
}

// The feed versions a run uses, or why the run can't go on
export type FeedVersionsPhaseResult = { feedVersions: FeedVersion[] } | FeedVersionsRefusal

// The bbox to search for feeds: one around the query polygon, around the
// census geographies, or the user's; or why the run can't go on
async function resolveSearchBbox (
  config: QueryArea & { geoDatasetName: string },
  client: GraphQLClient,
): Promise<Bbox | FeedVersionsRefusal | undefined> {
  if (config.polygon?.coordinates.length) {
    return polygonBbox(config.polygon)
  }
  const ids = config.geographyIds ?? []
  if (ids.length === 0) {
    return config.bbox
  }

  const geogResponse = await client.query<{ census_datasets: { geographies: { id: number, geometry: GeoJSON.Polygon | GeoJSON.MultiPolygon }[] }[] }>(
    geographyLayerQuery,
    {
      geography_ids: ids,
      include_geographies: true,
      dataset_name: config.geoDatasetName
    }
  )
  const geographies = geogResponse.data?.census_datasets?.[0]?.geographies || []
  const problem = missingGeographiesProblem(ids, new Set(geographies.map(g => Number(g.id))), config.geoDatasetName)
  if (problem) {
    return { refusal: problem, unavailable: [] }
  }
  return polygonBbox(mergePolygons(geographies.map(g => g.geometry).filter(Boolean)))
}

// What keeps a config from running as it reads, each as a sentence, or why
// the check couldn't finish
export type InputCheck = { problems: string[] } | { error: string }

// Checks a config's census geographies against its dataset, and its frozen
// feed versions. Ordinary picks are left to the run, which uses only those of
// feeds in its area.
export async function checkInputs (config: FeedVersionsPhaseConfig, client: GraphQLClient): Promise<InputCheck> {
  const problems: string[] = []
  const ids = config.geographyIds ?? []
  if (!config.polygon?.coordinates.length && ids.length > 0) {
    const result = await client.query<{ census_datasets: { geographies: { id: number }[] }[] }>(
      geographyIdsQuery,
      { geography_ids: ids, dataset_name: config.geoDatasetName },
    ).then(resp => ({ resp }), (e: unknown) => ({ error: e instanceof Error ? e.message : String(e) }))
    if ('error' in result) {
      return { error: `Couldn't check the query's census geographies: ${result.error}` }
    }
    const found = new Set((result.resp.data?.census_datasets?.[0]?.geographies || []).map(g => Number(g.id)))
    const problem = missingGeographiesProblem(ids, found, config.geoDatasetName)
    if (problem) {
      problems.push(problem)
    }
  }
  if (config.exactFeedVersions) {
    const listed = new Map(Object.entries(config.feedVersionOverrides ?? {}))
    const result = await feedVersionsById([...listed.values()], client)
      .then(byId => ({ byId }), (e: unknown) => ({ error: e instanceof Error ? e.message : String(e) }))
    if ('error' in result) {
      return { error: `Couldn't check the query's feed versions: ${result.error}` }
    }
    const { unavailable } = applyExactFeedVersions(listed, result.byId)
    if (unavailable.length > 0) {
      problems.push(unavailableFeedVersionsProblem(unavailable))
    }
  }
  return { problems }
}

// The feed versions with these ids, by id. An empty list sends no request,
// since the query would then return arbitrary versions.
async function feedVersionsById (ids: number[], client: GraphQLClient): Promise<Map<number, FeedVersionSummaryRow>> {
  const byId = new Map<number, FeedVersionSummaryRow>()
  if (ids.length === 0) {
    return byId
  }
  const resp = await client.query<{ feed_versions: FeedVersionSummaryRow[] }>(feedVersionsByIdsQuery, { ids })
  for (const fv of resp.data?.feed_versions || []) {
    // fv.id arrives as a string from GraphQL
    byId.set(Number(fv.id), fv)
  }
  return byId
}

// GraphQL lookup + warning surfacing wrapped around applyFeedVersionOverrides
// (pure projection, tested separately). Returns warnings for the caller to
// attach to its progress emission.
async function resolveFeedVersionsForScenario (
  config: FeedVersionsPhaseConfig,
  allFeeds: FeedGql[],
  client: GraphQLClient,
): Promise<{ feedVersions: FeedVersion[], warnings: string[] }> {
  const overrides = new Map<string, number>(
    config.feedVersionOverrides ? Object.entries(config.feedVersionOverrides) : []
  )
  const excluded = new Set<string>(config.excludedFeeds || [])

  const needed: number[] = []
  for (const f of allFeeds) {
    if (excluded.has(f.onestop_id)) { continue }
    const id = overrides.get(f.onestop_id)
    if (id != null) { needed.push(id) }
  }
  const overrideById = await feedVersionsById(needed, client)

  const { feedVersions, missing } = applyFeedVersionOverrides(allFeeds, overrides, excluded, overrideById)
  const warnings: string[] = []
  if (missing.length > 0) {
    const msg = `Could not resolve ${missing.length} pinned feed version(s): ${missing.map(m => `${m.onestop_id}:${m.fv_id}`).join(', ')}`
    console.warn(`[Scenario] ${msg}`)
    warnings.push(msg)
  }
  return { feedVersions, warnings }
}

// The versions an exact run uses: the listed ones, each looked up by id, or
// why the run can't use them
async function fetchExactFeedVersions (
  listed: Record<string, number>,
  client: GraphQLClient,
): Promise<FeedVersionsPhaseResult> {
  const picks = new Map(Object.entries(listed))
  const byId = await feedVersionsById([...picks.values()], client)
  const { feedVersions, unavailable } = applyExactFeedVersions(picks, byId)
  if (unavailable.length === 0) {
    return { feedVersions }
  }
  return { refusal: unavailableFeedVersionsProblem(unavailable), unavailable }
}

// Fetch active feed versions in the specified area, or exactly the listed ones
export async function runFeedVersionsPhase (
  config: FeedVersionsPhaseConfig,
  client: GraphQLClient,
  emit: PhaseEmit,
): Promise<FeedVersionsPhaseResult> {
  let feedVersions: FeedVersion[]
  let warnings: string[] = []
  if (config.exactFeedVersions) {
    const exact = await fetchExactFeedVersions(config.feedVersionOverrides ?? {}, client)
    if ('refusal' in exact) {
      return exact
    }
    feedVersions = exact.feedVersions
  } else {
    const found = await searchFeedVersions(config, client)
    if ('refusal' in found) {
      return found
    }
    ({ feedVersions, warnings } = found)
  }
  console.log(`Found ${feedVersions.length} feed versions`)
  for (const fv of feedVersions) {
    console.log(`    ${fv.feed?.onestop_id} ${fv.sha1}`)
  }

  await emit({
    currentStage: 'feed-versions',
    partialData: { feedVersions },
    warnings: warnings.length > 0 ? warnings : undefined,
    phaseProgress: phaseDone('feed-versions'),
  })

  return { feedVersions }
}

// Fetch active feed versions in the specified area
async function searchFeedVersions (
  config: FeedVersionsPhaseConfig,
  client: GraphQLClient,
): Promise<{ feedVersions: FeedVersion[], warnings: string[] } | FeedVersionsRefusal> {
  const searchBbox = await resolveSearchBbox(config, client)
  if (isRunRefusal(searchBbox)) {
    return searchBbox
  }

  // Fail fast rather than paginate the world: with no bbox the feeds query
  // is unbounded and would return every feed in the system.
  if (!searchBbox) {
    throw new Error('[FeedVersions] No search area: bbox missing and the polygon or geographyIds resolved to no geometries')
  }

  // Use the bbox (either user-specified or computed around admin boundaries)
  // to query feed versions. Paginate to ensure we get all feeds (API default
  // limit is 100).
  const bboxForQuery = convertBbox(searchBbox)
  const allFeeds: FeedGql[] = []
  let after = 0
  while (true) {
    const variables = { where: { bbox: bboxForQuery }, limit: FEED_VERSION_PAGE_SIZE, after }
    const response = await client.query<{ feeds: FeedGql[] }>(feedVersionQuery, variables)
    const page = response.data?.feeds || []
    allFeeds.push(...page)
    if (page.length < FEED_VERSION_PAGE_SIZE) {
      break
    }
    const nextAfter = parseInt(page[page.length - 1]!.id, 10)
    if (!Number.isInteger(nextAfter)) {
      throw new Error(`[FeedVersions] Invalid pagination cursor: id="${page[page.length - 1]!.id}" did not parse as an integer`)
    }
    after = nextAfter
  }

  return resolveFeedVersionsForScenario(config, allFeeds, client)
}
