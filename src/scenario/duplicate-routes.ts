/**
 * Duplicate route collapse
 *
 * One real route can be published in more than one feed: a Trillium feed and
 * its flex build, an aggregator that republishes an agency's routes, an agency
 * feed that also carries a neighbor's service. Each duplicate is its own route
 * record, so without this the reports list the route twice, the counts include
 * it twice and the map draws it twice.
 *
 * The similar-routes phase reports, for each route, the routes in other feeds
 * sharing its route Onestop ID and how their trips compare on the days the
 * departures phase fetches (route-match.ts). Two routes are duplicates when
 * one's trips run in the other's: SAME_TRIPS, SUBSET or SUPERSET. Partial,
 * disjoint and no-trips relationships are never collapsed. A route with no
 * trips on those dates is already unmarked by the service filters, and hiding
 * it would need evidence that it is a duplicate.
 *
 * Whether a route's trips run in another's comes from its own comparison, with
 * its own trip counts. Up to a tenth of them may go unmatched
 * (SIMILAR_ROUTE_RUN_IN_FRACTION), counted over every compared date. When the
 * filters narrow the days or times, those unmatched trips could be all the
 * route runs there, so a route is then hidden only when every one of its trips
 * matched.
 *
 * Duplicates form groups. In each group the routes of one feed are kept, chosen
 * by, in order:
 *   1. any of its routes passes the current filters, so filtering to the
 *      agency, mode or fare of one duplicate never makes the route vanish;
 *   2. the fewest agencies in the scenario, so an agency's own feed is kept
 *      over a feed that also carries other agencies' routes;
 *   3. the newest timetable (the latest start of its feed version's calendar),
 *      so an agency's current edition is kept over another publisher's older
 *      duplicate, which can run more trips because it predates a service cut;
 *   4. the most trips on the group's routes over the compared dates;
 *   5. the most routes in the scenario, so a flex build is kept over the plain
 *      build it extends;
 *   6. the feed Onestop ID, compared by code point.
 * A route from another feed is hidden only when its trips run in a kept route,
 * and, if it passes the filters, only behind a kept route that passes them
 * too. The feeds after the kept one then take their turn in the same order,
 * each keeping its routes still showing, so a third feed's duplicate is
 * compared with the second's.
 *
 * The result filter removes the hidden routes (route-removal.ts) after routes
 * are marked and before stops, departures and clusters are derived, so every
 * browse report, count, map layer and export sees one route. The stop-visit
 * thresholds apply after that, so they can unmark a kept route whose own stops
 * fall short while a hidden duplicate's stops would have passed. The WSDOT
 * reports, which fold departures without their routes, do not collapse.
 */

import { getFeedOnestopId, routesById, type Route } from '~~/src/tl'
import { groupBy } from '~~/src/core/collections'
import type { RouteTripRelationship } from './route-match'
import type { SimilarRoute } from './phases/similar-routes'

// A route's trips running in another's, over the compared dates.
interface RunsIn {
  matchedTrips: number
  trips: number
}

// A route hidden as a duplicate of one kept from another feed, with the metrics
// worked out before the collapse hid it, against the first of the kept routes
// its trips run in.
export interface HiddenDuplicate extends RunsIn {
  route: Route
  // The kept routes its trips run in, most matched trips first.
  keptRouteIds: number[]
}

// Code point order, the same in every locale.
function compareCodePoints (a: string, b: string): number {
  return a < b ? -1 : (a > b ? 1 : 0)
}

// From a route's side, the relationships in which its trips run in the
// other's, and those that make the two duplicates either way.
const RUNS_IN: ReadonlySet<RouteTripRelationship> = new Set(['SAME_TRIPS', 'SUBSET'])
const DUPLICATES: ReadonlySet<RouteTripRelationship> = new Set(['SAME_TRIPS', 'SUBSET', 'SUPERSET'])

/**
 * Find the routes to hide as duplicates of a route kept from another feed,
 * keyed by the hidden route's id, given the routes as marked by the current
 * filters. With `everyTrip`, for filters that narrow the days or times, a
 * route's trips run in another's only when all of them matched.
 */
export function findDuplicateRoutes (
  routes: Route[],
  similarRoutes: ReadonlyMap<number, SimilarRoute[]> | undefined,
  { everyTrip }: { everyTrip: boolean },
): Map<number, HiddenDuplicate> {
  const ret = new Map<number, HiddenDuplicate>()
  const byId = routesById(routes)

  // runsIn.get(a)?.get(b): a's trips run in b's, from a's own comparison.
  const runsIn = new Map<number, Map<number, RunsIn>>()
  const tripsOf = new Map<number, number>()
  const parent = new Map<number, number>()
  // Routes joined to a duplicate in another feed.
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
      if (!other || other.id === route.id || getFeedOnestopId(other) === getFeedOnestopId(route) || !DUPLICATES.has(s.relationship)) {
        continue
      }
      tripsOf.set(route.id, s.trips)
      tripsOf.set(other.id, s.otherTrips)
      parent.set(find(route.id), find(other.id))
      linked.add(route.id)
      linked.add(other.id)
      if (RUNS_IN.has(s.relationship) && (!everyTrip || s.matchedTrips >= s.trips)) {
        const into = runsIn.get(route.id) ?? new Map<number, RunsIn>()
        into.set(other.id, { matchedTrips: s.matchedTrips, trips: s.trips })
        runsIn.set(route.id, into)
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
  for (const [feed, feedRouteList] of groupBy(routes, getFeedOnestopId)) {
    feedRoutes.set(feed, feedRouteList.length)
    feedAgencies.set(feed, new Set(feedRouteList.map(r => r.agency?.id)))
    feedStart.set(feed, feedRouteList.reduce((latest, r) => {
      const start = r.feed_version?.earliest_calendar_date || ''
      return start > latest ? start : latest
    }, ''))
  }

  for (const ids of groupBy(linked, find).values()) {
    const group = ids.map(id => byId.get(id)!)
    const byFeed = groupBy(group, getFeedOnestopId)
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
    // of the feeds after it that run in them, so duplicates in feeds after the
    // first are compared with each other too.
    const order = new Map(feeds.map((feed, i) => [feed, i]))
    for (const [i, keptFeed] of feeds.entries()) {
      const kept = new Map(byFeed.get(keptFeed)!.filter(r => !ret.has(r.id)).map(r => [r.id, r]))
      if (kept.size === 0) {
        continue
      }
      for (const route of group) {
        if (order.get(getFeedOnestopId(route))! <= i || ret.has(route.id)) {
          continue
        }
        const into = [...(runsIn.get(route.id) || new Map<number, RunsIn>()).entries()]
          .filter(([other]) => kept.has(other))
          .sort(([ia, a], [ib, b]) => b.matchedTrips - a.matchedTrips || ia - ib)
        const keptRouteIds = into.map(([other]) => other)
        // A route that passes the filters is hidden only behind one that does
        // too, so filtering never makes the route vanish.
        if (into.length > 0 && (!route.marked || keptRouteIds.some(id => kept.get(id)!.marked))) {
          ret.set(route.id, { ...into[0]![1], route, keptRouteIds })
        }
      }
    }
  }
  return ret
}

/**
 * How many of a hidden duplicate's trips its kept route runs, to complete
 * "<duplicate> from <feed>, … <kept route>": "all 8 of its trips also run by".
 */
export function duplicateTripsLabel (c: { trips: number, matchedTrips: number }): string {
  if (c.trips > 0 && c.matchedTrips >= c.trips) {
    return `all ${c.trips} of its trips also run by`
  }
  return `${c.matchedTrips} of its ${c.trips} trips also run by`
}
