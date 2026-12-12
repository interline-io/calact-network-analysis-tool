/**
 * Route removal
 *
 * Takes some routes out of the data the result filter works from. Unlike a
 * route that fails a filter, which stays in the results unmarked, a removed
 * route leaves them: the stops only it serves go, the remaining stops' route_stops
 * no longer list it, and its departures leave the departure cache. Every view
 * then works from data without it, including those that read unmarked routes
 * and stops on purpose: stop visits, agency totals, stop clusters, the trip
 * panel and the Transfer Analyst.
 *
 * The routes to remove come from the caller, such as the duplicate route
 * collapse (duplicate-routes.ts).
 */

import { StopDepartureCache, type StopTimeCacheItem } from '~~/src/tl/departure-cache'
import type { StopCensusGeography, StopGql } from '~~/src/tl'

export interface RouteRemoval {
  // The removed routes.
  routeIds: ReadonlySet<number>
  // Stops without those only removed routes serve, and without the removed
  // routes in the rest's route_stops.
  stops: StopGql[]
  // Each stop a removed route served, and whether it left with them because
  // only removed routes served it.
  touched: Map<number, boolean>
  // Departures without the removed routes' trips. The same object for as long
  // as the same routes are removed from the same departures.
  stopDepartureCache: StopDepartureCache
}

// A stop a removed route served, as loaded, with what removing the routes took
// from it.
export interface RemovedRouteStop {
  stop: StopGql
  // True when only removed routes served it, so it left the results.
  removed: boolean
  // The visits those routes had at it, under the current filters.
  visits: number
  // The removed routes that served it.
  routeIds: number[]
  // Its geographies at the aggregation layer, when loaded.
  areas?: StopCensusGeography[]
}

/**
 * The stops and departures without some routes.
 */
export function removeRoutes (
  data: { stops: StopGql[], stopDepartureCache: StopDepartureCache },
  routeIds: ReadonlySet<number>,
): RouteRemoval {
  const { stops, touched } = stopsWithoutRoutes(data.stops, routeIds)
  return {
    routeIds,
    stops,
    touched,
    stopDepartureCache: departuresWithoutRoutes(data.stopDepartureCache, routeIds, touched),
  }
}

/**
 * What a removal took from each stop the removed routes served: the visits
 * they had there, counted by `visitsOf` as the result filter counts a stop's
 * visits in a departure cache.
 */
export function removedRouteStops (
  removal: RouteRemoval,
  data: { stops: StopGql[], stopDepartureCache: StopDepartureCache, stopCensusGeographies?: ReadonlyMap<number, StopCensusGeography[]> },
  visitsOf: (stop: StopGql, cache: StopDepartureCache) => number,
): RemovedRouteStop[] {
  const ret: RemovedRouteStop[] = []
  for (const stop of data.stops) {
    const removed = removal.touched.get(stop.id)
    if (removed === undefined) {
      continue
    }
    const after = removed ? 0 : visitsOf(stop, removal.stopDepartureCache)
    ret.push({
      stop,
      removed,
      visits: visitsOf(stop, data.stopDepartureCache) - after,
      routeIds: (stop.route_stops || []).map(rs => rs.route_id).filter(id => removal.routeIds.has(id)),
      areas: data.stopCensusGeographies?.get(stop.id),
    })
  }
  return ret
}

/**
 * The stops without those only the given routes serve, and with those routes
 * left out of the rest's route_stops. `touched` maps each stop the routes
 * served to whether it was removed.
 */
function stopsWithoutRoutes (
  stops: StopGql[],
  routeIds: ReadonlySet<number>,
): { stops: StopGql[], touched: Map<number, boolean> } {
  const kept: StopGql[] = []
  const touched = new Map<number, boolean>()
  for (const stop of stops) {
    const routeStops = stop.route_stops || []
    if (!routeStops.some(rs => routeIds.has(rs.route_id))) {
      kept.push(stop)
      continue
    }
    const remaining = routeStops.filter(rs => !routeIds.has(rs.route_id))
    touched.set(stop.id, remaining.length === 0)
    if (remaining.length > 0) {
      kept.push({ ...stop, route_stops: remaining })
    }
  }
  return { stops: kept, touched }
}

// The departures without some routes, per scenario cache, so refiltering
// without changing which routes are removed hands views the same cache: views
// that watch the cache for a new scenario (the Transfer Analyst) would
// otherwise reset on every filter edit. A run's cache is complete before the
// result filter first reads it, so the removed routes are the whole key.
const departureCaches = new WeakMap<StopDepartureCache, { key: string, cache: StopDepartureCache }>()

function departuresWithoutRoutes (source: StopDepartureCache, routeIds: ReadonlySet<number>, touched: Map<number, boolean>): StopDepartureCache {
  const key = [...routeIds].sort((a, b) => a - b).join(',')
  const memo = departureCaches.get(source)
  if (memo && memo.key === key) {
    return memo.cache
  }
  // Only stops a removed route serves carry its departures, so only those need
  // a filtered copy; the rest share the scenario's own date maps.
  const cache = new StopDepartureCache()
  cache.cache = new Map(source.cache)
  for (const [stopId, removed] of touched) {
    const dateMap = cache.cache.get(stopId)
    if (!dateMap) {
      continue
    }
    if (removed) {
      cache.cache.delete(stopId)
      continue
    }
    const filtered = new Map<string, StopTimeCacheItem[]>()
    for (const [date, items] of dateMap) {
      const keep = items.filter(st => !routeIds.has(st.routeId))
      if (keep.length > 0) {
        filtered.set(date, keep)
      }
    }
    if (filtered.size > 0) {
      cache.cache.set(stopId, filtered)
    } else {
      cache.cache.delete(stopId)
    }
  }
  departureCaches.set(source, { key, cache })
  return cache
}
