/**
 * Duplicate route collapse
 *
 * One real route can be published in more than one feed: a Trillium feed and
 * its flex build, an aggregator that copies an agency's routes, an agency feed
 * that also carries a neighbor's service. Each copy is its own route record, so
 * without this the reports list the route twice, the counts include it twice
 * and the map draws it twice.
 *
 * The similar-routes phase reports, for each route, the routes in other feeds
 * sharing its route Onestop ID and how their trips compare on the days the
 * departures phase fetches (route-match.ts). Two routes are copies when one's
 * trips run in the other's: SAME_TRIPS, SUBSET or SUPERSET.
 * A feed can split one route into several rows, such as one per branch, which
 * no single row covers, so a route also counts as a copy of a feed's rows when
 * its trips run in all of them together (the feed_ fields). Partial, disjoint
 * and no-trips relationships are never collapsed. A route with no trips on
 * those dates is already unmarked by the service filters, and hiding it would
 * need evidence that it is a copy.
 *
 * Copies form groups. In each group the routes of one feed are kept, chosen by,
 * in order:
 *   1. any of its routes passes the current filters, so filtering to the
 *      agency, mode or fare of one copy never makes the route vanish;
 *   2. the fewest agencies in the scenario, so an agency's own feed is kept
 *      over a feed that also carries other agencies' routes;
 *   3. the newest timetable (the latest start of its feed version's calendar),
 *      so an agency's current edition is kept over another publisher's older
 *      copy, which can run more trips because it predates a service cut;
 *   4. the most trips on the group's routes over the compared dates;
 *   5. the most routes in the scenario, so a flex build is kept over the plain
 *      build it extends;
 *   6. the feed Onestop ID, compared by code point.
 * A route from another feed is hidden only when its trips run in a kept route,
 * or in all of the kept feed's rows in the group together, and, if it passes
 * the filters, only behind a kept route that passes them too. The feeds after
 * the kept one then take their turn in the same order, each keeping its routes
 * still showing, so a third feed's copy is compared with the second's.
 *
 * Applied in the result filter after routes are marked and before stops,
 * departures and clusters are derived, so every browse report, count, map layer
 * and export sees one copy. The WSDOT reports, which fold departures without
 * their routes, do not collapse.
 */

import { StopDepartureCache, type StopTimeCacheItem } from '~~/src/tl/departure-cache'
import { routesById, type Route, type StopGql } from '~~/src/tl'
import { groupBy } from '~~/src/core/collections'
import type { RouteTripRelationship } from './route-match'
import type { SimilarRoute } from './phases/similar-routes'

// A route's trips running in another's, over the compared dates.
interface RunsIn {
  matchedTrips: number
  trips: number
}

// A route hidden as a copy of one kept from another feed, with the metrics
// worked out before the collapse hid it, against the first of the kept routes
// its trips run in.
export interface HiddenDuplicate extends RunsIn {
  route: Route
  // The kept routes its trips run in, most matched trips first.
  keptRouteIds: number[]
}

// The feed a route or stop record came from.
export function feedOf (record: { feed_version?: { feed?: { onestop_id?: string } } }): string {
  return record.feed_version?.feed?.onestop_id || ''
}

// Code point order, the same in every locale.
function compareCodePoints (a: string, b: string): number {
  return a < b ? -1 : (a > b ? 1 : 0)
}

// From a route's side, the relationships in which its trips run in the
// other's, and those in which the other's run in its own.
const RUNS_IN: ReadonlySet<RouteTripRelationship> = new Set(['SAME_TRIPS', 'SUBSET'])
const RUN_IN_BY: ReadonlySet<RouteTripRelationship> = new Set(['SAME_TRIPS', 'SUPERSET'])

// Set outer[a][b] unless it is already set: a route's first report wins.
function setFirst<K, V> (outer: Map<number, Map<K, V>>, a: number, b: K, value: V) {
  let inner = outer.get(a)
  if (!inner) {
    inner = new Map<K, V>()
    outer.set(a, inner)
  }
  if (!inner.has(b)) {
    inner.set(b, value)
  }
}

/**
 * Find the routes to hide as copies of a route kept from another feed, keyed by
 * the hidden route's id. The keeper prefers routes marked as passing the
 * current filters.
 */
