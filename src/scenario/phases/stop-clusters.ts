/**
 * Stop Clustering for Key Transit Hubs
 *
 * Identifies clusters of nearby stops that could act as cross-agency transfer
 * hubs. The design (see docs/stop-clustering-plan.md) splits the work across
 * three pieces:
 *
 *   1. deriveStopClusters() — pure graph/assignment over proximity edges. Runs
 *      SERVER-SIDE in runStopClustersPhase(). Does NO geometry itself: the edges
 *      (from PostGIS Stop.nearby_stops) already encode "within max distance".
 *
 *   2. runStopClustersPhase() / fetchStopClusterInputs() — the server-side
 *      scenario phase: paginate the scenario stops with their nearby_stops
 *      neighbors, then run deriveStopClusters and emit the result.
 *
 *   3. applyClusterTransferTime() — runs CLIENT-SIDE in applyScenarioResultFilter,
 *      pruning members that lack a temporally-adjacent partner using the
 *      already-loaded departure times. Pure time arithmetic.
 */

import { format } from 'date-fns'
import {
  censusGeographyName,
  chunkArray,
  parseHMS,
  stopLocationFilter,
  TaskQueue,
  STOP_CLUSTER_NEAR_MAX_RADIUS,
  STOP_CLUSTER_NEAR_RADIUS_FACTOR,
  WEEKDAY_BY_GETDAY,
  type GraphQLClient,
  type Weekday,
  type QueryArea,
} from '~~/src/core'
import {
  stopCensusQuery,
  stopClusterNearQuery,
  stopClusterQuery,
  type Stop,
  type StopCensusGeography,
  type StopClusterNearResponse,
  type StopClusterStopResponse,
  type StopDepartureCache,
} from '~~/src/tl'
import { fetchStopUnionGeographies } from './buffer-passes'
import { chooseNearName, chooseStopName, type NamedStop } from './cluster-names'
import {
  PHASE_MAX_CONCURRENT_REQUESTS,
  phaseDone,
  phaseQueue,
  type FeedVersionRef,
  type PhaseEmit,
  type PhaseOpts,
} from './common'

/** Minimal per-stop input for clustering, decoupled from GraphQL types. */
export interface ClusterInputStop {
  id: number
  /** Distinct agency ids serving this stop (derived from route_stops). */
  agencyIds: number[]
  /** Distinct route ids serving this stop (derived from route_stops). */
  routeIds: number[]
  /** Stop ids within the max distance, from PostGIS nearby_stops (server-side). */
  neighborIds: number[]
  /** For naming the cluster: the stop's name, its parent station's, and its feed. */
  name?: string
  parentName?: string
  feedOnestopId?: string
}

/** Per-stop agency/route metadata, used when re-deriving a pruned cluster. */
export interface StopClusterMeta {
  agencyIds: number[]
  routeIds: number[]
}

// The census layers that say where a cluster is.
export const CLUSTER_PLACE_LAYERS = ['place', 'county', 'uac20'] as const
export type ClusterPlaceLayer = typeof CLUSTER_PLACE_LAYERS[number]

// Which stops a cluster takes:
//  - 'agency': as few as bring its agencies together, about one per agency
//  - 'distance': every stop within the distance of its anchor
//  - 'chained': every stop within the distance of any other in it (TNExT's hubs)
export const CLUSTER_MEMBERSHIPS = ['agency', 'distance', 'chained'] as const
export type ClusterMembership = typeof CLUSTER_MEMBERSHIPS[number]

/** A computed cross-agency transfer-hub cluster. Lean + JSON-serializable. */
export interface StopCluster {
  /** Stable id, namespaced to avoid colliding with stop ids on the map. */
  id: string
  /**
   * The stop the cluster ball is centered on (the map circle centers here); a
   * member when the cluster is built. The max-transfer-time prune keeps it, and
   * the name, as members drop: the hub keeps its circle and its name. It moves
   * only when removing routes takes its stop out of the results
   * (restrictClustersToStops).
   */
  anchorStopId: number
  /** Member stop ids (>= 2), as many as the ClusterMembership takes. */
  memberStopIds: number[]
  /** The names of the census places, counties and urban areas its stops are in. */
  places?: Partial<Record<ClusterPlaceLayer, string[]>>
  /** Distinct agency ids present across member stops (>= 2). */
  agencyIds: number[]
  /** Distinct route ids present across member stops. */
  routeIds: number[]
  /** The max distance (meters) used — drives the map circle radius. */
  maxDistanceMeters: number
  /**
   * One of the members' own GTFS names (cluster-names.ts); generic only where
   * no member stop has a name at all.
   */
  name: string
  /** A better-known place just outside the cluster, for "near …". */
  nearName?: string
}

