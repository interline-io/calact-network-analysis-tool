import { describe, it, expect } from 'vitest'
import { applyScenarioResultFilter } from './scenario-filter'
import { StopDepartureCache } from '../tl/departure-cache'
import { FlexDepartureCache } from '../tl/flex-departure-cache'
import { stopToStopCsv } from '../tl/stop'
import { routesById } from '../tl/route'
import { fareCategory } from '../tl/fare'
import type { ScenarioData, ScenarioConfig, ScenarioFilter } from './scenario'
import type { FlexAreaFeature } from '../tl/flex'
import type { RouteGql } from '../tl/route'
import type { StopGql } from '../tl/stop'
import type { StopTime } from '../tl/departure'
import type { Weekday } from '../core'

// Minimal ScenarioConfig covering a Mon–Fri week (2024-01-15 Mon to 2024-01-19 Fri)
const baseConfig: ScenarioConfig = {
  reportName: 'test',
  startDate: new Date('2024-01-15T00:00:00'),
  endDate: new Date('2024-01-19T00:00:00'),
  geoDatasetName: 'test',
}

// Minimal FlexAreaFeature factory
function makeFlexFeature (id: number, agencyName = 'Test Agency'): FlexAreaFeature {
  return {
    type: 'Feature',
    id: `feed:loc-${id}`,
    geometry: { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]] },
    properties: {
      internal_id: id,
      location_id: `loc-${id}`,
      agencies: [{ agency_id: `agency-${id}`, agency_name: agencyName }],
      agency_ids: [`agency-${id}`],
      routes: [],
      route_ids: [],
      route_types: [],
      pickup_available: true,
      pickup_types: [2],
      pickup_booking_rule_ids: [],
      pickup_booking_rules: [],
      drop_off_available: false,
      drop_off_types: [],
      drop_off_booking_rule_ids: [],
      drop_off_booking_rules: [],
    },
  }
}

// Helper to build a FlexDepartureCache from (locationId, date) pairs
function makeFlexCache (entries: Array<[locationId: number, date: string]>): FlexDepartureCache {
  const cache = new FlexDepartureCache()
  for (const [id, date] of entries) {
    cache.add(id, date)
  }
  return cache
}

// Minimal ScenarioData
function makeData (flexAreas: FlexAreaFeature[], flexDepartureCache = new FlexDepartureCache()): ScenarioData {
  return {
    stops: [],
    routes: [],
    feedVersions: [],
    stopDepartureCache: new StopDepartureCache(),
    flexDepartureCache,
    flexAreas,
  }
}

describe('flexAreaMarked — agency filter', () => {
  it('marks all flex areas when no agency filter is active', () => {
    const data = makeData([makeFlexFeature(1, 'Agency A'), makeFlexFeature(2, 'Agency B')])
    const filter: ScenarioFilter = {}
    const result = applyScenarioResultFilter(data, baseConfig, filter)
    expect(result.flexAreas.every(a => a.properties.marked)).toBe(true)
  })

  it('marks only matching agency when agency filter is active', () => {
    const data = makeData([makeFlexFeature(1, 'Agency A'), makeFlexFeature(2, 'Agency B')])
    const filter: ScenarioFilter = { selectedAgencies: ['Agency A'] }
    const result = applyScenarioResultFilter(data, baseConfig, filter)
    const [a, b] = result.flexAreas
    expect(a?.properties.marked).toBe(true)
    expect(b?.properties.marked).toBe(false)
  })

  it('marks nothing when empty agency filter is active', () => {
    const data = makeData([makeFlexFeature(1, 'Agency A')])
    const filter: ScenarioFilter = { selectedAgencies: [] }
    const result = applyScenarioResultFilter(data, baseConfig, filter)
    expect(result.flexAreas.every(a => !a.properties.marked)).toBe(true)
  })
})

describe('flex area fares (#454)', () => {
  function withRoutes (feature: FlexAreaFeature, routeIds: number[]): FlexAreaFeature {
    return {
      ...feature,
      properties: { ...feature.properties, routes: routeIds.map(id => ({ id, route_id: `r${id}`, route_type: 3 })) },
    }
  }

  function run (filter: ScenarioFilter) {
    const data = makeData([withRoutes(makeFlexFeature(1), [10]), withRoutes(makeFlexFeature(2), [20, 21]), withRoutes(makeFlexFeature(3), [30])])
    data.routeFares = new Map([
      [10, { source: 'fares-v1', minAmount: 0, maxAmount: 0, flags: [] }],
      [20, { source: 'fares-v1', minAmount: 0, maxAmount: 0, flags: [] }],
      [21, { source: 'fares-v1', minAmount: 2, maxAmount: 2, flags: [] }],
    ])
    return applyScenarioResultFilter(data, baseConfig, filter).flexAreas
  }

  it('takes each area\'s fare from the routes serving it', () => {
    const [a, b, c] = run({})
    expect(fareCategory(a!.properties.fare!)).toBe('free')
    expect(fareCategory(b!.properties.fare!)).toBe('sometimes-paid')
    expect(b?.properties.fare).toMatchObject({ minAmount: 0, maxAmount: 2 })
    // Route 30 has no summary yet.
    expect(c?.properties.fare).toBeUndefined()
    expect([a, b, c].every(f => f?.properties.marked)).toBe(true)
  })

  it('leaves an area not loaded until every route serving it has a fare', () => {
    const data = makeData([withRoutes(makeFlexFeature(1), [10, 30])])
    data.routeFares = new Map([[10, { source: 'fares-v1', minAmount: 0, maxAmount: 0, flags: [] }]])
    expect(applyScenarioResultFilter(data, baseConfig, {}).flexAreas[0]?.properties.fare).toBeUndefined()
  })

  it('applies the fare filter to flex areas, hiding areas whose fares have not loaded', () => {
    const marked = run({ selectedFareCategories: ['free', 'unknown'] }).map(f => f.properties.marked)
    expect(marked).toEqual([true, false, false])
  })
})

