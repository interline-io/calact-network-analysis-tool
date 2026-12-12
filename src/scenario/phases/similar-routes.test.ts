import { describe, it, expect, beforeAll } from 'vitest'
import { compareSimilarRoutes, routeRuns, runSimilarRoutesPhase } from './similar-routes'
import { apiFetch, BasicGraphQLClient, parseBbox, parseDate, SCENARIO_DEFAULTS, serviceDayStart, type GraphQLClient } from '~~/src/core'
import { ScenarioDataReceiver, ScenarioFetcher, type ScenarioConfig, type ScenarioData, type ScenarioProgress } from '~~/src/scenario'
import type { RouteRuns, TripRun } from '../route-match'
import type { RouteTripStartsTrip } from '~~/src/tl'

const LA = 'America/Los_Angeles'
const stop = (lon: number, lat: number) => ({ geometry: { type: 'Point' as const, coordinates: [lon, lat] } })

function trip (serviceDates: string[], departure: string | null, frequencies?: RouteTripStartsTrip['frequencies']) {
  return { service_dates: serviceDates, stop_times: [{ departure_time: departure, stop: stop(-123.26, 44.56) }], frequencies }
}

describe('routeRuns', () => {
  it('places each date\'s run at its first departure, in the agency\'s timezone', () => {
    const runs = routeRuns([trip(['2025-11-17', '2025-11-18'], '08:00:00')], LA, new Set(['2025-11-17', '2025-11-18']))
    expect(runs.counted.map(r => r.start)).toEqual([
      serviceDayStart('2025-11-17', LA) + 8 * 3600,
      serviceDayStart('2025-11-18', LA) + 8 * 3600,
    ])
    expect(runs.counted[0]!.firstStop).toEqual([-123.26, 44.56])
    expect(runs.around).toEqual([])
  })

  it('counts a run on the calendar date it leaves', () => {
    // 24:15 on the 16th leaves on the 17th, which is asked for; 24:15 on the
    // 17th leaves on the 18th, which is not, so it can only be matched.
    const runs = routeRuns([trip(['2025-11-16', '2025-11-17'], '24:15:00')], LA, new Set(['2025-11-17']))
    expect(runs.counted.map(r => r.start)).toEqual([serviceDayStart('2025-11-16', LA) + 24.25 * 3600])
    expect(runs.around.map(r => r.start)).toEqual([serviceDayStart('2025-11-17', LA) + 24.25 * 3600])
  })

  it('gives a frequency-based trip one run per start', () => {
    const frequencies = [{ start_time: '06:00:00', end_time: '07:00:00', headway_secs: 1800, trip: { stop_times: [{ departure_time: '06:00:00' }] } }]
    const runs = routeRuns([trip(['2025-11-17'], '06:00:00', frequencies)], LA, new Set(['2025-11-17']))
    const day = serviceDayStart('2025-11-17', LA)
    expect(runs.counted.map(r => r.start - day)).toEqual([6 * 3600, 6.5 * 3600, 7 * 3600])
  })

  it('leaves out a trip without a timed first stop', () => {
    const runs = routeRuns([trip(['2025-11-17'], null)], LA, new Set(['2025-11-17']))
    expect(runs).toEqual({ counted: [], around: [] })
  })

  it('places the same local time in two timezones three hours apart', () => {
    const dates = new Set(['2025-11-17'])
    const la = routeRuns([trip(['2025-11-17'], '08:00:00')], LA, dates)
    const ny = routeRuns([trip(['2025-11-17'], '08:00:00')], 'America/New_York', dates)
    expect(la.counted[0]!.start - ny.counted[0]!.start).toBe(3 * 3600)
  })
})

describe('compareSimilarRoutes', () => {
  const at = (h: number): TripRun => ({ start: 1_700_000_000 + h * 3600, firstStop: [-123.26, 44.56] })
  const runs = (...hours: number[]): RouteRuns => ({ counted: hours.map(at), around: [] })

  it('compares a route with each row of another feed', () => {
    // f-whole has the line as one row; f-branches splits it into two.
    const result = new Map(compareSimilarRoutes([
      { id: 1, onestopId: 'r-line', feed: 'f-whole', runs: runs(8, 9, 10, 11) },
      { id: 2, onestopId: 'r-line', feed: 'f-branches', runs: runs(8, 9) },
      { id: 3, onestopId: 'r-line', feed: 'f-branches', runs: runs(10, 11) },
    ]))
    expect(result.get(1)).toEqual([
      { routeId: 2, trips: 4, otherTrips: 2, matchedTrips: 2, relationship: 'SUPERSET' },
      { routeId: 3, trips: 4, otherTrips: 2, matchedTrips: 2, relationship: 'SUPERSET' },
    ])
    // Rows of one feed are not compared with each other.
    expect(result.get(2)).toEqual([
      { routeId: 1, trips: 2, otherTrips: 4, matchedTrips: 2, relationship: 'SUBSET' },
    ])
  })

  it('gives no entry to a route no other feed shares', () => {
    const result = compareSimilarRoutes([
      { id: 1, onestopId: 'r-a', feed: 'f-one', runs: runs(8) },
      { id: 2, onestopId: 'r-a', feed: 'f-one', runs: runs(8) },
      { id: 3, onestopId: 'r-b', feed: 'f-two', runs: runs(8) },
    ])
    expect(result).toEqual([])
  })
})

