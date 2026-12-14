import { beforeAll, describe, it, expect } from 'vitest'
import { apiFetch, BasicGraphQLClient, convertBbox, parseBbox, SCENARIO_DEFAULTS } from '~~/src/core'
import { feedVersionQuery, geographySearchQuery, type FeedGql } from '~~/src/tl'
import { checkInputs } from './check-inputs'
import type { ScenarioConfig } from './scenario'

// Downtown Portland, where the fixture holds several feeds
const BBOX = parseBbox('-122.69075,45.51358,-122.66809,45.53306')
const TRIMET = 'f-c20-trimet'
const CTRAN = 'f-c20g-c~tran'
// The largest GraphQL Int, which no feed version or census geography has
const MISSING_ID = 2147483647

function integrationClient (): BasicGraphQLClient {
  return new BasicGraphQLClient(
    (process.env.TRANSITLAND_API_BASE || 'http://localhost:28080') + '/query',
    apiFetch(''),
  )
}

describe('checkInputs (integration)', () => {
  const client = integrationClient()
  // Multnomah County, looked up by geoid: ids depend on load order
  let multnomah = 0
  // TriMet's active version
  let trimet = 0

  beforeAll(async () => {
    const geographies = await client.query<{ census_datasets: { geographies: { id: number, geoid: string }[] }[] }>(
      geographySearchQuery,
      { search: 'Multnomah', layer: 'county', dataset_name: SCENARIO_DEFAULTS.geoDatasetName, limit: 100 },
    )
    multnomah = geographies.data?.census_datasets[0]?.geographies.find(g => g.geoid === '0500000US41051')?.id ?? 0
    expect(multnomah).toBeGreaterThan(0)
    const feeds = await client.query<{ feeds: FeedGql[] }>(feedVersionQuery, { where: { bbox: convertBbox(BBOX) }, limit: 100, after: 0 })
    trimet = Number(feeds.data?.feeds.find(f => f.onestop_id === TRIMET)?.feed_state?.feed_version?.id)
    expect(trimet).toBeGreaterThan(0)
  })

  // A query over Multnomah County with the default datasets
  function config (changes: Partial<ScenarioConfig> = {}): ScenarioConfig {
    return {
      reportName: 'check',
      bbox: BBOX,
      geographyIds: [multnomah],
      geoDatasetName: SCENARIO_DEFAULTS.geoDatasetName,
      tableDatasetName: SCENARIO_DEFAULTS.tableDatasetName,
      ...changes,
    }
  }

  it('finds no problems with inputs that can run', async () => {
    const check = await checkInputs(config({ feedVersionOverrides: { [TRIMET]: trimet }, exactFeedVersions: true }), client)
    expect(check).toEqual({ problems: [] })
  })

  it('names the census geographies and frozen feed versions that keep inputs from running', async () => {
    const check = await checkInputs(config({ geographyIds: [multnomah, MISSING_ID], feedVersionOverrides: { [CTRAN]: MISSING_ID }, exactFeedVersions: true }), client)
    expect(check).toEqual({ problems: [
      '1 of the query\'s 2 census geographies isn\'t in the tiger2021 dataset.',
      `1 of the feed versions this query lists isn't available: ${CTRAN}:${MISSING_ID} (not found).`,
    ] })
  })

  it('checks ordinary picks as it checks frozen ones', async () => {
    const check = await checkInputs(config({ feedVersionOverrides: { [CTRAN]: MISSING_ID } }), client)
    expect(check).toEqual({ problems: [
      `1 of the feed versions this query lists isn't available: ${CTRAN}:${MISSING_ID} (not found).`,
    ] })
  })

  it('names census datasets that aren\'t available, without a problem for each geography', async () => {
    const check = await checkInputs(config({ geoDatasetName: 'tiger1999', tableDatasetName: 'acsdt5y1999' }), client)
    expect(check).toEqual({ problems: [
      'The query\'s census geography dataset, tiger1999, isn\'t available.',
      'The query\'s census demographics dataset, acsdt5y1999, isn\'t available.',
    ] })
  })

  it('reports a request that fails as an error, not a problem with the inputs', async () => {
    const unreachable = new BasicGraphQLClient('http://localhost:1/query', apiFetch(''), { maxRetries: 0 })
    const check = await checkInputs(config(), unreachable)
    expect(check).toHaveProperty('error')
    expect(check).not.toHaveProperty('problems')
  })
})