describe('flexAreaMarked — day-of-week filter', () => {
  // 2024-01-15 = Monday, 2024-01-16 = Tuesday, 2024-01-19 = Friday

  it('marks all when no weekday filter is active', () => {
    const cache = makeFlexCache([[1, '2024-01-15']]) // only Monday
    const data = makeData([makeFlexFeature(1)], cache)
    const filter: ScenarioFilter = {}
    const result = applyScenarioResultFilter(data, baseConfig, filter)
    expect(result.flexAreas[0]?.properties.marked).toBe(true)
  })

  it('does not mark an area with no service in the date range when no weekday subset is selected (#433)', () => {
    const cache = makeFlexCache([[1, '2024-01-15']]) // area 2 has no service at all
    const data = makeData([makeFlexFeature(1), makeFlexFeature(2)], cache)
    const result = applyScenarioResultFilter(data, baseConfig, {})
    expect(result.flexAreas.map(a => a.properties.marked)).toEqual([true, false])
  })

  it('leaves areas marked when no flex service data was loaded', () => {
    const data = makeData([makeFlexFeature(1)], new FlexDepartureCache())
    const result = applyScenarioResultFilter(data, baseConfig, {})
    expect(result.flexAreas[0]?.properties.marked).toBe(true)
  })

  it('marks area that has service on a selected weekday (Any mode)', () => {
    const cache = makeFlexCache([[1, '2024-01-15']]) // Monday
    const data = makeData([makeFlexFeature(1)], cache)
    const filter: ScenarioFilter = { selectedWeekdays: ['monday'], selectedWeekdayMode: 'Any' }
    const result = applyScenarioResultFilter(data, baseConfig, filter)
    expect(result.flexAreas[0]?.properties.marked).toBe(true)
  })

  it('does not mark area that has no service on any selected weekday (Any mode)', () => {
    const cache = makeFlexCache([[1, '2024-01-16']]) // Tuesday only
    const data = makeData([makeFlexFeature(1)], cache)
    const filter: ScenarioFilter = { selectedWeekdays: ['monday', 'friday'], selectedWeekdayMode: 'Any' }
    const result = applyScenarioResultFilter(data, baseConfig, filter)
    expect(result.flexAreas[0]?.properties.marked).toBe(false)
  })

  it('marks area that has service on all selected weekdays (All mode)', () => {
    const cache = makeFlexCache([[1, '2024-01-15'], [1, '2024-01-16']]) // Mon + Tue
    const data = makeData([makeFlexFeature(1)], cache)
    const filter: ScenarioFilter = { selectedWeekdays: ['monday', 'tuesday'], selectedWeekdayMode: 'All' }
    const result = applyScenarioResultFilter(data, baseConfig, filter)
    expect(result.flexAreas[0]?.properties.marked).toBe(true)
  })

  it('does not mark area missing service on one of the selected weekdays (All mode)', () => {
    const cache = makeFlexCache([[1, '2024-01-15']]) // Monday only
    const data = makeData([makeFlexFeature(1)], cache)
    const filter: ScenarioFilter = { selectedWeekdays: ['monday', 'tuesday'], selectedWeekdayMode: 'All' }
    const result = applyScenarioResultFilter(data, baseConfig, filter)
    expect(result.flexAreas[0]?.properties.marked).toBe(false)
  })

  it('does not mark area with no cache entries when weekday filter is active', () => {
    const data = makeData([makeFlexFeature(1)], new FlexDepartureCache())
    const filter: ScenarioFilter = { selectedWeekdays: ['monday'], selectedWeekdayMode: 'Any' }
    const result = applyScenarioResultFilter(data, baseConfig, filter)
    expect(result.flexAreas[0]?.properties.marked).toBe(false)
  })

  it('recognises service on either of two Mondays in the date range', () => {
    // Extend config to two weeks
    const twoWeekConfig: ScenarioConfig = {
      ...baseConfig,
      endDate: new Date('2024-01-26T00:00:00'), // second week ends Friday
    }
    // Only the second Monday (2024-01-22) has service
    const cache = makeFlexCache([[1, '2024-01-22']])
    const data = makeData([makeFlexFeature(1)], cache)
    const filter: ScenarioFilter = { selectedWeekdays: ['monday'], selectedWeekdayMode: 'Any' }
    const result = applyScenarioResultFilter(data, twoWeekConfig, filter)
    expect(result.flexAreas[0]?.properties.marked).toBe(true)
  })
})

