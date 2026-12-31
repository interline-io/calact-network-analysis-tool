import { describe, it, expect } from 'vitest'
import { applyScenarioResultFilter } from './scenario-filter'
import { StopDepartureCache } from '../tl/departure-cache'
import { FlexDepartureCache } from '../tl/flex-departure-cache'
import type { ScenarioConfig, ScenarioData, ScenarioFilter } from './scenario'
import type { StopCluster } from './phases/cluster-groups'
import type { RouteGql } from '../tl/route'
import type { StopGql } from '../tl/stop'
import type { RouteTripRelationship } from './route-match'
import type { SimilarRoute } from './phases/similar-routes'
import type { FlexAreaFeature } from '../tl/flex'

// Mon 2024-01-15 to Fri 2024-01-19.
const config: ScenarioConfig = {
  reportName: 'test',
  startDate: new Date('2024-01-15T00:00:00'),
  endDate: new Date('2024-01-19T00:00:00'),
  geoDatasetName: 'test',
}
const DATES = ['2024-01-15', '2024-01-16', '2024-01-17', '2024-01-18', '2024-01-19']
const H = 3600

function makeRoute (id: number, feed: string, agencyId: number): RouteGql {
  return {
    id,
    route_id: `route-${id}`,
    route_short_name: `R${id}`,
    route_long_name: '',
    route_type: 3,
    agency: { id: agencyId, agency_id: `agency-${agencyId}`, agency_name: `Agency ${agencyId}` },
    feed_version: { sha1: `sha1-${feed}`, feed: { onestop_id: feed } },
  }
}

// Each route's comparisons, as the similar-routes phase reports them; makeData
// gathers them into ScenarioData.similarRoutes.
const comparisons = new WeakMap<RouteGql, SimilarRoute[]>()

function compare (route: RouteGql, ...entries: SimilarRoute[]) {
  comparisons.set(route, [...(comparisons.get(route) || []), ...entries])
}

// The relationship as each side reports it, with the same trips matched on each.
function pair (a: RouteGql, b: RouteGql, rel: RouteTripRelationship, tripsA: number, tripsB: number, matched: number) {
  const back: Partial<Record<RouteTripRelationship, RouteTripRelationship>> = { SUBSET: 'SUPERSET', SUPERSET: 'SUBSET' }
  compare(a, { routeId: b.id, relationship: rel, trips: tripsA, otherTrips: tripsB, matchedTrips: matched })
  compare(b, { routeId: a.id, relationship: back[rel] || rel, trips: tripsB, otherTrips: tripsA, matchedTrips: matched })
}

// Route 1 in f-a and route 2 in f-b, running the same 5 trips.
function sameTripsPair (): [RouteGql, RouteGql] {
  const a = makeRoute(1, 'f-a', 1)
  const b = makeRoute(2, 'f-b', 2)
  pair(a, b, 'SAME_TRIPS', 5, 5, 5)
  return [a, b]
}

function makeStop (id: number, feed: string, routes: Array<[routeId: number, agencyId: number]>): StopGql {
  return {
    id,
    geometry: { type: 'Point', coordinates: [-123.1, 44.6] },
    location_type: 0,
    stop_id: `stop-${id}`,
    stop_name: `Stop ${id}`,
    feed_version: { sha1: `sha1-${feed}`, feed: { onestop_id: feed } },
    route_stops: routes.map(([route_id, agency_id]) => ({ route_id, agency_id })),
  }
}

// One trip per start time on every date at each stop, two minutes apart.
function addTrips (cache: StopDepartureCache, routeId: number, stopIds: number[], starts: number[], tripBase: number) {
  for (const date of DATES) {
    starts.forEach((start, i) => {
      stopIds.forEach((stopId, j) => {
        cache.addFromWire(stopId, date, start + j * 120, tripBase + i, 0, routeId)
      })
    })
  }
}

