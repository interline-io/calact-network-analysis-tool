// Phase 3b: compare each candidate route's trips with those of the routes in
// other feeds that share its route Onestop ID (route-match.ts). The routes
// phase picks the candidates; the duplicate route collapse reads the result.
//
// Each trip's runs are placed by its first stop and its first departure, as
// moments in its agency's timezone. The dates and the service-window fallback
// are the departures phase's, so the comparison sees the trips the views draw:
// a run counts as a trip when it leaves on a requested calendar date, and runs
// the query also returns for the day before can still match one.

import { format } from 'date-fns'
import { chunkArray, parseHMS, serviceDayStart, type GraphQLClient } from '~~/src/core'
import { routeTripStartsQuery, type RouteTripStartsRoute, type RouteTripStartsTrip } from '~~/src/tl'
import { combineRuns, compareRoutes, type RouteComparison, type RouteRuns, type RouteTripRelationship, type TripRun } from '../route-match'
import { frequencySchedule } from './departures'
import { getSelectedDateRange, phaseQueue, type PhaseEmit, type PhaseOpts } from './common'

// Candidate routes per GraphQL request. A request returns each trip once with
// its dates, and only its first stop time, so it stays small.
const SIMILAR_ROUTE_BATCH_SIZE = 10

const SECONDS_PER_DAY = 86400

export interface SimilarRoutesPhaseConfig {
  // Routes to compare: those whose route Onestop ID a route from another feed
  // shares (RoutesPhaseResult.similarRouteCandidateIds).
  routeIds: number[]
  // The departures phase's dates: explicit calendar dates (`yyyy-MM-dd`), else
  // every day from startDate to endDate.
  startDate?: Date
  endDate?: Date
  dates?: string[]
  routeBatchSize?: number
}

// How a route compares with one route in another feed sharing its route
// Onestop ID, from the first route's side, over the compared dates.
export interface SimilarRoute extends RouteComparison {
  // The other route.
  routeId: number
  // The same comparison against all of the other route's feed's routes with
  // this Onestop ID together, since a feed can split one route into several
  // rows, such as one per branch, that no single row covers. The same on each
  // of that feed's entries. feedTrips counts the rows' trips together, and
  // feedMatchedTrips this route's trips matched among them.
  feedTrips: number
  feedMatchedTrips: number
  feedRelationship: RouteTripRelationship
}

// One route as the query returns it, its trips merged across date windows.
interface LoadedRoute {
  id: number
  onestopId: string
  feed: string
  timeZone: string
  trips: Map<number, RouteTripStartsTrip & { allDates: Set<string> }>
}

// The date `days` after a `yyyy-MM-dd` date.
function shiftDate (date: string, days: number): string {
  if (days === 0) {
    return date
  }
  const d = new Date(`${date}T00:00:00`)
  d.setDate(d.getDate() + days)
  return format(d, 'yyyy-MM-dd')
}

// A route's runs: one per trip per service date, or one per start of a
// frequency-based trip. Trips without a timed first stop (flex trips serving
// locations or time windows) have none.
export function routeRuns (
  trips: Iterable<{ service_dates: Iterable<string>, stop_times: RouteTripStartsTrip['stop_times'], frequencies?: RouteTripStartsTrip['frequencies'] }>,
  timeZone: string,
  requested: ReadonlySet<string>,
): RouteRuns {
  const counted: TripRun[] = []
  const around: TripRun[] = []
  const dayStarts = new Map<string, number>()
  for (const trip of trips) {
    const first = trip.stop_times?.[0]
    const firstSeconds = parseHMS(first?.departure_time)
    const firstStop = first?.stop?.geometry?.coordinates
    if (firstSeconds < 0 || !firstStop) {
      continue
    }
    const frequencies = trip.frequencies || []
    let starts = [firstSeconds]
    if (frequencies.length > 0) {
      const schedule = frequencySchedule(frequencies)
      starts = schedule ? schedule.starts.map(t => t + firstSeconds - schedule.anchor) : []
    }
    for (const serviceDate of trip.service_dates) {
      let dayStart = dayStarts.get(serviceDate)
      if (dayStart === undefined) {
        dayStart = serviceDayStart(serviceDate, timeZone)
        dayStarts.set(serviceDate, dayStart)
      }
      for (const t of starts) {
        if (t < 0) {
          continue
        }
        const run = { start: dayStart + t, firstStop }
        // Counted on the calendar date it leaves, as the departures phase
        // files its departures.
        if (requested.has(shiftDate(serviceDate, Math.floor(t / SECONDS_PER_DAY)))) {
          counted.push(run)
        } else {
          around.push(run)
        }
      }
    }
  }
  return { counted, around }
}

/**
 * Compare each route with the routes in other feeds sharing its route Onestop
 * ID, one by one and each feed's together. Routes without such a route get no
 * entry.
 */