describe('applyScenarioResultFilter — route/stop derived fields (#239)', () => {
  const ROUTE_ID = 100
  const AGENCY_ID = 1
  const STOP_ID = 200

  function makeRouteGql (): RouteGql {
    return {
      id: ROUTE_ID,
      route_id: `route-${ROUTE_ID}`,
      route_short_name: `R${ROUTE_ID}`,
      route_long_name: `Route ${ROUTE_ID}`,
      route_type: 3,
      geometry: { type: 'MultiLineString', coordinates: [] },
      agency: { id: AGENCY_ID, agency_id: 'agency-1', agency_name: 'Test Agency' },
      feed_version: { sha1: 'sha1', feed: { onestop_id: 'feed' } },
      __typename: 'Route',
    }
  }

  function makeStopGql (): StopGql {
    return {
      id: STOP_ID,
      geometry: { type: 'Point', coordinates: [-122.68, 45.52] },
      location_type: 0,
      stop_id: `stop-${STOP_ID}`,
      stop_name: `Stop ${STOP_ID}`,
      feed_version: { sha1: 'sha1', feed: { onestop_id: 'feed' } },
      route_stops: [{ route_id: ROUTE_ID, agency_id: AGENCY_ID }],
      __typename: 'Stop',
    }
  }

  function addTrips (cache: StopDepartureCache, date: string, times: string[], startingTripId = 1000) {
    let tripId = startingTripId
    for (const t of times) {
      const st: StopTime = {
        departure_time: t,
        trip: {
          id: tripId++,
          direction_id: 0,
          trip_id: `trip-${tripId}`,
          route: { id: ROUTE_ID },
        },
      }
      cache.add(STOP_ID, date, [st])
    }
  }

  function buildData (): ScenarioData {
    const cache = new StopDepartureCache()
    // Trips only on Monday 2024-01-15 (calendar range is Mon–Fri = 5 days)
    addTrips(cache, '2024-01-15', ['07:00:00', '08:00:00', '09:00:00'])
    return {
      stops: [makeStopGql()],
      routes: [makeRouteGql()],
      feedVersions: [],
      stopDepartureCache: cache,
      flexDepartureCache: new FlexDepartureCache(),
      flexAreas: [],
    }
  }

  it('propagates averageTripsPerDay on the route using calendar-day denominator', () => {
    const result = applyScenarioResultFilter(buildData(), baseConfig, {})
    const route = result.routes[0]!
    // 3 trips / 5 calendar days
    expect(route.average_trips_per_day).toBeCloseTo(3 / 5, 5)
    // All-day mode: 24-hour window, so per-hour divides by 24 as well
    expect(route.average_trips_per_hour).toBeCloseTo(3 / (24 * 5), 5)
  })

  it('keeps a route and stop served only after midnight, all day and in windows that reach it', () => {
    const data = buildData()
    data.stopDepartureCache = new StopDepartureCache()
    // Monday night's trips, which leave on Tuesday.
    addTrips(data.stopDepartureCache, '2024-01-15', ['24:30:00', '25:00:00'])
    const at = (h: number) => new Date(2020, 0, 1, h)
    const shown = (filter: ScenarioFilter) => {
      const { routes, stops } = applyScenarioResultFilter(data, baseConfig, filter)
      return [routes[0]!.marked, routes[0]!.average_frequency, stops[0]!.marked, stops[0]!.visits!.total.visit_count]
    }
    expect(shown({})).toEqual([true, 1800, true, 2])
    expect(shown({ startTime: at(23), endTime: at(1) })).toEqual([true, 1800, true, 2])
    expect(shown({ startTime: at(0), endTime: at(1) })).toEqual([true, 1800, true, 2])
    expect(shown({ startTime: at(6), endTime: at(10) })).toEqual([false, undefined, false, 0])
    // They are Monday's service, for the route and the stop alike.
    expect(shown({ selectedWeekdays: ['monday'], selectedWeekdayMode: 'Any' })).toEqual([true, 1800, true, 2])
    expect(shown({ selectedWeekdays: ['tuesday'], selectedWeekdayMode: 'Any' })).toEqual([false, undefined, false, 0])
  })

  it('keeps a route whose trip reaches the window only after its representative stop', () => {
    const data = buildData()
    data.stopDepartureCache = new StopDepartureCache()
    // One trip, so the two stops tie and the first represents the route.
    const hms = (h: number, m: number) => h * 3600 + m * 60
    data.stopDepartureCache.addFromWire(STOP_ID, '2024-01-15', hms(23, 50), 1000, 0, ROUTE_ID, null)
    data.stopDepartureCache.addFromWire(STOP_ID + 1, '2024-01-15', hms(24, 10), 1000, 0, ROUTE_ID, null)
    const route = (startTime: number, endTime: number) => applyScenarioResultFilter(data, baseConfig, {
      startTime: new Date(2020, 0, 1, startTime),
      endTime: new Date(2020, 0, 1, endTime),
    }).routes[0]!

    expect(route(0, 1)).toMatchObject({ marked: true, average_trips_per_day: 1 / 5 })
    expect(route(0, 1).average_frequency).toBeUndefined()
    expect(route(1, 2).marked).toBe(false)
  })

  it('propagates earliest/latest trip start/end on the route', () => {
    const result = applyScenarioResultFilter(buildData(), baseConfig, {})
    const route = result.routes[0]!
    const hms = (hh: number, mm: number) => hh * 3600 + mm * 60
    expect(route.earliest_trip_start).toBe(hms(7, 0))
    expect(route.latest_trip_start).toBe(hms(9, 0))
    expect(route.earliest_trip_end).toBe(hms(7, 0))
    expect(route.latest_trip_end).toBe(hms(9, 0))
  })

  it('computes averageTripsPerHour against a narrow window using calendar days', () => {
    const filter: ScenarioFilter = {
      startTime: new Date('2020-01-01T07:00:00'),
      endTime: new Date('2020-01-01T09:00:00'),
    }
    const result = applyScenarioResultFilter(buildData(), baseConfig, filter)
    const route = result.routes[0]!
    // 3 trips fall in the 07:00-09:00 window (inclusive of 09:00:00).
    // Denominator = 2 hours × 5 calendar days.
    expect(route.average_trips_per_hour).toBeCloseTo(3 / (2 * 5), 5)
  })

  it('populates stop visit_count_total through stopToStopCsv', () => {
    const result = applyScenarioResultFilter(buildData(), baseConfig, {})
    const stop = result.stops[0]!
    expect(stop.visits?.total.visit_count).toBe(3)
    // monday bucket should also see the 3 visits
    expect(stop.visits?.monday.visit_count).toBe(3)
    // Tuesday had no service
    expect(stop.visits?.tuesday.visit_count).toBe(0)
    const csv = stopToStopCsv(stop, routesById(result.routes))
    expect(csv.visit_count_total).toBe(3)
    expect(csv.visit_count_monday_total).toBe(3)
    expect(csv.visit_count_tuesday_total).toBe(0)
  })

  it('clears route derived fields when no trips are in the filter window', () => {
    // Narrow the window to exclude all trips.
    const filter: ScenarioFilter = {
      startTime: new Date('2020-01-01T12:00:00'),
      endTime: new Date('2020-01-01T13:00:00'),
    }
    const result = applyScenarioResultFilter(buildData(), baseConfig, filter)
    const route = result.routes[0]!
    expect(route.average_trips_per_day).toBeUndefined()
    expect(route.average_trips_per_hour).toBeUndefined()
    expect(route.earliest_trip_start).toBeUndefined()
    expect(route.latest_trip_end).toBeUndefined()
  })
})

