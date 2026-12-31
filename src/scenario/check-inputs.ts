import { queryAreaVariables, type GraphQLClient, type UsageLimit } from '~~/src/core'
import { censusDatasetByNameQuery, geographyIdsQuery, missingGeographiesProblem } from '~~/src/tl/census'
import { fetchExactFeedVersions } from './phases/feed-versions'
import type { ScenarioConfig } from './scenario'

// What keeps a config from running as it reads, each as a sentence, or why
// the check couldn't finish, with the usage limit when that's what refused it
export type InputCheck = { problems: string[] } | { error: string, usageLimit?: UsageLimit }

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
  const ids = queryAreaVariables(config).geographyIds
  if (geoDataset.exists && ids) {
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

  const listed = await fetchExactFeedVersions(config.feedVersionOverrides ?? {}, client)
    .then(exact => ({ exact }), (e: unknown) => ({ error: errorText(e) }))
  if ('error' in listed) {
    return { error: `Couldn't check the query's feed versions: ${listed.error}` }
  }
  if ('refusal' in listed.exact) {
    problems.push(listed.exact.refusal)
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
