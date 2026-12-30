// What the client does to the clusters a run sent, in applyScenarioResultFilter:
// drops the stops that left with a removed route, and prunes those with no
// departure close enough to another's. Pure, over data already loaded.

import { format } from 'date-fns'
import { parseHMS, WEEKDAY_BY_GETDAY, type Weekday } from '~~/src/core'
import type { Stop, StopDepartureCache } from '~~/src/tl'
import { MIN_CLUSTER_MEMBERS, stopRouteAgencyIds, type StopCluster, type StopClusterMeta } from './cluster-groups'

/** True if any value in sorted `a` is within `maxGap` of any value in sorted `b`. */
function anyWithin (a: number[], b: number[], maxGap: number): boolean {
  let i = 0
  let j = 0
  while (i < a.length && j < b.length) {
    const av = a[i] as number
    const bv = b[j] as number
    const diff = av - bv
    if (Math.abs(diff) <= maxGap) {
      return true
    }
    if (diff < 0) {
      i++
    } else {
      j++
    }
  }
  return false
}

/**
 * Apply the "max transfer time" temporal filter to clusters (client-side).
 *
 * A member qualifies only if it has a departure within `maxTransferMinutes` of a
 * departure at another currently-kept member. Pruning iterates to a fixed point
 * so removing a member can cascade to members whose only partner it was. After
 * pruning, clusters with fewer than 2 members / 2 agencies are dropped, and the
 * surviving clusters' agency/route id sets are re-derived from the kept members.
 * Each keeps its anchor.
 *
 * When `maxTransferMinutes` is falsy the clusters are returned unchanged.
 *
 * @param clusters - clusters from deriveStopClusters()
 * @param maxTransferMinutes - the temporal threshold (minutes); falsy = off
 * @param departureSecondsByStop - stop id -> all departure times (sec since midnight)
 * @param stopMeta - stop id -> agency/route ids (to re-derive surviving clusters)
 */
export function applyClusterTransferTime (
  clusters: StopCluster[],
  maxTransferMinutes: number | undefined,
  departureSecondsByStop: Map<number, number[]>,
  stopMeta: Map<number, StopClusterMeta>,
): StopCluster[] {
  if (!maxTransferMinutes || maxTransferMinutes <= 0) {
    return clusters
  }
  const maxGap = maxTransferMinutes * 60

  const sortedTimes = new Map<number, number[]>()
  const timesFor = (id: number): number[] => {
    let t = sortedTimes.get(id)
    if (!t) {
      t = [...(departureSecondsByStop.get(id) ?? [])].sort((a, b) => a - b)
      sortedTimes.set(id, t)
    }
    return t
  }

  const result: StopCluster[] = []
  for (const cluster of clusters) {
    const kept = new Set<number>(cluster.memberStopIds)
    let changed = true
    while (changed) {
      changed = false
      for (const m of [...kept]) {
        let hasPartner = false
        for (const o of kept) {
          if (o === m) {
            continue
          }
          if (anyWithin(timesFor(m), timesFor(o), maxGap)) {
            hasPartner = true
            break
          }
        }
        if (!hasPartner) {
          kept.delete(m)
          changed = true
        }
      }
    }
    const next = withMembers(cluster, [...kept], stopMeta)
    if (next) {
      result.push(next)
    }
  }
  return result
}

// The cluster with only the given members, its agencies and routes recounted
// from them, or undefined once it no longer has two members serving two
// agencies. It keeps its anchor; restrictClustersToStops moves an anchor whose
// stop left the results.
function withMembers (cluster: StopCluster, memberStopIds: number[], stopMeta: Map<number, StopClusterMeta>): StopCluster | undefined {
  if (memberStopIds.length < MIN_CLUSTER_MEMBERS) {
    return undefined
  }
  const agencyIds = new Set<number>()
  const routeIds = new Set<number>()
  for (const id of memberStopIds) {
    const meta = stopMeta.get(id)
    meta?.agencyIds.forEach(a => agencyIds.add(a))
    meta?.routeIds.forEach(r => routeIds.add(r))
  }
  if (agencyIds.size < 2) {
    return undefined
  }
  return {
    ...cluster,
    memberStopIds: [...memberStopIds].sort((a, b) => a - b),
    agencyIds: [...agencyIds].sort((a, b) => a - b),
    routeIds: [...routeIds].sort((a, b) => a - b),
  }
}

// Restrict the proximity clusters to the given stops, after routes have been
// removed from the results (route-removal.ts): the stops only they served are
// gone, and the rest's route_stops no longer list them. Agencies and routes are
// recounted from what remains, so a hub that only looked cross-agency because
// one route was published in two feeds goes when one of them is hidden as a
// duplicate.
//
// This filters the server's members rather than rebuilding the clusters, which
// would need the neighbor lists the cluster phase does not keep. The server
// picks one member per agency, so where a removed member was picked over
// another stop of its agency in reach, the cluster loses that agency here even
// though a rebuilt one would keep it through the other stop.
export function restrictClustersToStops (clusters: StopCluster[] | undefined, stops: Stop[]): StopCluster[] | undefined {
  if (!clusters?.length) {
    return clusters
  }
  const stopById = new Map<number, Stop>(stops.map(s => [s.id, s]))
  const stopMeta = new Map<number, StopClusterMeta>()
  for (const cluster of clusters) {
    for (const id of cluster.memberStopIds) {
      const stop = stopById.get(id)
      if (stop) {
        stopMeta.set(id, stopRouteAgencyIds(stop.route_stops))
      }
    }
  }
  return clusters.flatMap((c) => {
    const kept = withMembers(c, c.memberStopIds.filter(id => stopMeta.has(id)), stopMeta)
    if (!kept) {
      return []
    }
    // The anchor's stop can leave with a removed route; the circle then moves
    // to the lowest member that stays.
    return [stopById.has(kept.anchorStopId) ? kept : { ...kept, anchorStopId: kept.memberStopIds[0]! }]
  })
}

// Build the temporal-prune inputs (per-stop departure seconds + agency/route
// meta) from the already-loaded departures, then prune the proximity clusters
// via applyClusterTransferTime. Runs client-side in applyScenarioResultFilter.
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
  // The prune needs departures; if the scenario loaded without them the cache is
  // empty, so keep the proximity clusters rather than silently dropping every one.
  if (maxTransferMinutes && maxTransferMinutes > 0 && sdCache.isEmpty()) {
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
  // each departure value (below) keeps the prune from matching departures on
  // different service days as if they were same-day.
  const eligibleDates = selectedDateRange
    .filter((date) => {
      const dow = WEEKDAY_BY_GETDAY[date.getDay()]
      return effectiveWeekdays == null || (!!dow && effectiveWeekdays.includes(dow))
    })
    .map(date => ({ dateKey: format(date, 'yyyy-MM-dd'), dayOffset: Math.floor(date.getTime() / 86_400_000) }))
  const departureSecondsByStop = new Map<number, number[]>()
  const stopMeta = new Map<number, StopClusterMeta>()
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
    const times: number[] = []
    for (const { dateKey, dayOffset } of eligibleDates) {
      const dayBase = dayOffset * 86_400
      for (const st of sdCache.get(id, dateKey)) {
        if (st.departureTime >= startSeconds && st.departureTime <= endSeconds) {
          times.push(dayBase + (st.departureTime % 86_400))
        }
      }
    }
    departureSecondsByStop.set(id, times)
    stopMeta.set(id, stopRouteAgencyIds(stop.route_stops))
  }
  return applyClusterTransferTime(clusters, maxTransferMinutes, departureSecondsByStop, stopMeta)
}