describe('applyScenarioResultFilter — stop cluster transfer-time prune', () => {
  const STOP_A = 201
  const STOP_B = 202
  const ROUTE_A = 101
  const ROUTE_B = 102
  const AGENCY_A = 11
  const AGENCY_B = 22

  function makeClusterStop (stopId: number, routeId: number, agencyId: number): StopGql {
    return {
      id: stopId,
      geometry: { type: 'Point', coordinates: [-122.68, 45.52] },
      location_type: 0,
      stop_id: `stop-${stopId}`,
      stop_name: `Stop ${stopId}`,
      feed_version: { sha1: 'sha1', feed: { onestop_id: 'feed' } },
      route_stops: [{ route_id: routeId, agency_id: agencyId }],
      __typename: 'Stop',
    }
  }

  function makeClusterRoute (routeId: number, agencyId: number) {
    return {
      id: routeId,
      route_id: `route-${routeId}`,
      route_type: 3,
      route_short_name: `R${routeId}`,
      route_long_name: `Route ${routeId}`,
      agency: { id: agencyId, agency_id: `agency-${agencyId}`, agency_name: `Agency ${agencyId}` },
      feed_version: { sha1: 'sha1', feed: { onestop_id: 'feed' } },
    } as unknown as ScenarioData['routes'][number]
  }

  function addDeparture (cache: StopDepartureCache, stopId: number, date: string, time: string, routeId: number, tripId: number) {
    const st: StopTime = {
      departure_time: time,
      trip: { id: tripId, direction_id: 0, trip_id: `trip-${tripId}`, route: { id: routeId } },
    }
    cache.add(stopId, date, [st])
  }

  function buildClusterData (cache: StopDepartureCache): ScenarioData {
    const data = makeData([])
    data.stopDepartureCache = cache
    data.stops = [makeClusterStop(STOP_A, ROUTE_A, AGENCY_A), makeClusterStop(STOP_B, ROUTE_B, AGENCY_B)]
    // route_stops carry only ids, so the agency rollup joins against these.
    data.routes = [makeClusterRoute(ROUTE_A, AGENCY_A), makeClusterRoute(ROUTE_B, AGENCY_B)]
    data.stopClusters = [{
      id: 'cluster:201',
      anchorStopId: STOP_A,
      memberStopIds: [STOP_A, STOP_B],
      agencyIds: [AGENCY_A, AGENCY_B],
      routeIds: [ROUTE_A, ROUTE_B],
      maxDistanceMeters: 100,
      name: 'Cluster stop',
      names: [],
    }]
    return data
  }

  const filter: ScenarioFilter = { clusterMaxTransferMinutes: 15 }

  it('keeps a cluster whose members depart within the window on the same day', () => {
    const cache = new StopDepartureCache()
    addDeparture(cache, STOP_A, '2024-01-15', '08:00:00', ROUTE_A, 1) // Monday
    addDeparture(cache, STOP_B, '2024-01-15', '08:05:00', ROUTE_B, 2) // Monday
    const result = applyScenarioResultFilter(buildClusterData(cache), baseConfig, filter)
    expect(result.stopClusters).toHaveLength(1)
    expect(result.stopClusters?.[0]?.agencyIds).toEqual([AGENCY_A, AGENCY_B])
  })

  it('prunes a cluster whose members only depart on different days', () => {
    // A departs 08:00 Monday, B departs 08:00 Tuesday — never the same day, so
    // neither has a same-day transfer partner and the cluster is dropped.
    const cache = new StopDepartureCache()
    addDeparture(cache, STOP_A, '2024-01-15', '08:00:00', ROUTE_A, 1) // Monday
    addDeparture(cache, STOP_B, '2024-01-16', '08:00:00', ROUTE_B, 2) // Tuesday
    const result = applyScenarioResultFilter(buildClusterData(cache), baseConfig, filter)
    expect(result.stopClusters).toHaveLength(0)
  })
})