// Against the fixture tlserver (`./docker/reset-test-services.sh`), as the
// browse and WSDOT goldens. Re-record deliberately when the dumps are rebuilt.
describe('similar-routes phase (integration)', () => {
  const client = () => new BasicGraphQLClient(
    (process.env.TRANSITLAND_API_BASE || 'http://localhost:28080') + '/query',
    apiFetch(''),
  )

  async function compared (bbox: string): Promise<{ data: ScenarioData, lines: string[] }> {
    const config: ScenarioConfig = {
      ...SCENARIO_DEFAULTS,
      reportName: 'similar-routes',
      bbox: parseBbox(bbox),
      startDate: parseDate('2025-11-17'),
      endDate: parseDate('2025-11-23'),
      geographyIds: [],
      stopBufferRadius: 0,
      includeRouteGeometry: false,
    }
    const receiver = new ScenarioDataReceiver({}, { onStopDepartures: () => {} })
    await new ScenarioFetcher(config, client(), p => receiver.onProgress(p), {
      plan: ['feed-versions', 'stops', 'routes', 'similar-routes'],
    }).fetch()
    const data = receiver.getCurrentData()
    const byId = new Map(data.routes.map(r => [r.id, r]))
    const name = (id: number) => `${byId.get(id)?.feed_version.feed.onestop_id}:${byId.get(id)?.route_short_name}`
    const lines: string[] = []
    for (const [id, entries] of data.similarRoutes ?? []) {
      for (const e of entries) {
        lines.push(`${name(id)} -> ${name(e.routeId)}: ${e.relationship} ${e.matchedTrips}/${e.trips} of ${e.otherTrips}`)
      }
    }
    return { data, lines: lines.sort() }
  }

  let astoria: Awaited<ReturnType<typeof compared>>
  let portland: Awaited<ReturnType<typeof compared>>
  beforeAll(async () => {
    ;[astoria, portland] = await Promise.all([
      compared('-123.95,46.13,-123.80,46.21'),
      compared('-122.69075,45.51358,-122.66809,45.53306'),
    ])
  }, 300000)

  it('reports Tillamook\'s duplicates of Sunset Empire\'s routes, and its route 15 as only partly the same', () => {
    // Tillamook's feed also carries Sunset Empire's 101, 10, 20, 15 and PC.
    // All but 15 run the same trips as in Sunset Empire's own feed.
    const tillamook = 'f-c20-tillamook~or~us'
    const setd = 'f-c0p-sunsetempiretransportationdistrict'
    expect(astoria.lines.filter(l => l.startsWith(tillamook))).toEqual([
      `${tillamook}:10 -> ${setd}:10: SAME_TRIPS 30/30 of 30`,
      `${tillamook}:101 -> ${setd}:101: SAME_TRIPS 80/80 of 80`,
      `${tillamook}:15 -> ${setd}:15: PARTIAL 20/80 of 80`,
      `${tillamook}:20 -> ${setd}:20: SAME_TRIPS 60/60 of 60`,
      `${tillamook}:PC -> ${setd}:PC: SAME_TRIPS 20/20 of 20`,
    ])
    // Each side reports the pair.
    expect(astoria.lines).toHaveLength(10)
  })

  it('compares only routes another feed shares, and says so when it ran', () => {
    // Columbia County Rider's route 1 is in its own feed and Tillamook's; no
    // other route downtown is.
    expect(portland.lines).toEqual([
      'f-c20-columbiacountyrider:1 -> f-c20-tillamook~or~us:1: SAME_TRIPS 20/20 of 20',
      'f-c20-tillamook~or~us:1 -> f-c20-columbiacountyrider:1: SAME_TRIPS 20/20 of 20',
    ])
    expect(portland.data.similarRoutes?.size).toBe(2)
    expect(portland.data.routes.length).toBeGreaterThan(2)
  })

  it('sends no comparisons when a request fails, rather than compare part of the trips', async () => {
    // Astoria's candidates two to a request, the second of which fails.
    const real = client()
    let calls = 0
    const failing: GraphQLClient = {
      query: (query, variables) => ++calls === 2 ? Promise.reject(new Error('request failed')) : real.query(query, variables),
    }
    const events: ScenarioProgress[] = []
    const errors: unknown[] = []
    await runSimilarRoutesPhase(
      { routeIds: [...astoria.data.similarRoutes!.keys()], startDate: parseDate('2025-11-17'), endDate: parseDate('2025-11-23'), routeBatchSize: 2 },
      failing,
      (event) => { events.push(event) },
      { onError: error => errors.push(error) },
    )
    expect(errors).toHaveLength(1)
    expect(events.filter(e => e.partialData?.similarRoutes)).toEqual([])
  })
})