function findDuplicateRoutes (
  routes: Route[],
  similarRoutes: ReadonlyMap<number, SimilarRoute[]> | undefined,
): Map<number, HiddenDuplicate> {
  const ret = new Map<number, HiddenDuplicate>()
  const byId = routesById(routes)

  // runsIn.get(a)?.get(b): a's trips run in b's.
  const runsIn = new Map<number, Map<number, RunsIn>>()
  // runsInFeed.get(a)?.get(feed): a's trips run in that feed's rows together.
  const runsInFeed = new Map<number, Map<string, RunsIn>>()
  const tripsOf = new Map<number, number>()
  const parent = new Map<number, number>()
  // Routes joined to another, through either kind of relationship.
  const linked = new Set<number>()
  const find = (x: number): number => {
    let p = parent.get(x) ?? x
    while (p !== (parent.get(p) ?? p)) {
      p = parent.get(p) ?? p
    }
    parent.set(x, p)
    return p
  }
  for (const route of routes) {
    for (const s of similarRoutes?.get(route.id) || []) {
      const other = byId.get(s.routeId)
      if (!other || other.id === route.id || feedOf(other) === feedOf(route)) {
        continue
      }
      tripsOf.set(route.id, s.trips)
      tripsOf.set(other.id, s.otherTrips)
      const into = RUNS_IN.has(s.relationship)
      const by = RUN_IN_BY.has(s.relationship)
      const intoFeed = RUNS_IN.has(s.feedRelationship)
      const byFeed = RUN_IN_BY.has(s.feedRelationship)
      if (into) {
        setFirst(runsIn, route.id, other.id, { matchedTrips: s.matchedTrips, trips: s.trips })
      }
      if (by) {
        setFirst(runsIn, other.id, route.id, { matchedTrips: s.matchedTrips, trips: s.otherTrips })
      }
      if (intoFeed) {
        setFirst(runsInFeed, route.id, feedOf(other), { matchedTrips: s.feedMatchedTrips, trips: s.trips })
      }
      if (into || by || intoFeed || byFeed) {
        parent.set(find(route.id), find(other.id))
        linked.add(route.id)
        linked.add(other.id)
      }
    }
  }
  if (linked.size === 0) {
    return ret
  }

  // Scenario-wide feed facts for the keeper.
  const feedAgencies = new Map<string, Set<number>>()
  const feedRoutes = new Map<string, number>()
  const feedStart = new Map<string, string>()
  for (const [feed, feedRouteList] of groupBy(routes, feedOf)) {
    feedRoutes.set(feed, feedRouteList.length)
    feedAgencies.set(feed, new Set(feedRouteList.map(r => r.agency?.id)))
    feedStart.set(feed, feedRouteList.reduce((latest, r) => {
      const start = r.feed_version?.earliest_calendar_date || ''
      return start > latest ? start : latest
    }, ''))
  }

  for (const ids of groupBy(linked, find).values()) {
    const group = ids.map(id => byId.get(id)!)
    const byFeed = groupBy(group, feedOf)
    if (byFeed.size < 2) {
      continue
    }
    const anyMarked = (feed: string) => byFeed.get(feed)!.some(r => r.marked)
    const trips = (feed: string) => byFeed.get(feed)!.reduce((n, r) => n + (tripsOf.get(r.id) || 0), 0)
    const feeds = [...byFeed.keys()].sort((a, b) =>
      Number(anyMarked(b)) - Number(anyMarked(a))
      || (feedAgencies.get(a)?.size || 0) - (feedAgencies.get(b)?.size || 0)
      || compareCodePoints(feedStart.get(b) || '', feedStart.get(a) || '')
      || trips(b) - trips(a)
      || (feedRoutes.get(b) || 0) - (feedRoutes.get(a) || 0)
      || compareCodePoints(a, b))
    // Each feed in turn keeps its routes still showing, and hides the routes
    // of the feeds after it that run in them, so copies in feeds after the
    // first are compared with each other too.
    const order = new Map(feeds.map((feed, i) => [feed, i]))
    for (const [i, keptFeed] of feeds.entries()) {
      const keptRoutes = byFeed.get(keptFeed)!.filter(r => !ret.has(r.id))
      if (keptRoutes.length === 0) {
        continue
      }
      const kept = new Map(keptRoutes.map(r => [r.id, r]))
      // A route that passes the filters is hidden only behind one that does
      // too, so filtering never makes the route vanish.
      const hidesBehind = (route: Route, keptIds: number[]) => !route.marked || keptIds.some(id => kept.get(id)?.marked)
      for (const route of group) {
        if (order.get(feedOf(route))! <= i || ret.has(route.id)) {
          continue
        }
        const into = [...(runsIn.get(route.id) || new Map<number, RunsIn>()).entries()]
          .filter(([other]) => kept.has(other))
          .sort(([ia, a], [ib, b]) => b.matchedTrips - a.matchedTrips || ia - ib)
        if (into.length > 0) {
          const keptRouteIds = into.map(([other]) => other)
          if (hidesBehind(route, keptRouteIds)) {
            ret.set(route.id, { ...into[0]![1], route, keptRouteIds })
          }
          continue
        }
        // No single kept row covers it; the kept feed's rows together may,
        // when none of them is hidden.
        const together = runsInFeed.get(route.id)?.get(keptFeed)
        const keptRouteIds = [...kept.keys()].sort((a, b) => a - b)
        if (together && keptRoutes.length === byFeed.get(keptFeed)!.length && hidesBehind(route, keptRouteIds)) {
          ret.set(route.id, { ...together, route, keptRouteIds })
        }
      }
    }
  }
  return ret
}