describe('applyScenarioResultFilter — weekday-scoped frequency (#222)', () => {
  // Full week: 2024-01-15 Mon … 2024-01-21 Sun (so the range mixes weekday and
  // weekend service days).
  const weekConfig: ScenarioConfig = {
    ...baseConfig,
    endDate: new Date('2024-01-21T00:00:00'),
  }
  const ROUTE_ID = 300
  const AGENCY_ID = 1
  const STOP_ID = 400
  const WEEKDAY_DATES = ['2024-01-15', '2024-01-16', '2024-01-17', '2024-01-18', '2024-01-19']
  const WEEKEND_DATES = ['2024-01-20', '2024-01-21']
  // 30-min headways on weekdays, 60-min headways on weekends.
  const WEEKDAY_TIMES = ['07:00:00', '07:30:00', '08:00:00', '08:30:00', '09:00:00']
  const WEEKEND_TIMES = ['07:00:00', '08:00:00', '09:00:00']
  const WEEKDAYS: Weekday[] = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday']
  const WEEKEND: Weekday[] = ['saturday', 'sunday']

  function makeRouteGql (): RouteGql {
    return {
      id: ROUTE_ID,
      route_id: `route-${ROUTE_ID}`,
      route_short_name: `R${ROUTE_ID}`,
      route_long_name: `Route ${ROUTE_ID}`,
      route_type: 3,
      geometry: { type: 'MultiLineString', coordinates: [] },
      agency: { id: 1, agency_id: 'agency-1', agency_name: 'Test Agency' },
      feed_version: { sha1: 'sha1', feed: { onestop_id: 'feed' } },
      __typename: 'Route',
    }
  }

  function makeStopGql (): StopGql {
    return {
      id: STOP_ID,
      geometry: { type: 'Point', coordinates: [-122.68, 45.52] },
      location_type: 0,
      stop_id: `stop-${STOP_ID}`,
      stop_name: `Stop ${STOP_ID}`,
      feed_version: { sha1: 'sha1', feed: { onestop_id: 'feed' } },
      route_stops: [{ route_id: ROUTE_ID, agency_id: AGENCY_ID }],
      __typename: 'Stop',
    }
  }

  function buildData (): ScenarioData {
    const cache = new StopDepartureCache()
    let tripId = 5000
    const addTrips = (date: string, times: string[]) => {
      for (const t of times) {
        const st: StopTime = {
          departure_time: t,
          trip: { id: tripId++, direction_id: 0, trip_id: `trip-${tripId}`, route: { id: ROUTE_ID } },
        }
        cache.add(STOP_ID, date, [st])
      }
    }
    for (const d of WEEKDAY_DATES) { addTrips(d, WEEKDAY_TIMES) }
    for (const d of WEEKEND_DATES) { addTrips(d, WEEKEND_TIMES) }
    return {
      stops: [makeStopGql()],
      routes: [makeRouteGql()],
      feedVersions: [],
      stopDepartureCache: cache,
      flexDepartureCache: new FlexDepartureCache(),
      flexAreas: [],
    }
  }

  it('reports weekday frequency (30 min) when weekdays are selected', () => {
    const result = applyScenarioResultFilter(buildData(), weekConfig, { selectedWeekdays: WEEKDAYS, selectedWeekdayMode: 'Any' })
    const route = result.routes[0]!
    expect(route.average_frequency).toBe(30 * 60)
    expect(route.fastest_frequency).toBe(30 * 60)
    expect(route.slowest_frequency).toBe(30 * 60)
  })

  it('reports weekend frequency (60 min) when weekend days are selected', () => {
    const result = applyScenarioResultFilter(buildData(), weekConfig, { selectedWeekdays: WEEKEND, selectedWeekdayMode: 'Any' })
    const route = result.routes[0]!
    expect(route.average_frequency).toBe(60 * 60)
    expect(route.fastest_frequency).toBe(60 * 60)
    expect(route.slowest_frequency).toBe(60 * 60)
  })

  it('weekday and weekend selections produce different frequency (issue #222)', () => {
    const weekday = applyScenarioResultFilter(buildData(), weekConfig, { selectedWeekdays: WEEKDAYS, selectedWeekdayMode: 'Any' }).routes[0]!
    const weekend = applyScenarioResultFilter(buildData(), weekConfig, { selectedWeekdays: WEEKEND, selectedWeekdayMode: 'Any' }).routes[0]!
    expect(weekday.average_frequency).not.toBe(weekend.average_frequency)
  })

  it('pools all service days when no weekday subset is selected (unchanged all-days behavior)', () => {
    const result = applyScenarioResultFilter(buildData(), weekConfig, {})
    const route = result.routes[0]!
    // Fastest gap comes from weekdays (30 min), slowest from weekends (60 min).
    expect(route.fastest_frequency).toBe(30 * 60)
    expect(route.slowest_frequency).toBe(60 * 60)
  })

  it('scopes the average-trips denominator to the selected weekdays', () => {
    // 5 trips/day × 5 weekdays = 25 trips over 5 selected days.
    const result = applyScenarioResultFilter(buildData(), weekConfig, { selectedWeekdays: WEEKDAYS, selectedWeekdayMode: 'Any' })
    const route = result.routes[0]!
    expect(route.average_trips_per_day).toBeCloseTo(25 / 5, 5)
  })
})

