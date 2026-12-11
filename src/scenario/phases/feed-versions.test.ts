import { beforeAll, describe, it, expect } from 'vitest'
import { apiFetch, BasicGraphQLClient, convertBbox, parseBbox, SCENARIO_DEFAULTS } from '~~/src/core'
import { feedVersionQuery, type FeedGql, type UnavailableFeedVersion } from '~~/src/tl'
import type { ScenarioProgress } from '../scenario'
import { runFeedVersionsPhase, type FeedVersionsPhaseConfig, type FeedVersionsPhaseResult } from './feed-versions'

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
