import { beforeAll, describe, it, expect } from 'vitest'
import { apiFetch, BasicGraphQLClient, convertBbox, parseBbox, SCENARIO_DEFAULTS } from '~~/src/core'
import { feedVersionQuery, geographySearchQuery, type FeedGql, type UnavailableFeedVersion } from '~~/src/tl'
import type { ScenarioProgress } from '../scenario'
import { checkInputs, runFeedVersionsPhase, type FeedVersionsPhaseConfig, type FeedVersionsPhaseResult } from './feed-versions'

// Downtown Portland, where the fixture holds several feeds
const BBOX = parseBbox('-122.69075,45.51358,-122.66809,45.53306')
const TRIMET = 'f-c20-trimet'
const CTRAN = 'f-c20g-c~tran'
// The largest GraphQL Int, which no feed version has
const MISSING_ID = 2147483647

function integrationClient (): BasicGraphQLClient {
  return new BasicGraphQLClient(
    (process.env.TRANSITLAND_API_BASE || 'http://localhost:28080') + '/query',
    apiFetch(''),
  )
}

function exactConfig (listed: Record<string, number>): FeedVersionsPhaseConfig {
  return {
    bbox: BBOX,
    geoDatasetName: SCENARIO_DEFAULTS.geoDatasetName,
    feedVersionOverrides: listed,
    exactFeedVersions: true,
  }
}

// The versions a result holds as `onestop_id:id`, or the ones it refused
function describeResult (result: FeedVersionsPhaseResult): string[] | UnavailableFeedVersion[] {
  return 'refusal' in result
    ? result.unavailable
    : result.feedVersions.map(fv => `${fv.feed.onestop_id}:${Number(fv.id)}`)
}

describe('exact feed versions (integration)', () => {
  const client = integrationClient()
  // Each fixture feed's active version in the box, by Onestop ID
  const active = new Map<string, number>()

  beforeAll(async () => {
    const resp = await client.query<{ feeds: FeedGql[] }>(feedVersionQuery, { where: { bbox: convertBbox(BBOX) }, limit: 100, after: 0 })
    for (const feed of resp.data?.feeds || []) {
      const fv = feed.feed_state?.feed_version
      if (fv) {
        active.set(feed.onestop_id, Number(fv.id))
      }
    }
    // The box holds other feeds too, so a search would find more than the list
    expect(active.has(TRIMET)).toBe(true)
    expect(active.has(CTRAN)).toBe(true)
  })

  it('runs only the listed versions', async () => {
    const trimet = active.get(TRIMET)!
    const sent: ScenarioProgress[] = []
    const result = await runFeedVersionsPhase(exactConfig({ [TRIMET]: trimet }), client, (p) => { sent.push(p) })
    expect(describeResult(result)).toEqual([`${TRIMET}:${trimet}`])
    expect(sent.flatMap(p => p.partialData?.feedVersions ?? []).map(fv => fv.feed.onestop_id)).toEqual([TRIMET])
  })

  it('refuses a listed version that does not exist, and emits nothing', async () => {
    const sent: ScenarioProgress[] = []
    const result = await runFeedVersionsPhase(exactConfig({ [TRIMET]: active.get(TRIMET)!, [CTRAN]: MISSING_ID }), client, (p) => { sent.push(p) })
    expect(describeResult(result)).toEqual([{ onestop_id: CTRAN, fv_id: MISSING_ID, reason: 'not-found' }])
    expect(sent).toEqual([])
  })

  it('refuses a listed version that belongs to another feed', async () => {
    const ctran = active.get(CTRAN)!
    const result = await runFeedVersionsPhase(exactConfig({ [TRIMET]: ctran }), client, () => {})
    expect(describeResult(result)).toEqual([{ onestop_id: TRIMET, fv_id: ctran, reason: 'not-found' }])
  })
})