export function compareSimilarRoutes (
  routes: { id: number, onestopId: string, feed: string, runs: RouteRuns }[],
): [number, SimilarRoute[]][] {
  const groups = new Map<string, typeof routes>()
  for (const r of routes) {
    if (r.onestopId) {
      groups.set(r.onestopId, [...(groups.get(r.onestopId) ?? []), r])
    }
  }
  const ret: [number, SimilarRoute[]][] = []
  for (const group of groups.values()) {
    const byFeed = new Map<string, typeof routes>()
    for (const r of group) {
      byFeed.set(r.feed, [...(byFeed.get(r.feed) ?? []), r])
    }
    if (byFeed.size < 2) {
      continue
    }
    for (const r of group) {
      const entries: SimilarRoute[] = []
      for (const [feed, rows] of byFeed) {
        if (feed === r.feed) {
          continue
        }
        const together = rows.length > 1 ? compareRoutes(r.runs, combineRuns(rows.map(o => o.runs))) : undefined
        for (const o of rows) {
          const one = compareRoutes(r.runs, o.runs)
          const feedCmp = together ?? one
          entries.push({
            routeId: o.id,
            ...one,
            feedTrips: feedCmp.otherTrips,
            feedMatchedTrips: feedCmp.matchedTrips,
            feedRelationship: feedCmp.relationship,
          })
        }
      }
      entries.sort((a, b) => a.routeId - b.routeId)
      ret.push([r.id, entries])
    }
  }
  return ret.sort(([a], [b]) => a - b)
}

export async function runSimilarRoutesPhase (
  config: SimilarRoutesPhaseConfig,
  client: GraphQLClient,
  emit: PhaseEmit,
  opts: PhaseOpts = {},
): Promise<void> {
  // As the departures phase reads them: `[]` narrows to nothing.
  const selectedDates = config.dates
    ? [...new Set(config.dates)].sort()
    : getSelectedDateRange(config).map(d => format(d, 'yyyy-MM-dd'))
  const requested = new Set(selectedDates)
  const loaded = new Map<number, LoadedRoute>()
  // Routes a request failed for. A group with one is left out rather than
  // compared on some of its trips.
  const failed = new Set<number>()

  const { queue, progressEvent, done } = phaseQueue<{ routeIds: number[], dates: string[] }>('similar-routes', emit, task => fetchTripStarts(task), opts)

  async function fetchTripStarts ({ routeIds, dates }: { routeIds: number[], dates: string[] }): Promise<void> {
    let routes: RouteTripStartsRoute[]
    try {
      const response = await client.query<{ routes: RouteTripStartsRoute[] }>(routeTripStartsQuery, {
        ids: routeIds,
        dates,
        limit: routeIds.length,
      })
      routes = response.data?.routes || []
    } catch (err) {
      for (const id of routeIds) {
        failed.add(id)
      }
      throw err
    }
    for (const route of routes) {
      let r = loaded.get(route.id)
      if (!r) {
        r = {
          id: route.id,
          onestopId: route.onestop_id || '',
          feed: route.feed_version?.feed?.onestop_id || '',
          timeZone: route.agency?.agency_timezone || 'UTC',
          trips: new Map(),
        }
        loaded.set(route.id, r)
      }
      // A trip comes back from each window it runs in; its dates are merged.
      for (const trip of route.trips || []) {
        const seen = r.trips.get(trip.id)
        if (seen) {
          for (const d of trip.service_dates || []) {
            seen.allDates.add(d)
          }
        } else {
          r.trips.set(trip.id, { ...trip, allDates: new Set(trip.service_dates || []) })
        }
      }
    }
  }

  // One task per (route batch × 7-day window), as the departures phase does.
  for (const dates of chunkArray(selectedDates, 7)) {
    for (const routeIds of chunkArray(config.routeIds, config.routeBatchSize ?? SIMILAR_ROUTE_BATCH_SIZE)) {
      queue.enqueueOne({ routeIds, dates })
    }
  }
  await queue.run()

  const routes = [...loaded.values()].map(r => ({
    id: r.id,
    onestopId: r.onestopId,
    feed: r.feed,
    runs: routeRuns([...r.trips.values()].map(t => ({ ...t, service_dates: t.allDates })), r.timeZone, requested),
  }))
  const incomplete = new Set(routes.filter(r => failed.has(r.id)).map(r => r.onestopId))
  const similarRoutes = compareSimilarRoutes(routes.filter(r => !incomplete.has(r.onestopId)))
  console.log(`Compared ${similarRoutes.length} routes with their copies in other feeds`)

  // Sent even when empty, so a consumer can tell a run that found no copies
  // from one that has not compared any yet.
  await emit({ ...progressEvent(), partialData: { similarRoutes } })
  await done()
}