/** A cluster needs at least this many member stops (a hub is multi-stop). */
const MIN_CLUSTER_MEMBERS = 2

/**
 * Choose representative stops covering the ball's agencies. Stops are processed
 * richest first (more routes, then lowest id) for deterministic, stable results,
 * and a stop is kept only if it adds at least one agency not yet covered. A
 * chosen stop then claims ALL of its agencies, so a later stop is admitted only
 * when it brings a genuinely new agency — though it may also serve agencies an
 * earlier member already covered (one multi-agency stop can cover several).
 */
function selectClusterMembers (
  ballStopIds: number[],
  byId: Map<number, ClusterInputStop>,
  // A stop to take first, before the richest: the anchor, where it would
  // otherwise lose to a busier stop of its own agency.
  seed?: number,
): number[] {
  const ordered = ballStopIds
    .map(id => byId.get(id))
    .filter((s): s is ClusterInputStop => !!s)
    .sort((a, b) => Number(b.id === seed) - Number(a.id === seed) || (b.routeIds.length - a.routeIds.length) || (a.id - b.id))
  const coveredAgencies = new Set<number>()
  const chosen: number[] = []
  for (const stop of ordered) {
    const newAgency = stop.agencyIds.find(a => !coveredAgencies.has(a))
    if (newAgency === undefined) {
      continue
    }
    chosen.push(stop.id)
    for (const a of stop.agencyIds) {
      coveredAgencies.add(a)
    }
  }
  return chosen
}

interface ClusterCandidate {
  anchor: number
  members: number[]
  agencies: number
  // Members chosen starting from the anchor, not busiest-first.
  seeded: boolean
}

// Negative where `a` is the better cluster: the most agencies, then the fewest
// stops to bring them together (so a seeded anchor that only repeats an agency
// does not win by size), then members chosen busiest-first over a seeded set,
// then the lowest anchor id.
function compareCandidates (a: ClusterCandidate, b: ClusterCandidate): number {
  return (b.agencies - a.agencies)
    || (a.members.length - b.members.length)
    || (Number(a.seeded) - Number(b.seeded))
    || (a.anchor - b.anchor)
}

/** Build a StopCluster from a chosen member set, unioning agency/route ids. */
function buildCluster (
  anchor: number,
  memberStopIds: number[],
  byId: Map<number, ClusterInputStop>,
  maxDistanceMeters: number,
): StopCluster {
  const agencyIds = new Set<number>()
  const routeIds = new Set<number>()
  for (const id of memberStopIds) {
    const stop = byId.get(id)
    if (!stop) {
      continue
    }
    for (const a of stop.agencyIds) {
      agencyIds.add(a)
    }
    for (const r of stop.routeIds) {
      routeIds.add(r)
    }
  }
  const name = chooseStopName(namedStops(memberStopIds, byId))?.name ?? `Stop cluster ${anchor}`
  return {
    id: `cluster:${anchor}`,
    anchorStopId: anchor,
    memberStopIds: [...memberStopIds].sort((a, b) => a - b),
    agencyIds: [...agencyIds].sort((a, b) => a - b),
    routeIds: [...routeIds].sort((a, b) => a - b),
    maxDistanceMeters,
    name,
  }
}

// The named stops among `ids`, as cluster-names.ts takes them.
function namedStops (ids: number[], byId: Map<number, ClusterInputStop>): NamedStop[] {
  const out: NamedStop[] = []
  for (const id of ids) {
    const stop = byId.get(id)
    if (stop?.name) {
      out.push({ name: stop.name, parentName: stop.parentName, feedOnestopId: stop.feedOnestopId ?? '' })
    }
  }
  return out
}