describe('census geographies (integration)', () => {
  const client = integrationClient()
  // Multnomah County, looked up by geoid: ids depend on load order
  let multnomah = 0

  beforeAll(async () => {
    const resp = await client.query<{ census_datasets: { geographies: { id: number, geoid: string }[] }[] }>(
      geographySearchQuery,
      { search: 'Multnomah', layer: 'county', dataset_name: SCENARIO_DEFAULTS.geoDatasetName, limit: 100 },
    )
    multnomah = resp.data?.census_datasets[0]?.geographies.find(g => g.geoid === '0500000US41051')?.id ?? 0
    expect(multnomah).toBeGreaterThan(0)
  })

  function areaConfig (geographyIds: number[], geoDatasetName: string = SCENARIO_DEFAULTS.geoDatasetName): FeedVersionsPhaseConfig {
    return { bbox: BBOX, geographyIds, geoDatasetName }
  }

  it('searches around census geographies that are all in the dataset', async () => {
    const result = await runFeedVersionsPhase(areaConfig([multnomah]), client, () => {})
    expect(result).not.toHaveProperty('refusal')
    expect(describeResult(result)).toContainEqual(expect.stringMatching(`^${TRIMET}:`))
  })

  it('refuses when one of the census geographies isn\'t in the dataset, and emits nothing', async () => {
    const sent: ScenarioProgress[] = []
    const result = await runFeedVersionsPhase(areaConfig([multnomah, MISSING_ID]), client, (p) => { sent.push(p) })
    expect('refusal' in result && result.refusal).toBe('1 of the query\'s 2 census geographies isn\'t in the tiger2021 dataset.')
    expect(sent).toEqual([])
  })

  // As when a run picks a dataset other than the one that holds its geographies
  it('refuses census geographies from another dataset rather than search the box', async () => {
    const result = await runFeedVersionsPhase(areaConfig([multnomah], 'acsdt5y2021'), client, () => {})
    expect('refusal' in result && result.refusal).toBe('The query\'s census geography isn\'t in the acsdt5y2021 dataset.')
  })

  it('finds no problems with inputs that can run', async () => {
    const resp = await client.query<{ feeds: FeedGql[] }>(feedVersionQuery, { where: { bbox: convertBbox(BBOX) }, limit: 100, after: 0 })
    const trimet = Number(resp.data?.feeds.find(f => f.onestop_id === TRIMET)?.feed_state?.feed_version?.id)
    expect(trimet).toBeGreaterThan(0)
    const check = await checkInputs({ ...areaConfig([multnomah]), feedVersionOverrides: { [TRIMET]: trimet }, exactFeedVersions: true }, client)
    expect(check).toEqual({ problems: [] })
  })

  it('names the census geographies and frozen feed versions that keep inputs from running', async () => {
    const check = await checkInputs({ ...areaConfig([multnomah, MISSING_ID]), feedVersionOverrides: { [CTRAN]: MISSING_ID }, exactFeedVersions: true }, client)
    expect(check).toEqual({ problems: [
      '1 of the query\'s 2 census geographies isn\'t in the tiger2021 dataset.',
      `1 of the feed versions this query lists isn't available: ${CTRAN}:${MISSING_ID} (not found).`,
    ] })
  })

  // The run uses a pick only for a feed in its area, and the area may have moved
  it('leaves ordinary picks to the run', async () => {
    const check = await checkInputs({ ...areaConfig([multnomah]), feedVersionOverrides: { [CTRAN]: MISSING_ID } }, client)
    expect(check).toEqual({ problems: [] })
  })

  it('reports a request that fails as an error, not a problem with the inputs', async () => {
    const unreachable = new BasicGraphQLClient('http://localhost:1/query', apiFetch(''), { maxRetries: 0 })
    const check = await checkInputs(areaConfig([multnomah]), unreachable)
    expect(check).toHaveProperty('error')
    expect(check).not.toHaveProperty('problems')
  })
})