function makeData (routes: RouteGql[], stops: StopGql[], cache = new StopDepartureCache(), stopClusters?: StopCluster[]): ScenarioData {
  return {
    routes,
    stops,
    feedVersions: [],
    stopDepartureCache: cache,
    flexDepartureCache: new FlexDepartureCache(),
    flexAreas: [],
    stopClusters,
    // Absent when no route was compared, as before the similar-routes phase
    // reports.
    similarRoutes: routes.some(r => comparisons.has(r))
      ? new Map(routes.filter(r => comparisons.has(r)).map(r => [r.id, comparisons.get(r)!]))
      : undefined,
  }
}

const ids = (xs: { id: number }[]) => xs.map(x => x.id).sort((a, b) => a - b)

describe('hiding duplicate routes', () => {
  it('hides a duplicate with the same trips, keeping the feed with more routes', () => {
    // A plain build and its flex build, which adds a route.
    const plain = makeRoute(1, 'f-plain', 1)
    const flex = makeRoute(2, 'f-flex', 2)
    pair(plain, flex, 'SAME_TRIPS', 10, 10, 10)
    const cache = new StopDepartureCache()
    addTrips(cache, 1, [10, 11], [8 * H, 12 * H], 100)
    addTrips(cache, 2, [20, 21], [8 * H, 12 * H], 200)
    const data = makeData(
      [plain, flex, makeRoute(3, 'f-flex', 2)],
      [makeStop(10, 'f-plain', [[1, 1]]), makeStop(11, 'f-plain', [[1, 1]]), makeStop(20, 'f-flex', [[2, 2]]), makeStop(21, 'f-flex', [[2, 2]])],
      cache,
    )
    const result = applyScenarioResultFilter(data, config, {})
    expect(ids(result.routes)).toEqual([2, 3])
    expect(ids(result.stops)).toEqual([20, 21])
    expect(result.agencies.map(a => a.id)).toEqual([2])
    expect(result.stopDepartureCache.get(10, DATES[0]!)).toEqual([])
    expect(result.hiddenDuplicateRoutes).toHaveLength(1)
    // The duplicate as a route, with the metrics worked out before it was hidden,
    // for the Routes report's rows under the kept route.
    expect(result.hiddenDuplicateRoutes[0]).toMatchObject({
      route: { id: 1, agency_name: 'Agency 1', average_trips_per_day: 2, feed_version: { feed: { onestop_id: 'f-plain' } } },
      keptRouteIds: [2],
      matchedTrips: 10,
      trips: 10,
    })
    // Its two stops leave with it, each with its 2 trips a day over 5 days.
    expect(result.hiddenDuplicateStops.map(s => [s.stop.id, s.removed, s.visits, s.routeIds])).toEqual([
      [10, true, 10, [1]],
      [11, true, 10, [1]],
    ])
  })

  it('hides a subset duplicate and keeps the one with more trips when the feeds tie', () => {
    // Coast to Valley Express: one agency publishes 6 of the other's 11 trips.
    const benton = makeRoute(1, 'f-benton', 1)
    const lincoln = makeRoute(2, 'f-lincoln', 2)
    pair(benton, lincoln, 'SUBSET', 6, 11, 6)
    const result = applyScenarioResultFilter(makeData([benton, lincoln], []), config, {})
    expect(ids(result.routes)).toEqual([2])
    expect(result.hiddenDuplicateRoutes[0]).toMatchObject({ route: { id: 1 }, matchedTrips: 6, trips: 6 })
  })

  it('keeps an agency\'s own feed over a feed that also carries other agencies', () => {
    const own = makeRoute(1, 'f-ccr', 57)
    const neighbor = makeRoute(2, 'f-tillamook', 57)
    pair(own, neighbor, 'SAME_TRIPS', 5, 5, 5)
    const data = makeData([own, neighbor, makeRoute(3, 'f-tillamook', 22), makeRoute(4, 'f-tillamook', 253)], [])
    const result = applyScenarioResultFilter(data, config, {})
    expect(result.hiddenDuplicateRoutes[0]).toMatchObject({ route: { id: 2 }, keptRouteIds: [1] })
  })

  it('shows both duplicates rather than hide the agency\'s own feed under a larger one', () => {
    // The agency's feed drops a holiday the aggregator still runs: its trips run
    // in the aggregator's, but it is kept as the agency's own, and the
    // aggregator's extra trips mean its route does not run in the kept one.
    const own = makeRoute(1, 'f-own', 1)
    const agg = makeRoute(2, 'f-agg', 1)
    pair(own, agg, 'SUBSET', 40, 50, 40)
    const result = applyScenarioResultFilter(makeData([own, agg, makeRoute(3, 'f-agg', 2)], []), config, {})
    expect(result.routes).toHaveLength(3)
    expect(result.hiddenDuplicateRoutes).toEqual([])
  })

  it('keeps an agency\'s newer timetable over an older duplicate with more trips', () => {
    // Island Transit's own feed starts its current timetable in September; a
    // duplicate published elsewhere still has the older one. Both feeds have one
    // agency.
    const run = (rel: RouteTripRelationship, ownTrips: number, olderTrips: number) => {
      const own = makeRoute(1, 'f-own', 1)
      const older = makeRoute(2, 'f-older', 2)
      own.feed_version.earliest_calendar_date = '2026-09-27'
      older.feed_version.earliest_calendar_date = '2025-06-01'
      pair(own, older, rel, ownTrips, olderTrips, Math.min(ownTrips, olderTrips))
      return applyScenarioResultFilter(makeData([own, older], []), config, {})
    }
    // The older duplicate's trips include all of the newer route's: the newer
    // edition is kept, and the older one, which runs trips it no longer does,
    // stays visible beside it.
    const result = run('SUBSET', 95, 147)
    expect(result.routes).toHaveLength(2)
    expect(result.hiddenDuplicateRoutes).toEqual([])

    // When the newer edition runs everything the older one did, the older is hidden.
    expect(run('SUPERSET', 147, 95).hiddenDuplicateRoutes[0]).toMatchObject({ route: { id: 2 }, keptRouteIds: [1] })
  })

  it('never hides a route over a partial, disjoint or no-trips relationship', () => {
    for (const rel of ['PARTIAL', 'DISJOINT', 'NO_TRIPS', 'OTHER_NO_TRIPS'] as RouteTripRelationship[]) {
      const a = makeRoute(1, 'f-a', 1)
      const b = makeRoute(2, 'f-b', 2)
      pair(a, b, rel, rel === 'NO_TRIPS' ? 0 : 10, rel === 'OTHER_NO_TRIPS' ? 0 : 10, rel === 'PARTIAL' ? 5 : 0)
      const result = applyScenarioResultFilter(makeData([a, b], []), config, {})
      expect(result.routes, rel).toHaveLength(2)
    }
  })

  it('keeps the duplicate that passes the agency filter', () => {
    const benton = makeRoute(1, 'f-benton', 1)
    const lincoln = makeRoute(2, 'f-lincoln', 2)
    pair(benton, lincoln, 'SUBSET', 6, 11, 6)
    const filter: ScenarioFilter = { selectedAgencies: ['Agency 1'] }
    const result = applyScenarioResultFilter(makeData([benton, lincoln], []), config, filter)
    // Lincoln's route does not run in Benton's, so nothing is hidden, and
    // Benton's stays marked.
    expect(result.routes.find(r => r.id === 1)?.marked).toBe(true)
    expect(result.hiddenDuplicateRoutes).toEqual([])
  })

  it('hides real duplicates even when an unrelated route shares their Onestop ID', () => {
    const [a, b] = sameTripsPair()
    const unrelated = makeRoute(3, 'f-c', 3)
    pair(a, unrelated, 'DISJOINT', 5, 40, 0)
    pair(b, unrelated, 'DISJOINT', 5, 40, 0)
    const result = applyScenarioResultFilter(makeData([a, b, unrelated], []), config, {})
    expect(ids(result.routes)).toEqual([1, 3])
    expect(result.hiddenDuplicateRoutes[0]).toMatchObject({ route: { id: 2 }, keptRouteIds: [1] })
  })

  it('hides a duplicate in a third feed behind the second feed\'s, when the kept one is smaller', () => {
    // The agency's own feed (one agency) keeps A, which runs 40 trips; two
    // aggregators (two agencies each) carry the same 50 trips as B and C.
    const a = makeRoute(1, 'f-own', 1)
    const b = makeRoute(2, 'f-agg1', 2)
    const c = makeRoute(3, 'f-agg2', 2)
    pair(a, b, 'SUBSET', 40, 50, 40)
    pair(a, c, 'SUBSET', 40, 50, 40)
    pair(b, c, 'SAME_TRIPS', 50, 50, 50)
    const data = makeData([a, b, c, makeRoute(4, 'f-agg1', 3), makeRoute(5, 'f-agg2', 3)], [])
    const result = applyScenarioResultFilter(data, config, {})
    expect(ids(result.routes)).toEqual([1, 2, 4, 5])
    expect(result.hiddenDuplicateRoutes).toHaveLength(1)
    expect(result.hiddenDuplicateRoutes[0]).toMatchObject({ route: { id: 3 }, keptRouteIds: [2] })
  })

  it('keeps a route that passes the filters rather than hide it behind one that does not', () => {
    // f-split has the line as rows 1 (Agency 1) and 2 (Agency 2); f-dup has
    // route 3 (Agency 1), whose trips run in row 2's and include row 1's, which
    // puts all three in one group. Filtering to Agency 1 marks rows 1 and 3, so
    // both feeds have a marked route, and f-split, with fewer agencies, is kept.
    const row1 = makeRoute(1, 'f-split', 1)
    const row2 = makeRoute(2, 'f-split', 2)
    const dup = makeRoute(3, 'f-dup', 1)
    pair(dup, row1, 'SUPERSET', 4, 3, 3)
    pair(dup, row2, 'SUBSET', 4, 8, 4)
    const data = makeData([row1, row2, dup, makeRoute(4, 'f-dup', 3), makeRoute(5, 'f-dup', 4)], [])
    const filter: ScenarioFilter = { selectedAgencies: ['Agency 1'] }
    const result = applyScenarioResultFilter(data, config, filter)
    expect(result.hiddenDuplicateRoutes).toEqual([])
    expect(result.routes.find(r => r.id === 3)?.marked).toBe(true)
    // Without the filter, route 3 runs in a kept route and is hidden.
    expect(applyScenarioResultFilter(data, config, {}).hiddenDuplicateRoutes.map(d => d.route.id)).toEqual([3])
  })

  it('compares a duplicate with every row of the route in the kept feed', () => {
    // One feed splits the route into two rows; the other has it as one, whose
    // trips run in each.
    const split1 = makeRoute(1, 'f-split', 1)
    const split2 = makeRoute(2, 'f-split', 1)
    const other = makeRoute(3, 'f-other', 2)
    pair(other, split1, 'SUBSET', 4, 8, 4)
    pair(other, split2, 'SUBSET', 4, 6, 4)
    const result = applyScenarioResultFilter(makeData([split1, split2, other], []), config, {})
    expect(ids(result.routes)).toEqual([1, 2])
    expect([...result.hiddenDuplicateRoutes[0]!.keptRouteIds].sort()).toEqual([1, 2])
  })

  it('hides no route that only a feed\'s rows together cover', () => {
    // f-whole has the line as one row; f-branches splits it into two, neither
    // of which covers it.
    const whole = makeRoute(1, 'f-whole', 1)
    const north = makeRoute(2, 'f-branches', 2)
    const west = makeRoute(3, 'f-branches', 2)
    pair(whole, north, 'SUPERSET', 10, 6, 6)
    pair(whole, west, 'SUPERSET', 10, 4, 4)
    // One agency each and the same trips, so the feed with more routes is kept,
    // and the whole route, in neither branch alone, stays.
    const result = applyScenarioResultFilter(makeData([whole, north, west], []), config, {})
    expect(result.routes).toHaveLength(3)
    expect(result.hiddenDuplicateRoutes).toEqual([])

    // When the whole route's feed is kept instead, each branch row runs in it.
    const filter: ScenarioFilter = { selectedAgencies: ['Agency 1'] }
    const kept = applyScenarioResultFilter(makeData([whole, north, west], []), config, filter)
    expect(ids(kept.routes)).toEqual([1])
  })

  it('counts a hidden route\'s matched trips from its own comparison', () => {
    // The kept route's entry comes first, and counts its own trips matched:
    // 10 of its 12. The hidden route's own entry has 9 of its 10 matched.
    const kept = makeRoute(1, 'f-a', 1)
    const hidden = makeRoute(2, 'f-b', 2)
    compare(kept, { routeId: 2, relationship: 'SUPERSET', trips: 12, otherTrips: 10, matchedTrips: 10 })
    compare(hidden, { routeId: 1, relationship: 'SUBSET', trips: 10, otherTrips: 12, matchedTrips: 9 })
    const result = applyScenarioResultFilter(makeData([kept, hidden], []), config, {})
    expect(result.hiddenDuplicateRoutes).toHaveLength(1)
    expect(result.hiddenDuplicateRoutes[0]).toMatchObject({ route: { id: 2 }, keptRouteIds: [1], matchedTrips: 9, trips: 10 })
  })

  it('hides a route under narrowed days or times only when every one of its trips matched', () => {
    // 9 of 10 trips matched each way: duplicates over the whole range, but the
    // unmatched trip could be all a narrowed filter leaves.
    const near = (): RouteGql[] => {
      const a = makeRoute(1, 'f-a', 1)
      const b = makeRoute(2, 'f-b', 2)
      pair(a, b, 'SAME_TRIPS', 10, 10, 9)
      return [a, b]
    }
    const hiddenUnder = (routes: RouteGql[], filter: ScenarioFilter) =>
      applyScenarioResultFilter(makeData(routes, []), config, filter).hiddenDuplicateRoutes.map(d => d.route.id)
    expect(hiddenUnder(near(), {})).toEqual([2])
    expect(hiddenUnder(near(), { selectedWeekdays: ['friday'] })).toEqual([])
    expect(hiddenUnder(near(), { startTime: new Date('2024-01-15T06:00:00') })).toEqual([])
    // Every day ticked narrows nothing.
    expect(hiddenUnder(near(), { selectedWeekdays: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'] })).toEqual([2])
    // A pair with every trip matched is hidden under any filter.
    expect(hiddenUnder(sameTripsPair(), { selectedWeekdays: ['friday'] })).toEqual([2])
  })

  it('leaves a shared stop in place, without the hidden duplicate or its departures', () => {
    const [a, b] = sameTripsPair()
    const cache = new StopDepartureCache()
    addTrips(cache, 1, [10], [8 * H], 100)
    addTrips(cache, 2, [20], [8 * H], 200)
    addTrips(cache, 4, [20], [10 * H, 11 * H], 400)
    // Both feeds have one agency; f-a has the more routes, so it is kept.
    const data = makeData(
      [a, b, makeRoute(4, 'f-b', 2), makeRoute(5, 'f-a', 1), makeRoute(6, 'f-a', 1)],
      [makeStop(10, 'f-a', [[1, 1]]), makeStop(20, 'f-b', [[2, 2], [4, 2]])],
      cache,
    )
    const result = applyScenarioResultFilter(data, config, {})
    expect(ids(result.routes)).toEqual([1, 4, 5, 6])
    const stop20 = result.stops.find(s => s.id === 20)!
    expect(stop20.route_stops).toEqual([{ route_id: 4, agency_id: 2 }])
    expect(stop20.visits?.total.visit_count).toBe(2 * DATES.length)
    expect(result.stopDepartureCache.get(20, DATES[0]!).map(st => st.routeId)).toEqual([4, 4])
    // The shared stop stays, without the hidden route's one trip a day.
    expect(result.hiddenDuplicateStops.map(s => [s.stop.id, s.removed, s.visits, s.routeIds])).toEqual([[20, false, DATES.length, [2]]])
  })

  it('hands back the same departures for as long as the same duplicates are hidden', () => {
    const [a, b] = sameTripsPair()
    const cache = new StopDepartureCache()
    addTrips(cache, 1, [10], [8 * H], 100)
    addTrips(cache, 2, [20], [8 * H], 200)
    const data = makeData([a, b, makeRoute(3, 'f-a', 1)], [makeStop(10, 'f-a', [[1, 1]]), makeStop(20, 'f-b', [[2, 2]])], cache)
    const first = applyScenarioResultFilter(data, config, {})
    const second = applyScenarioResultFilter(data, config, { frequencyUnder: 60 })
    expect(second.stopDepartureCache).toBe(first.stopDepartureCache)
  })

  it('drops a stop cluster that was cross-agency only through a hidden duplicate', () => {
    const [a, b] = sameTripsPair()
    const cluster: StopCluster = {
      id: 'cluster-1',
      anchorStopId: 10,
      membership: 'agency',
      memberStopIds: [10, 20],
      agencyIds: [1, 2],
      routeIds: [1, 2],
      maxDistanceMeters: 100,
      name: 'Stop 10',
      names: [],
    }
    const data = makeData([a, b, makeRoute(3, 'f-a', 1)], [makeStop(10, 'f-a', [[1, 1]]), makeStop(20, 'f-b', [[2, 2]])], new StopDepartureCache(), [cluster])
    expect(applyScenarioResultFilter(data, config, {}).stopClusters).toEqual([])
    expect(applyScenarioResultFilter(data, config, { hideDuplicateRoutes: false }).stopClusters).toHaveLength(1)
  })

  it('leaves flex areas alone, including one a hidden duplicate serves', () => {
    // Route 2 is hidden behind route 1; a flex area in route 2's feed lists it.
    const [a, b] = sameTripsPair()
    const area: FlexAreaFeature = {
      type: 'Feature',
      id: 'f-b:zone',
      geometry: { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]] },
      properties: {
        internal_id: 7,
        location_id: 'zone',
        agencies: [{ agency_id: 'agency-2', agency_name: 'Agency 2' }],
        agency_ids: ['agency-2'],
        routes: [{ id: b.id, route_id: b.route_id, route_type: 3 }],
        route_ids: [b.route_id],
        route_types: [3],
        pickup_available: true,
        pickup_types: [2],
        pickup_booking_rule_ids: [],
        pickup_booking_rules: [],
        drop_off_available: true,
        drop_off_types: [2],
        drop_off_booking_rule_ids: [],
        drop_off_booking_rules: [],
      },
    }
    const data = { ...makeData([a, b], []), flexAreas: [area] }
    const on = applyScenarioResultFilter(data, config, {})
    const off = applyScenarioResultFilter(data, config, { hideDuplicateRoutes: false })
    expect(on.hiddenDuplicateRoutes.map(c => c.route.id)).toEqual([2])
    expect(on.flexAreas).toEqual(off.flexAreas)
    expect(on.flexAreas.map(f => [f.id, f.properties.marked])).toEqual([['f-b:zone', true]])
  })

  it('shows every duplicate when turned off, and hides nothing without comparisons', () => {
    const [a, b] = sameTripsPair()
    const off = applyScenarioResultFilter(makeData([a, b], []), config, { hideDuplicateRoutes: false })
    expect(off.routes).toHaveLength(2)
    expect(off.hiddenDuplicateRoutes).toEqual([])
    // Without the similar-routes phase there are no comparisons at all.
    const bare = applyScenarioResultFilter(makeData([makeRoute(1, 'f-a', 1), makeRoute(2, 'f-b', 2)], []), config, {})
    expect(bare.routes).toHaveLength(2)
    expect(bare.hiddenDuplicateRoutes).toEqual([])
  })
})
