import { describe, it, expect } from 'vitest'
import { removeRoutes, removedRouteStops } from './route-removal'
import { StopDepartureCache } from '../tl/departure-cache'
import type { StopGql } from '../tl/stop'

const DATE = '2024-01-15'

function makeStop (id: number, routeIds: number[]): StopGql {
  return {
    id,
    geometry: { type: 'Point', coordinates: [-123.1, 44.6] },
    location_type: 0,
    stop_id: `stop-${id}`,
    stop_name: `Stop ${id}`,
    feed_version: { sha1: 'sha1', feed: { onestop_id: 'f-test' } },
    route_stops: routeIds.map(route_id => ({ route_id, agency_id: 1 })),
  }
}

// Stop 10 is served by route 1 alone, stop 20 by routes 1 and 2, and stop 30
// by route 2. Each route runs one trip a day per start at each of its stops.
function makeData () {
  const stopDepartureCache = new StopDepartureCache()
  const trips: [stopId: number, routeId: number, starts: number[]][] = [
    [10, 1, [8 * 3600]],
    [20, 1, [8 * 3600]],
    [20, 2, [9 * 3600, 10 * 3600]],
    [30, 2, [9 * 3600, 10 * 3600]],
  ]
  for (const [stopId, routeId, starts] of trips) {
    starts.forEach((start, i) => stopDepartureCache.addFromWire(stopId, DATE, start, routeId * 100 + i, 0, routeId))
  }
  return { stops: [makeStop(10, [1]), makeStop(20, [1, 2]), makeStop(30, [2])], stopDepartureCache }
}

describe('removeRoutes', () => {
  it('drops the stops only removed routes serve, and the routes from the rest', () => {
    const data = makeData()
    const removal = removeRoutes(data, new Set([1]))
    expect(removal.stops.map(s => [s.id, s.route_stops.map(rs => rs.route_id)])).toEqual([[20, [2]], [30, [2]]])
    expect([...removal.touched]).toEqual([[10, true], [20, false]])
    expect(removal.stopDepartureCache.get(10, DATE)).toEqual([])
    expect(removal.stopDepartureCache.get(20, DATE).map(st => st.routeId)).toEqual([2, 2])
    // An untouched stop shares the scenario's departures, and the scenario's
    // own cache keeps every route.
    expect(removal.stopDepartureCache.cache.get(30)).toBe(data.stopDepartureCache.cache.get(30))
    expect(data.stopDepartureCache.get(20, DATE)).toHaveLength(3)
  })

  it('hands back the same departures for as long as the same routes are removed', () => {
    const data = makeData()
    const first = removeRoutes(data, new Set([1]))
    expect(removeRoutes(data, new Set([1])).stopDepartureCache).toBe(first.stopDepartureCache)
    expect(removeRoutes(data, new Set([2])).stopDepartureCache).not.toBe(first.stopDepartureCache)
  })
})

describe('removedRouteStops', () => {
  it('says what removing the routes took from each stop they served', () => {
    const data = makeData()
    const removal = removeRoutes(data, new Set([1]))
    const visitsOf = (stop: StopGql, cache: StopDepartureCache) => cache.get(stop.id, DATE).length
    expect(removedRouteStops(removal, data, visitsOf).map(s => [s.stop.id, s.removed, s.visits, s.routeIds])).toEqual([
      [10, true, 1, [1]],
      [20, false, 1, [1]],
    ])
  })
})
