/**
 * Route matching: how the trips of two routes compare, for routes that may be
 * copies of the same service published by different feeds. Ported from
 * transitland-lib's internal/routematch (interline-io/transitland-lib#846,
 * closed in favor of doing this in CALACT); the similar-routes phase supplies
 * the runs, and the duplicate route collapse reads the result.
 *
 * Pure: no fetching. A run is one trip on one day, or one start of a
 * frequency-based trip, placed in time by its first departure and in space by
 * its first stop.
 */

import {
  haversineMeters,
  SIMILAR_ROUTE_FIRST_STOP_MAX_METERS,
  SIMILAR_ROUTE_RUN_IN_FRACTION,
  SIMILAR_ROUTE_START_TOLERANCE_SECONDS,
} from '~~/src/core'

export interface RouteMatchOptions {
  // Two runs can match only when they start within this many seconds...
  startToleranceSeconds: number
  // ...and their first stops are within this many meters.
  firstStopMaxMeters: number
  // A route's trips run in another's when at least this share are matched.
  runInFraction: number
}

export const DEFAULT_ROUTE_MATCH_OPTIONS: RouteMatchOptions = {
  startToleranceSeconds: SIMILAR_ROUTE_START_TOLERANCE_SECONDS,
  firstStopMaxMeters: SIMILAR_ROUTE_FIRST_STOP_MAX_METERS,
  runInFraction: SIMILAR_ROUTE_RUN_IN_FRACTION,
}

export interface TripRun {
  // When the run leaves its first stop, in Unix seconds: its service day's
  // start in its agency's timezone plus the stop time (serviceDayStart), so a
  // run written as 24:15 on one date and one written as 00:15 on the next
  // start together, as do copies published in different timezones.
  start: number
  // The run's first stop, as [lon, lat].
  firstStop: GeoJSON.Position
}

// A route's runs: those on the compared dates, which count as its trips, and
// those on the days around them, which a run on the compared dates may still
// match. A run past midnight on one side then meets its copy written on the
// next date.
export interface RouteRuns {
  counted: TripRun[]
  around: TripRun[]
}

// How a route's trips compare with another route's, from the first route's
// side. Open to new values.
export type RouteTripRelationship
  = | 'SAME_TRIPS' // each runs the other's trips
    | 'SUBSET' // its trips run in the other's, which runs more
    | 'SUPERSET' // the other's trips run in its own, and it runs more
    | 'PARTIAL' // some trips match, but neither's run in the other's
    | 'DISJOINT' // no trip matches
    | 'NO_TRIPS' // it runs no trips on the compared dates
    | 'OTHER_NO_TRIPS' // the other runs none

export interface RouteComparison {
  // The first route's trips, and the other's, on the compared dates.
  trips: number
  otherTrips: number
  // The first route's trips matched to the other's, one pair each.
  matchedTrips: number
  relationship: RouteTripRelationship
}

function byStart (runs: TripRun[]): TripRun[] {
  return [...runs].sort((x, y) => x.start - y.start)
}

/**
 * How many runs of `a` pair with a run of `b`, each run with at most one other.
 * Taking a's runs in start order, each pairs with the earliest unmatched run of
 * b within the start tolerance whose first stop is close enough. With windows
 * of one width this pairs as many runs as any matching could, so swapping a and
 * b gives the same count.
 */
export function matchTrips (a: TripRun[], b: TripRun[], opts: RouteMatchOptions = DEFAULT_ROUTE_MATCH_OPTIONS): number {
  const as = byStart(a)
  const bs = byStart(b)
  const used = new Array<boolean>(bs.length).fill(false)
  const tol = opts.startToleranceSeconds
  let pairs = 0
  let lo = 0
  for (const ta of as) {
    while (lo < bs.length && (used[lo] || bs[lo]!.start < ta.start - tol)) {
      lo++
    }
    for (let k = lo; k < bs.length && bs[k]!.start <= ta.start + tol; k++) {
      if (used[k] || haversineMeters(ta.firstStop, bs[k]!.firstStop) > opts.firstStopMaxMeters) {
        continue
      }
      used[k] = true
      pairs++
      break
    }
  }
  return pairs
}

/**
 * How a route with `trips` trips relates to one with `otherTrips`. `matched`
 * is how many of the first route's trips pair with the other's, and
 * `otherMatched` how many of the other's pair with the first's; they can
 * differ when one side's trips also match runs on the days around the
 * compared dates.
 */
export function relate (trips: number, otherTrips: number, matched: number, otherMatched: number, opts: RouteMatchOptions = DEFAULT_ROUTE_MATCH_OPTIONS): RouteTripRelationship {
  if (trips === 0) {
    return 'NO_TRIPS'
  }
  if (otherTrips === 0) {
    return 'OTHER_NO_TRIPS'
  }
  if (matched === 0 && otherMatched === 0) {
    return 'DISJOINT'
  }
  const runsIn = matched / trips >= opts.runInFraction
  const otherRunsIn = otherMatched / otherTrips >= opts.runInFraction
  if (runsIn && otherRunsIn) {
    return 'SAME_TRIPS'
  }
  if (runsIn) {
    return 'SUBSET'
  }
  if (otherRunsIn) {
    return 'SUPERSET'
  }
  return 'PARTIAL'
}

/**
 * Match each side's trips in the other's runs, counting only the runs on the
 * compared dates, and say how the two relate.
 */
export function compareRoutes (a: RouteRuns, b: RouteRuns, opts: RouteMatchOptions = DEFAULT_ROUTE_MATCH_OPTIONS): RouteComparison {
  const matchedTrips = matchTrips(a.counted, [...b.counted, ...b.around], opts)
  const otherMatched = matchTrips(b.counted, [...a.counted, ...a.around], opts)
  return {
    trips: a.counted.length,
    otherTrips: b.counted.length,
    matchedTrips,
    relationship: relate(a.counted.length, b.counted.length, matchedTrips, otherMatched, opts),
  }
}

/**
 * Several routes' runs as one, for comparing a route with all of a feed's rows
 * together.
 */
export function combineRuns (runs: RouteRuns[]): RouteRuns {
  return {
    counted: runs.flatMap(r => r.counted),
    around: runs.flatMap(r => r.around),
  }
}