/**
 * Group nearby stops into cross-agency transfer-hub clusters.
 *
 * Each candidate cluster is an "anchor ball": a stop plus its in-distance
 * neighbors (so a circle of radius = maxDistanceMeters centered on the anchor
 * contains every member). Within a ball, one representative stop is chosen per
 * agency. Clusters are assigned greedily — repeatedly take the largest valid
 * candidate, emit it, remove its stops from the pool, and recompute — so the
 * result is disjoint (no stop in two clusters) and prefers larger hubs.
 *
 * @param stops - per-stop agency/route/neighbor data (neighbors from PostGIS)
 * @param maxDistanceMeters - the distance used, stamped on each cluster
 * @param membership - which of the stops near an anchor its cluster takes
 * @returns disjoint clusters, each with >= 2 member stops and >= 2 agencies
 */
export function deriveStopClusters (
  stops: ClusterInputStop[],
  maxDistanceMeters: number,
  membership: ClusterMembership = 'agency',
): StopCluster[] {
  const byId = new Map<number, ClusterInputStop>()
  for (const s of stops) {
    byId.set(s.id, s)
  }

  // Build undirected adjacency (nearby_stops should be symmetric, but don't
  // assume — link both directions and ignore dangling/self edges).
  const adj = new Map<number, Set<number>>()
  const link = (a: number, b: number): void => {
    if (a === b || !byId.has(a) || !byId.has(b)) {
      return
    }
    let set = adj.get(a)
    if (!set) {
      set = new Set<number>()
      adj.set(a, set)
    }
    set.add(b)
  }
  for (const s of stops) {
    for (const n of s.neighborIds) {
      link(s.id, n)
      link(n, s.id)
    }
  }

  if (membership === 'chained') {
    return chainedClusters(byId, adj, maxDistanceMeters)
  }

  const pool = new Set<number>(byId.keys())
  const clusters: StopCluster[] = []

  // Greedy maximal assignment. Recomputing the best candidate each round is
  // O(rounds * stops * degree); fine for the hundreds-to-low-thousands of stops
  // in a typical bbox. Revisit with spatial bucketing if it ever gets hot.
  // Agencies a member set brings together.
  const agencyCount = (members: number[]): number => new Set(members.flatMap(id => byId.get(id)?.agencyIds || [])).size

  for (;;) {
    let best: ClusterCandidate | null = null
    for (const anchor of pool) {
      const neighbors = adj.get(anchor)
      const ball = [anchor]
      if (neighbors) {
        for (const id of neighbors) {
          if (pool.has(id)) {
            ball.push(id)
          }
        }
      }
      // The map draws the cluster's circle around its anchor, so the anchor
      // must be one of the stops it holds. Where the anchor loses to a busier
      // stop of its own agency, the members are chosen again starting from it.
      let members = selectClusterMembers(ball, byId)
      const seeded = !members.includes(anchor)
      if (seeded) {
        members = selectClusterMembers(ball, byId, anchor)
      }
      if (members.length < MIN_CLUSTER_MEMBERS || !members.includes(anchor)) {
        continue
      }
      const candidate = { anchor, members, agencies: agencyCount(members), seeded }
      if (!best || compareCandidates(candidate, best) < 0) {
        best = candidate
      }
    }
    if (!best) {
      break
    }
    // Every stop left near the anchor, or only those chosen to bring the
    // agencies together. A stop no route serves adds nothing.
    const members = membership === 'distance'
      ? [best.anchor, ...(adj.get(best.anchor) ?? [])].filter(id => pool.has(id) && byId.get(id)!.routeIds.length > 0)
      : best.members
    clusters.push(buildCluster(best.anchor, members, byId, maxDistanceMeters))
    for (const id of members) {
      pool.delete(id)
    }
  }
  return clusters
}

