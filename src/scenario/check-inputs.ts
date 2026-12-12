import type { GraphQLClient } from '~~/src/core'
import { applyExactFeedVersions, unavailableFeedVersionsProblem } from '~~/src/tl'
import { censusDatasetByNameQuery, geographyIdsQuery, missingGeographiesProblem } from '~~/src/tl/census'
import { feedVersionsById } from './phases/feed-versions'
import type { ScenarioConfig } from './scenario'

// What keeps a config from running as it reads, each as a sentence, or why
// the check couldn't finish
export type InputCheck = { problems: string[] } | { error: string }

// Checks a config's census datasets, its census geographies against its
// geography dataset, and the feed versions it lists
export async function checkInputs (config: ScenarioConfig, client: GraphQLClient): Promise<InputCheck> {
  const problems: string[] = []

  const geoDataset = await datasetExists(config.geoDatasetName, client)
  if ('error' in geoDataset) {
    return { error: `Couldn't check the query's census datasets: ${geoDataset.error}` }
  }
  if (!geoDataset.exists) {
    problems.push(`The query's census geography dataset, ${config.geoDatasetName}, isn't available.`)
  }
  if (config.tableDatasetName) {
    const tableDataset = await datasetExists(config.tableDatasetName, client)
    if ('error' in tableDataset) {
      return { error: `Couldn't check the query's census datasets: ${tableDataset.error}` }
    }
    if (!tableDataset.exists) {
      problems.push(`The query's census demographics dataset, ${config.tableDatasetName}, isn't available.`)
    }
  }

  // A dataset that doesn't exist holds none of the geographies, which the
  // problem above already says
  const ids = config.geographyIds ?? []
  if (geoDataset.exists && !config.polygon?.coordinates.length && ids.length > 0) {
    const result = await client.query<{ census_datasets: { geographies: { id: number }[] }[] }>(
      geographyIdsQuery,
      { geography_ids: ids, dataset_name: config.geoDatasetName },
    ).then(resp => ({ resp }), (e: unknown) => ({ error: errorText(e) }))
    if ('error' in result) {
      return { error: `Couldn't check the query's census geographies: ${result.error}` }
    }
    const found = new Set((result.resp.data?.census_datasets?.[0]?.geographies || []).map(g => Number(g.id)))
    const problem = missingGeographiesProblem(ids, found, config.geoDatasetName)
    if (problem) {
      problems.push(problem)
    }
  }

  const listed = new Map(Object.entries(config.feedVersionOverrides ?? {}))
  const result = await feedVersionsById([...listed.values()], client)
    .then(byId => ({ byId }), (e: unknown) => ({ error: errorText(e) }))
  if ('error' in result) {
    return { error: `Couldn't check the query's feed versions: ${result.error}` }
  }
  const { unavailable } = applyExactFeedVersions(listed, result.byId)
  if (unavailable.length > 0) {
    problems.push(unavailableFeedVersionsProblem(unavailable))
  }
  return { problems }
}

// Whether a census dataset has this name, or why the request failed
async function datasetExists (name: string, client: GraphQLClient): Promise<{ exists: boolean } | { error: string }> {
  return client.query<{ census_datasets: { id: number }[] }>(censusDatasetByNameQuery, { name })
    .then(resp => ({ exists: (resp.data?.census_datasets?.length ?? 0) > 0 }), (e: unknown) => ({ error: errorText(e) }))
}

function errorText (e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}