describe('applyScenarioResultFilter — route frequency vs stop visits (#243)', () => {
  // Two routes: FAST runs every 15 minutes, SLOW every 60. Four stops: one on
  // each route alone, one shared, and one on FAST with no departures at all.
  const FAST = 501
  const SLOW = 502
  const AGENCY_FAST = 11
  const AGENCY_SLOW = 12
  const S_FAST = 601
  const S_SLOW = 602
  const S_BOTH = 603
  const S_NONE = 604
  // Mon–Fri of baseConfig
  const DATES = ['2024-01-15', '2024-01-16', '2024-01-17', '2024-01-18', '2024-01-19']
  const FAST_TIMES = ['07:00:00', '07:15:00', '07:30:00', '07:45:00', '08:00:00', '08:15:00', '08:30:00', '08:45:00']
  const SLOW_TIMES = ['07:00:00', '08:00:00']

  function makeRoute (id: number, agencyId: number): RouteGql {
    return {
      id,
      route_id: `route-${id}`,
      route_short_name: `R${id}`,
      route_long_name: `Route ${id}`,
      route_type: 3,
      geometry: { type: 'MultiLineString', coordinates: [] },
      agency: { id: agencyId, agency_id: `agency-${agencyId}`, agency_name: `Agency ${agencyId}` },
      feed_version: { sha1: 'sha1', feed: { onestop_id: 'feed' } },
      __typename: 'Route',
    }
  }

  function makeStop (id: number, routes: Array<[routeId: number, agencyId: number]>): StopGql {
    return {
      id,
      geometry: { type: 'Point', coordinates: [-122.68, 45.52] },
      location_type: 0,
      stop_id: `stop-${id}`,
      stop_name: `Stop ${id}`,
      feed_version: { sha1: 'sha1', feed: { onestop_id: 'feed' } },
      route_stops: routes.map(([route_id, agency_id]) => ({ route_id, agency_id })),
      __typename: 'Stop',
    }
  }

  // One trip per departure time, visiting every listed stop, so the same trip
  // ids appear at each stop as on a real route.
  let nextTripId = 5000
  function addRouteTrips (cache: StopDepartureCache, routeId: number, stopIds: number[], date: string, times: string[]) {
    for (const t of times) {
      const tripId = nextTripId++
      for (const stopId of stopIds) {
        const st: StopTime = {
          departure_time: t,
          trip: { id: tripId, direction_id: 0, trip_id: `trip-${tripId}`, route: { id: routeId } },
        }
        cache.add(stopId, date, [st])
      }
    }
  }

  function buildData (): ScenarioData {
    const cache = new StopDepartureCache()
    for (const date of DATES) {
      addRouteTrips(cache, FAST, [S_FAST, S_BOTH], date, FAST_TIMES)
      addRouteTrips(cache, SLOW, [S_SLOW, S_BOTH], date, SLOW_TIMES)
    }
    return {
      ...makeData([]),
      stops: [
        makeStop(S_FAST, [[FAST, AGENCY_FAST]]),
        makeStop(S_SLOW, [[SLOW, AGENCY_SLOW]]),
        makeStop(S_BOTH, [[FAST, AGENCY_FAST], [SLOW, AGENCY_SLOW]]),
        makeStop(S_NONE, [[FAST, AGENCY_FAST]]),
      ],
      routes: [makeRoute(FAST, AGENCY_FAST), makeRoute(SLOW, AGENCY_SLOW)],
      stopDepartureCache: cache,
    }
  }

  function markedIds (items: Array<{ id: number, marked: boolean }>): number[] {
    return items.filter(i => i.marked).map(i => i.id).sort((a, b) => a - b)
  }

  function run (filter: ScenarioFilter) {
    const result = applyScenarioResultFilter(buildData(), baseConfig, filter)
    return { result, routes: markedIds(result.routes), stops: markedIds(result.stops) }
  }

  it('fixture sanity: frequencies and visit totals are as designed', () => {
    const { result } = run({})
    const byRoute = new Map(result.routes.map(r => [r.id, r]))
    expect(byRoute.get(FAST)?.average_frequency).toBe(15 * 60)
    expect(byRoute.get(SLOW)?.average_frequency).toBe(60 * 60)
    const visits = new Map(result.stops.map(s => [s.id, s.visits?.total.visit_count]))
    expect(visits.get(S_FAST)).toBe(40)
    expect(visits.get(S_SLOW)).toBe(10)
    expect(visits.get(S_BOTH)).toBe(50)
    expect(visits.get(S_NONE)).toBe(0)
  })

  it('marks everything with service when neither threshold is set', () => {
    const { routes, stops } = run({})
    expect(routes).toEqual([FAST, SLOW])
    // S_NONE has no departures in the period, so it is unmarked even with no
    // weekday subset selected (#433).
    expect(stops).toEqual([S_FAST, S_SLOW, S_BOTH])
  })

  it('marks only the selected route types and agencies, with their stops', () => {
    const data = buildData()
    data.routes.find(r => r.id === FAST)!.route_type = 0
    const rail = applyScenarioResultFilter(data, baseConfig, { selectedRouteTypes: [0] })
    expect(markedIds(rail.routes)).toEqual([FAST])
    expect(markedIds(rail.stops)).toEqual([S_FAST, S_BOTH])

    const agency = run({ selectedAgencies: [`Agency ${AGENCY_SLOW}`] })
    expect(agency.routes).toEqual([SLOW])
    expect(agency.stops).toEqual([S_SLOW, S_BOTH])

    // None selected, as opposed to no agency filter
    const none = run({ selectedAgencies: [] })
    expect(none.routes).toEqual([])
    expect(none.stops).toEqual([])
  })

  it('needs service on every selected weekday in "All" mode, and on one in "Any"', () => {
    const data = buildData()
    addRouteTrips(data.stopDepartureCache, FAST, [S_FAST, S_BOTH], '2024-01-20', FAST_TIMES)
    const config = { ...baseConfig, endDate: new Date('2024-01-20T00:00:00') }
    const selectedWeekdays: Weekday[] = ['friday', 'saturday']
    const any = applyScenarioResultFilter(data, config, { selectedWeekdays, selectedWeekdayMode: 'Any' })
    const all = applyScenarioResultFilter(data, config, { selectedWeekdays, selectedWeekdayMode: 'All' })
    expect(markedIds(any.routes)).toEqual([FAST, SLOW])
    expect(markedIds(any.stops)).toEqual([S_FAST, S_SLOW, S_BOTH])
    expect(markedIds(all.routes)).toEqual([FAST])
    expect(markedIds(all.stops)).toEqual([S_FAST, S_BOTH])
  })

  describe('fare categories (#454)', () => {
    // FAST is free, SLOW always paid. A third route with no summary stands in
    // for one whose fares have not loaded.
    function runWithFares (filter: ScenarioFilter, withSlowFare = true) {
      const data = buildData()
      data.routeFares = new Map([[FAST, { source: 'fares-v1', minAmount: 0, maxAmount: 0, flags: [] }]])
      if (withSlowFare) {
        data.routeFares.set(SLOW, { source: 'fares-v2', minAmount: 2, maxAmount: 3, flags: [] })
      }
      const result = applyScenarioResultFilter(data, baseConfig, filter)
      return { result, routes: markedIds(result.routes), stops: markedIds(result.stops) }
    }

    it('derives each route\'s category and leaves routes marked with no fare filter', () => {
      const { result, routes } = runWithFares({})
      expect(routes).toEqual([FAST, SLOW])
      const byRoute = new Map(result.routes.map(r => [r.id, r.fare && fareCategory(r.fare)]))
      expect(byRoute.get(FAST)).toBe('free')
      expect(byRoute.get(SLOW)).toBe('always-paid')
    })

    it('keeps only routes in the selected categories, and their stops and agencies', () => {
      const { result, routes, stops } = runWithFares({ selectedFareCategories: ['free'] })
      expect(routes).toEqual([FAST])
      expect(stops).toEqual([S_FAST, S_BOTH])
      const byAgency = new Map(result.agencies.map(a => [a.id, a.marked]))
      expect(byAgency.get(AGENCY_FAST)).toBe(true)
      expect(byAgency.get(AGENCY_SLOW)).toBe(false)
    })

    it('unmarks routes with no fare summary under an active fare filter, even with Unknown selected', () => {
      const { result, routes } = runWithFares({ selectedFareCategories: ['always-paid', 'unknown'] }, false)
      expect(routes).toEqual([])
      expect(result.routes.find(r => r.id === SLOW)?.fare).toBeUndefined()
    })

    it('keeps a route only if its whole fare range meets the amount thresholds', () => {
      // FAST $0 only, SLOW $2 to $3.
      expect(runWithFares({ fareMax: 2.5 }).routes).toEqual([FAST])
      expect(runWithFares({ fareMax: 3 }).routes).toEqual([FAST, SLOW])
      expect(runWithFares({ fareMin: 2 }).routes).toEqual([SLOW])
      expect(runWithFares({ fareMin: 2.5 }).routes).toEqual([])
      expect(runWithFares({ fareMin: 0, fareMax: 0 }).routes).toEqual([FAST])
    })

    it('leaves unknown fares to the categories under amount thresholds, and drops unloaded ones', () => {
      const data = buildData()
      data.routeFares = new Map([
        [FAST, { source: 'none', flags: [] }],
        [SLOW, { source: 'fares-v1', minAmount: 5, maxAmount: 5, flags: [] }],
      ])
      const marked = (filter: ScenarioFilter) => markedIds(applyScenarioResultFilter(data, baseConfig, filter).routes)
      expect(marked({ fareMax: 2 })).toEqual([FAST])
      expect(marked({ fareMax: 2, selectedFareCategories: ['free', 'sometimes-paid', 'always-paid'] })).toEqual([])
      data.routeFares.delete(FAST)
      expect(marked({ fareMax: 10 })).toEqual([SLOW])
    })

    it('rolls up routes of same-id agencies from different feeds into their shared row', () => {
      const data = buildData()
      // SLOW's agency shares FAST's GTFS agency_id but has its own row id,
      // as when two feeds publish the same agency.
      data.routes = data.routes.map(r => r.id === SLOW ? { ...r, agency: { ...r.agency, agency_id: `agency-${AGENCY_FAST}` } } : r)
      data.routeFares = new Map([
        [FAST, { source: 'fares-v1', minAmount: 0, maxAmount: 0, flags: [] }],
        [SLOW, { source: 'fares-v1', minAmount: 2, maxAmount: 2, flags: [] }],
      ])
      const result = applyScenarioResultFilter(data, baseConfig, {})
      expect(result.agencies).toHaveLength(1)
      expect(result.agencies[0]).toMatchObject({ fare_free_routes: 1, fare_always_paid_routes: 1, fare_min: 0, fare_max: 2 })
    })

    it('rolls marked routes up into agency fare counts and range', () => {
      const { result } = runWithFares({})
      const slow = result.agencies.find(a => a.id === AGENCY_SLOW)
      expect(slow).toMatchObject({ fare_always_paid_routes: 1, fare_free_routes: 0, fare_min: 2, fare_max: 3 })
      const fast = result.agencies.find(a => a.id === AGENCY_FAST)
      expect(fast).toMatchObject({ fare_free_routes: 1, fare_min: 0, fare_max: 0 })
    })
  })

  it('route frequency alone selects routes and carries their stops along', () => {
    const { routes, stops } = run({ frequencyUnder: 20 })
    expect(routes).toEqual([FAST])
    // S_SLOW is out because its only route failed.
    expect(stops).toEqual([S_FAST, S_BOTH])
  })

  it('stop visits alone selects stops and keeps every route attached to a passing stop', () => {
    const { routes, stops } = run({ stopVisitsOver: 30 })
    expect(stops).toEqual([S_FAST, S_BOTH])
    // SLOW stays in via the shared stop even though S_SLOW itself failed.
    expect(routes).toEqual([FAST, SLOW])
  })

  it('unmarks an agency whose routes were all filtered out, even when it shares a stop with a marked route', () => {
    // Issue #473. S_BOTH stays marked because FAST passed, and it also lists
    // SLOW's agency in its route_stops, so deriving agency marks from the stop
    // would keep AGENCY_SLOW even though SLOW itself is unmarked.
    const { result, routes, stops } = run({ frequencyUnder: 20 })
    expect(routes).toEqual([FAST])
    expect(stops).toContain(S_BOTH)
    const byAgency = new Map(result.agencies.map(a => [a.id, a.marked]))
    expect(byAgency.get(AGENCY_FAST)).toBe(true)
    expect(byAgency.get(AGENCY_SLOW)).toBe(false)
  })

  it('stop visits alone drops a route none of whose stops pass, and its agency with it', () => {
    const { result, routes, stops } = run({ stopVisitsUnder: 5 })
    // No stop with service is at or under 5. S_NONE is unmarked by the service
    // gate (#433), but the route gate tests thresholds alone, so its 0 visits
    // still keep FAST in. SLOW has no stop under the threshold and drops out.
    expect(stops).toEqual([])
    expect(routes).toEqual([FAST])
    const byAgency = new Map(result.agencies.map(a => [a.id, a.marked]))
    expect(byAgency.get(AGENCY_FAST)).toBe(true)
    expect(byAgency.get(AGENCY_SLOW)).toBe(false)
  })

  it('applies both thresholds: frequency narrows routes, visits narrows their stops', () => {
    const { routes, stops } = run({ frequencyUnder: 20, stopVisitsOver: 45 })
    expect(routes).toEqual([FAST])
    expect(stops).toEqual([S_BOTH])
  })

  it('applies both thresholds when they favor different routes', () => {
    const { routes, stops } = run({ frequencyOver: 30, stopVisitsOver: 45 })
    expect(routes).toEqual([SLOW])
    expect(stops).toEqual([S_BOTH])
  })

  it('excludes a stop with no visits in the period before thresholds apply', () => {
    // The service gate drops S_NONE, so an "under" threshold never reaches it.
    expect(run({ stopVisitsUnder: 0 }).stops).toEqual([])
    expect(run({ stopVisitsOver: 0 }).stops).toEqual([S_FAST, S_SLOW, S_BOTH])
  })

  it('compares visit totals scoped to the selected weekdays', () => {
    const filter: ScenarioFilter = {
      stopVisitsOver: 15,
      selectedWeekdays: ['monday', 'tuesday'] as Weekday[],
      selectedWeekdayMode: 'Any',
    }
    const { result, routes, stops } = run(filter)
    // Two days: S_FAST 16, S_BOTH 20 pass; S_SLOW 4 and S_NONE 0 do not.
    expect(result.stops.find(s => s.id === S_FAST)?.visits?.total.visit_count).toBe(16)
    expect(stops).toEqual([S_FAST, S_BOTH])
    expect(routes).toEqual([FAST, SLOW])
  })

  it('drops a zero-visit stop under an "under" threshold with or without a weekday filter', () => {
    // The service gate runs before the thresholds and excludes stops with no
    // service in the selected period, so S_NONE never reaches a threshold it
    // would otherwise satisfy. No weekday subset gates the same way (#433).
    const weekday = run({
      stopVisitsUnder: 5,
      selectedWeekdays: ['monday'] as Weekday[],
      selectedWeekdayMode: 'Any',
    })
    expect(weekday.stops).not.toContain(S_NONE)
    expect(run({ stopVisitsUnder: 5 }).stops).not.toContain(S_NONE)
  })

  describe('time window with every weekday selected (#433)', () => {
    // 08:30-09:00: FAST departs at 08:30 and 08:45; SLOW has nothing in window.
    const window = {
      startTime: new Date('2024-01-15T08:30:00'),
      endTime: new Date('2024-01-15T09:00:00'),
    }
    const ALL_DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'] as Weekday[]

    it('applies the time window when no weekday subset is selected', () => {
      const { routes, stops } = run({ ...window })
      expect(routes).toEqual([FAST])
      expect(stops).toEqual([S_FAST, S_BOTH])
    })

    it('gives the same result whether all seven days are ticked or none are', () => {
      const none = run({ ...window, selectedWeekdayMode: 'Any' })
      const all = run({ ...window, selectedWeekdays: ALL_DAYS, selectedWeekdayMode: 'Any' })
      expect(none.routes).toEqual(all.routes)
      expect(none.stops).toEqual(all.stops)
    })

    it('never adds routes or stops when a day is unticked', () => {
      const six = run({ ...window, selectedWeekdays: ALL_DAYS.filter(d => d !== 'wednesday'), selectedWeekdayMode: 'Any' })
      const seven = run({ ...window, selectedWeekdayMode: 'Any' })
      for (const id of six.routes) { expect(seven.routes).toContain(id) }
      for (const id of six.stops) { expect(seven.stops).toContain(id) }
    })
  })

  it('leaves the route set unchanged for a threshold that excludes no stop', () => {
    // Two Mondays, with service on the first only. In 'All' mode the stop needs
    // service on every Monday and is unmarked, while the route needs service on
    // any Monday and stays marked. A threshold no stop violates must not
    // disturb that: the route gate tests the thresholds, not stop.marked.
    const twoMondays: ScenarioConfig = { ...baseConfig, endDate: new Date('2024-01-22T00:00:00') }
    const cache = new StopDepartureCache()
    addRouteTrips(cache, FAST, [S_FAST], '2024-01-15', FAST_TIMES)
    const data: ScenarioData = {
      ...makeData([]),
      stops: [makeStop(S_FAST, [[FAST, AGENCY_FAST]])],
      routes: [makeRoute(FAST, AGENCY_FAST)],
      stopDepartureCache: cache,
    }
    const weekday = { selectedWeekdays: ['monday'] as Weekday[], selectedWeekdayMode: 'All' as const }
    const before = applyScenarioResultFilter(data, twoMondays, weekday)
    const after = applyScenarioResultFilter(data, twoMondays, { ...weekday, stopVisitsUnder: 1000000 })
    expect(markedIds(before.routes)).toEqual([FAST])
    expect(markedIds(before.stops)).toEqual([])
    expect(markedIds(after.routes)).toEqual([FAST])
    expect(markedIds(after.stops)).toEqual([])
  })
})