interface DuplicateRouteCollapse {
  // The hidden routes, by id.
  collapsed: Map<number, HiddenDuplicate>
  // Each stop a hidden route served, and whether it left the results because
  // only hidden routes served it.
  touched: Map<number, boolean>
  // Stops without those served only by hidden copies, and with hidden copies
  // left out of every remaining stop's route_stops.
  stops: StopGql[]
  // Departures without the hidden copies' trips. The same object for as long as
  // the same copies are hidden and no departures arrive.
  stopDepartureCache: StopDepartureCache
}

// The departures with hidden copies removed, per scenario cache, so refiltering
// without changing what is hidden hands views the same cache: views that watch
// the cache for a new scenario (the Transfer Analyst) would otherwise reset on
// every filter edit. Keyed on the source's version as well as the hidden
// routes, since a streaming scenario adds departures to the same cache.
const collapsedCaches = new WeakMap<StopDepartureCache, { key: string, cache: StopDepartureCache }>()

function collapsedDepartures (source: StopDepartureCache, collapsed: ReadonlyMap<number, unknown>, touched: Map<number, boolean>): StopDepartureCache {
  const key = `${source.version}:${[...collapsed.keys()].sort((a, b) => a - b).join(',')}`
  const memo = collapsedCaches.get(source)
  if (memo && memo.key === key) {
    return memo.cache
  }
  // Only stops a hidden copy serves carry its departures, so only those need a
  // filtered copy; the rest share the scenario's own date maps.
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
      const keep = items.filter(st => !collapsed.has(st.routeId))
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
  collapsedCaches.set(source, { key, cache })
  return cache
}

/**
 * How many of a hidden copy's trips its kept route runs, to complete
 * "<copy> from <feed>, … <kept route>": "all 8 of its trips also run by".
 */
export function copyTripsLabel (c: { trips: number, matchedTrips: number }): string {
  if (c.trips > 0 && c.matchedTrips >= c.trips) {
    return `all ${c.trips} of its trips also run by`
  }
  return `${c.matchedTrips} of its ${c.trips} trips also run by`
}

/**
 * The stops without those only hidden routes serve, and with hidden routes left
 * out of the rest's route_stops. `touched` maps each stop a hidden route served
 * to whether it was removed.
 */
function withoutCollapsedRoutes (
  stops: StopGql[],
  hidden: ReadonlyMap<number, unknown>,
): { stops: StopGql[], touched: Map<number, boolean> } {
  const kept: StopGql[] = []
  const touched = new Map<number, boolean>()
  for (const stop of stops) {
    const routeStops = stop.route_stops || []
    if (!routeStops.some(rs => hidden.has(rs.route_id))) {
      kept.push(stop)
      continue
    }
    const remaining = routeStops.filter(rs => !hidden.has(rs.route_id))
    touched.set(stop.id, remaining.length === 0)
    if (remaining.length > 0) {
      kept.push({ ...stop, route_stops: remaining })
    }
  }
  return { stops: kept, touched }
}

/**
 * Hide duplicate copies of routes from the stops and departures the result
 * filter works from, given the routes as marked by the current filters.
 * Undefined when there is nothing to hide, so the caller keeps the scenario
 * data as it is.
 */
export function collapseDuplicateRoutes (
  routes: Route[],
  data: { stops: StopGql[], stopDepartureCache: StopDepartureCache, similarRoutes?: ReadonlyMap<number, SimilarRoute[]> },
): DuplicateRouteCollapse | undefined {
  const collapsed = findDuplicateRoutes(routes, data.similarRoutes)
  if (collapsed.size === 0) {
    return undefined
  }
  const { stops, touched } = withoutCollapsedRoutes(data.stops, collapsed)
  return {
    collapsed,
    touched,
    stops,
    stopDepartureCache: collapsedDepartures(data.stopDepartureCache, collapsed, touched),
  }
}