// Clusters as TNExT's hub reports group stops: any stop within the distance of
// one already in the cluster joins it, whatever its agency, so a cluster can
// reach well past the distance. The anchor is the stop with the most neighbors.
function chainedClusters (
  byId: Map<number, ClusterInputStop>,
  adj: Map<number, Set<number>>,
  maxDistanceMeters: number,
): StopCluster[] {
  const served = (id: number) => byId.get(id)!.routeIds.length > 0
  const seen = new Set<number>()
  const clusters: StopCluster[] = []
  for (const start of byId.keys()) {
    if (seen.has(start) || !served(start)) {
      continue
    }
    seen.add(start)
    const members = [start]
    // Grows as it is read, until no member has a new neighbor.
    for (const id of members) {
      for (const n of adj.get(id) ?? []) {
        if (!seen.has(n) && served(n)) {
          seen.add(n)
          members.push(n)
        }
      }
    }
    if (new Set(members.flatMap(id => byId.get(id)!.agencyIds)).size < 2 || members.length < MIN_CLUSTER_MEMBERS) {
      continue
    }
    const degree = (id: number) => adj.get(id)?.size ?? 0
    const anchor = members.reduce((best, id) => (degree(id) - degree(best) || best - id) > 0 ? id : best)
    clusters.push(buildCluster(anchor, members, byId, maxDistanceMeters))
  }
  return clusters.sort((a, b) => b.agencyIds.length - a.agencyIds.length || a.anchorStopId - b.anchorStopId)
}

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
 * Each keeps its anchor. Stops of the same agencies are no partners, as a
 * cluster can hold several of one agency's.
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

  const sameAgencies = (a: number, b: number): boolean => {
    const [x, y] = [stopMeta.get(a)?.agencyIds ?? [], stopMeta.get(b)?.agencyIds ?? []]
    return x.length === y.length && x.every(id => y.includes(id))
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
          if (o === m || sameAgencies(m, o)) {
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

// ============================================================================
// SERVER-SIDE PHASE — fetch proximity edges (PostGIS) and derive clusters
// ============================================================================

// Cap on neighbors returned per stop by nearby_stops. The radius is the real
// constraint on cluster membership; this is just a high safety bound so a
// pathologically dense area can't return an unbounded neighbor list per stop.
const NEARBY_STOPS_LIMIT = 1000

// Config for the clustering phase / standalone refetch. JSON-serializable so it
// crosses the BFF boundary (mirrors BufferFetchConfig).
export interface StopClusterFetchConfig extends QueryArea {
  feedVersions: FeedVersionRef[]
  geoDatasetName: string
  // The PostGIS nearby_stops radius (meters) — the cluster max distance.
  maxDistanceMeters: number
  // GraphQL page size; pagination continues until a short page.
  stopLimit?: number
  // Which stops a cluster takes; one per agency when unset.
  membership?: ClusterMembership
  // The demographics to load around each cluster, if any.
  demographics?: ClusterDemographicsConfig
}

// The stop radius, and the census layer and tables read within it.
export interface ClusterDemographicsConfig {
  radius: number
  layer: string
  tableDatasetName: string
}

interface StopClusterFetchTask {
  after: number
  feedOnestopId: string
  feedVersionSha1: string
}

// Distinct route and agency ids serving a stop, both carried on the association
// row. Shared by the client-side prune and the server-side cluster phase.
function stopRouteAgencyIds (routeStops?: { route_id: number, agency_id: number }[]): StopClusterMeta {
  const agencyIds = new Set<number>()
  const routeIds = new Set<number>()
  for (const rs of routeStops || []) {
    routeIds.add(rs.route_id)
    agencyIds.add(rs.agency_id)
  }
  return { agencyIds: [...agencyIds], routeIds: [...routeIds] }
}

// Map a raw GraphQL stop into the minimal ClusterInputStop the algorithm needs.
function toClusterInputStop (stop: StopClusterStopResponse, feedOnestopId: string): ClusterInputStop {
  return {
    ...stopRouteAgencyIds(stop.route_stops),
    id: stop.id,
    neighborIds: (stop.nearby_stops || []).map(n => n.id),
    name: stop.stop_name || undefined,
    parentName: stop.parent?.stop_name || undefined,
    feedOnestopId,
  }
}

// Paginate the scenario's stops (with their in-radius neighbors) and return the
// complete ClusterInputStop set. Mirrors runStopsPhase's pagination.
async function fetchStopClusterInputs (
  config: StopClusterFetchConfig,
  client: GraphQLClient,
  emit: PhaseEmit,
  opts: PhaseOpts = {},
): Promise<ClusterInputStop[]> {
  const stopLimit = config.stopLimit ?? 1000
  const inputs: ClusterInputStop[] = []

  const { queue } = phaseQueue<StopClusterFetchTask>('stop-clusters', emit, task => fetchPage(task), opts)

  async function fetchPage (task: StopClusterFetchTask): Promise<void> {
    const variables = {
      after: task.after,
      limit: stopLimit,
      radius: config.maxDistanceMeters,
      nearbyLimit: NEARBY_STOPS_LIMIT,
      where: {
        location_type: 0,
        feed_version_sha1: task.feedVersionSha1,
        location: stopLocationFilter(config),
      },
    }
    const response = await client.query<{ stops: StopClusterStopResponse[] }>(stopClusterQuery, variables)
    const stops = response.data?.stops || []
    for (const stop of stops) {
      inputs.push(toClusterInputStop(stop, task.feedOnestopId))
    }
    const lastStopId = stops[stops.length - 1]?.id
    if (stops.length >= stopLimit && lastStopId !== undefined) {
      queue.enqueueOne({
        after: lastStopId,
        feedOnestopId: task.feedOnestopId,
        feedVersionSha1: task.feedVersionSha1,
      })
    }
  }

  for (const fv of config.feedVersions) {
    queue.enqueueOne({
      after: 0,
      feedOnestopId: fv.feedOnestopId,
      feedVersionSha1: fv.feedVersionSha1,
    })
  }
  await queue.run()
  return inputs
}

/**
 * The `stop-clusters` scenario phase: fetch proximity edges from PostGIS, derive
 * clusters, and emit them, then the demographics around each.
 * Pure over its inputs; callers wrap `emit` with either
 * a stream sender (main scenario / standalone endpoint) or an accumulator.
 */
export async function runStopClustersPhase (
  config: StopClusterFetchConfig,
  client: GraphQLClient,
  emit: PhaseEmit,
  opts: PhaseOpts = {},
): Promise<StopCluster[]> {
  const inputs = await fetchStopClusterInputs(config, client, emit, opts)
  const named = await addNearNames(deriveStopClusters(inputs, config.maxDistanceMeters, config.membership), inputs, client, config, opts)
  const clusters = await addPlaces(named, client, config, opts)
  console.log(`[stop-clusters] ${clusters.length} clusters of stops within ${config.maxDistanceMeters}m`)
  await emit({
    currentStage: 'stop-clusters',
    partialData: { stopClusters: clusters },
  })
  if (config.demographics) {
    await emitClusterDemographics(clusters, config.demographics, client, config, emit, opts)
  }
  await emit({ currentStage: 'stop-clusters', phaseProgress: phaseDone('stop-clusters') })
  return clusters
}

// Emits the census geographies around each cluster: one request per cluster, as
// the buffers of all its stops are read as one area. A failed request is
// reported and leaves that cluster without demographics.
async function emitClusterDemographics (
  clusters: StopCluster[],
  demographics: ClusterDemographicsConfig,
  client: GraphQLClient,
  config: StopClusterFetchConfig,
  emit: PhaseEmit,
  opts: PhaseOpts,
): Promise<void> {
  const queue = new TaskQueue<StopCluster>(PHASE_MAX_CONCURRENT_REQUESTS, async (cluster) => {
    const geographies = await fetchStopUnionGeographies({
      ...demographics,
      geoDatasetName: config.geoDatasetName,
      stopIds: cluster.memberStopIds,
    }, client)
    await emit({
      currentStage: 'stop-clusters',
      currentStageMessage: 'Loading cluster demographics...',
      partialData: { clusterBufferGeographies: [[cluster.id, geographies]] },
    })
  }, { onError: error => opts.onError?.(error) })
  queue.enqueue(clusters)
  await queue.run()
}

// Stop ids per request for clusters' places: the most the server's root `stops`
// limit allows.
const PLACE_QUERY_CHUNK = 1000

// Name the places each cluster's stops are in. As with the "near" names, a failed
// lookup is reported and leaves the names out.
async function addPlaces (
  clusters: StopCluster[],
  client: GraphQLClient,
  config: StopClusterFetchConfig,
  opts: PhaseOpts,
): Promise<StopCluster[]> {
  const stopIds = [...new Set(clusters.flatMap(c => c.memberStopIds))]
  const namesByLayer = new Map(CLUSTER_PLACE_LAYERS.map(layer => [layer, new Map<number, string[]>()]))
  const queue = new TaskQueue<{ layer: ClusterPlaceLayer, ids: number[] }>(PHASE_MAX_CONCURRENT_REQUESTS, async ({ layer, ids }) => {
    const response = await client.query<{ stops: { id: number, census_geographies: StopCensusGeography[] }[] }>(stopCensusQuery, {
      ids,
      limit: ids.length,
      dataset: config.geoDatasetName,
      layer,
    })
    for (const stop of response.data?.stops || []) {
      namesByLayer.get(layer)!.set(stop.id, (stop.census_geographies || []).map(g => censusGeographyName(g.layer_name, g.geoid, g.name)))
    }
  }, { onError: error => opts.onError?.(error) })
  queue.enqueue(CLUSTER_PLACE_LAYERS.flatMap(layer => chunkArray(stopIds, PLACE_QUERY_CHUNK).map(ids => ({ layer, ids }))))
  await queue.run()
  return clusters.map((cluster) => {
    const places: StopCluster['places'] = {}
    for (const [layer, names] of namesByLayer) {
      places[layer] = [...new Set(cluster.memberStopIds.flatMap(id => names.get(id) ?? []))].sort((a, b) => a.localeCompare(b))
    }
    return { ...cluster, places }
  })
}

// Anchors per request for the "near" lookup.
const NEAR_QUERY_CHUNK = 100

/**
 * Say what better-known place each cluster is near, where that helps
 * (chooseNearName). Names only: a failed lookup is reported as a non-fatal
 * error and leaves the clusters as they were rather than failing the phase.
 */
async function addNearNames (
  clusters: StopCluster[],
  inputs: ClusterInputStop[],
  client: GraphQLClient,
  config: StopClusterFetchConfig,
  opts: PhaseOpts,
): Promise<StopCluster[]> {
  if (clusters.length === 0) {
    return clusters
  }
  const radius = Math.min(config.maxDistanceMeters * STOP_CLUSTER_NEAR_RADIUS_FACTOR, STOP_CLUSTER_NEAR_MAX_RADIUS)
  // Only the scenario's feeds name a place: nearby_stops reads every feed's
  // active version, including feeds the user did not select.
  const scenarioFeeds = new Set(config.feedVersions.map(fv => fv.feedOnestopId))
  const nearbyByAnchor = new Map<number, (NamedStop & { id: number })[]>()
  try {
    const anchors = clusters.map(c => c.anchorStopId)
    const chunks: number[][] = []
    for (let i = 0; i < anchors.length; i += NEAR_QUERY_CHUNK) {
      chunks.push(anchors.slice(i, i + NEAR_QUERY_CHUNK))
    }
    const responses = await Promise.all(chunks.map(ids => client.query<{ stops: StopClusterNearResponse[] }>(stopClusterNearQuery, {
      ids,
      limit: ids.length,
      radius,
      nearbyLimit: NEARBY_STOPS_LIMIT,
    })))
    for (const response of responses) {
      for (const stop of response.data?.stops || []) {
        nearbyByAnchor.set(stop.id, (stop.nearby_stops || [])
          .filter(n => n.stop_name && scenarioFeeds.has(n.feed_version?.feed.onestop_id ?? ''))
          .map(n => ({ id: n.id, name: n.stop_name!, parentName: n.parent?.stop_name || undefined, feedOnestopId: n.feed_version!.feed.onestop_id })))
      }
    }
  } catch (err) {
    opts.onError?.(err)
    return clusters
  }
  const byId = new Map(inputs.map(s => [s.id, s]))
  return clusters.map((cluster) => {
    const members = namedStops(cluster.memberStopIds, byId)
    // Everything within the cluster distance of the anchor is part of the hub,
    // member or not (another bay of the same station): a cluster is near what
    // lies beyond it. chooseNearName also drops anything sharing a member's name.
    const inHub = new Set([cluster.anchorStopId, ...cluster.memberStopIds, ...(byId.get(cluster.anchorStopId)?.neighborIds || [])])
    const nearby = (nearbyByAnchor.get(cluster.anchorStopId) || []).filter(n => !inHub.has(n.id))
    const nearName = chooseNearName(chooseStopName(members), members, nearby)
    return nearName ? { ...cluster, nearName } : cluster
  })
}
