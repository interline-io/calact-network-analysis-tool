// What the client does to the clusters a run sent, in applyScenarioResultFilter:
// drops the stops that left with a removed route, and hides clusters whose
// agencies don't depart near one another. Pure, over data already loaded.

import { format } from 'date-fns'
import { parseHMS, STOP_CLUSTER_MIN_AGENCIES, WEEKDAY_BY_GETDAY, type Weekday } from '~~/src/core'
import type { Stop, StopDepartureCache } from '~~/src/tl'
import { MIN_CLUSTER_MEMBERS, stopRouteAgencyIds, type StopCluster } from './cluster-groups'

/** A departure from a cluster's stop, by the agency that runs it. */
export interface AgencyDeparture {
  agencyId: number
  /** Seconds, on a scale that runs across days. */
  time: number
}

// Whether two agencies depart within `maxGap` seconds of each other. In time
// order, the closest departures of different agencies are always neighbors.
function agenciesDepartWithin (departures: AgencyDeparture[], maxGap: number): boolean {
  const ordered = [...departures].sort((a, b) => a.time - b.time)
  return ordered.some((d, i) => {
    const last = ordered[i - 1]
    return !!last && last.agencyId !== d.agencyId && d.time - last.time <= maxGap
  })
}

/**
 * Apply the "transfer time" filter to clusters (client-side): keep those where
 * two different agencies depart within `maxTransferMinutes` of each other, from
 * any of its stops, one they share included. A cluster stays whole or goes, so
 * the map, the reports and the Transfer Analyst see the same stops in it.
 *
 * When `maxTransferMinutes` is falsy the clusters are returned unchanged.
 */
export function applyClusterTransferTime (
  clusters: StopCluster[],
  maxTransferMinutes: number | undefined,
  departuresByStop: Map<number, AgencyDeparture[]>,
): StopCluster[] {
  if (!maxTransferMinutes || maxTransferMinutes <= 0) {
    return clusters
  }
  return clusters.filter(c => agenciesDepartWithin(c.memberStopIds.flatMap(id => departuresByStop.get(id) ?? []), maxTransferMinutes * 60))
}

// Restrict the proximity clusters to the given stops, after routes have been
// removed from the results (route-removal.ts): the stops only they served are
// gone, and the rest's route_stops no longer list them. Agencies and routes are
// recounted from what remains, so a hub that only looked cross-agency because
// one route was published in two feeds goes when one of them is hidden as a
// duplicate.
//
// This filters the server's members rather than rebuilding the clusters, which
// would need the neighbor lists the cluster phase does not keep. With one stop
// per agency, where a removed member was picked over another stop of its agency
// in reach, the cluster loses that agency here even though a rebuilt one would
// keep it through the other stop.
export function restrictClustersToStops (clusters: StopCluster[] | undefined, stops: Stop[]): StopCluster[] | undefined {
  if (!clusters?.length) {
    return clusters
  }
  const stopById = new Map<number, Stop>(stops.map(s => [s.id, s]))
  return clusters.flatMap((c) => {
    const members = c.memberStopIds.map(id => stopById.get(id)).filter(s => !!s)
    const { agencyIds, routeIds } = stopRouteAgencyIds(members.flatMap(s => s.route_stops))
    if (members.length < MIN_CLUSTER_MEMBERS || agencyIds.length < STOP_CLUSTER_MIN_AGENCIES) {
      return []
    }
    return [{
      ...c,
      // The anchor's stop can leave with a removed route; the circle then
      // moves to the lowest member that stays.
      anchorStopId: stopById.has(c.anchorStopId) ? c.anchorStopId : members[0]!.id,
      memberStopIds: members.map(s => s.id),
      agencyIds: agencyIds.sort((a, b) => a - b),
      routeIds: routeIds.sort((a, b) => a - b),
    }]
  })
}

// Gather each stop's departures, by agency, from those already loaded, then
// filter the proximity clusters via applyClusterTransferTime. Runs client-side in applyScenarioResultFilter.
export function deriveFilteredStopClusters (
  proximityClusters: StopCluster[] | undefined,
  maxTransferMinutes: number | undefined,
  stopFeatures: Stop[],
  sdCache: StopDepartureCache,
  selectedDateRange: Date[],
  effectiveWeekdays: Weekday[] | undefined,
  startTimeValue: string,
  endTimeValue: string,
): StopCluster[] {
  const clusters = proximityClusters || []
  if (clusters.length === 0) {
    return []
  }
  // With the filter off there is nothing to work out. Nor is there without
  // departures: keep every cluster rather than silently dropping them all.
  if (!maxTransferMinutes || sdCache.isEmpty()) {
    return clusters
  }
  const memberIds = new Set<number>()
  for (const cluster of clusters) {
    for (const id of cluster.memberStopIds) {
      memberIds.add(id)
    }
  }
  const stopById = new Map<number, Stop>(stopFeatures.map(s => [s.id, s]))
  const startSeconds = parseHMS(startTimeValue)
  const endSeconds = parseHMS(endTimeValue)
  // Weekday-eligible dates, each with a calendar-day offset. Folding the day into
  // each departure value (below) keeps the filter from matching departures on
  // different service days as if they were same-day.
  const eligibleDates = selectedDateRange
    .filter((date) => {
      const dow = WEEKDAY_BY_GETDAY[date.getDay()]
      return effectiveWeekdays == null || (!!dow && effectiveWeekdays.includes(dow))
    })
    .map(date => ({ dateKey: format(date, 'yyyy-MM-dd'), dayOffset: Math.floor(date.getTime() / 86_400_000) }))
  const departuresByStop = new Map<number, AgencyDeparture[]>()
  for (const id of memberIds) {
    const stop = stopById.get(id)
    if (!stop) {
      continue
    }
    // dayBase * 86400 + secs-since-midnight: a same-day departure keeps its
    // ordering, while different days land >= 86400s apart (always > maxGap).
    //
    // A departure is filed under the date it falls on but keeps the feed's
    // seconds, so an after-midnight one reads 24:00:00 or later and has to be
    // folded into the day before it is added, or it lands a day late.
    const agencyByRoute = new Map(stop.route_stops.map(rs => [rs.route_id, rs.agency_id]))
    const departures: AgencyDeparture[] = []
    for (const { dateKey, dayOffset } of eligibleDates) {
      const dayBase = dayOffset * 86_400
      for (const st of sdCache.get(id, dateKey)) {
        const agencyId = agencyByRoute.get(st.routeId)
        if (agencyId !== undefined && st.departureTime >= startSeconds && st.departureTime <= endSeconds) {
          departures.push({ agencyId, time: dayBase + (st.departureTime % 86_400) })
        }
      }
    }
    departuresByStop.set(id, departures)
  }
  return applyClusterTransferTime(clusters, maxTransferMinutes, departuresByStop)
}
