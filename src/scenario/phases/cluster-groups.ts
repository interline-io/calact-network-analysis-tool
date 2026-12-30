// Groups nearby stops into clusters where agencies meet. Pure graph work over
// proximity edges, with no geometry of its own: the edges (from PostGIS
// Stop.nearby_stops) already say which stops are within the max distance. Runs
// server-side, in the stop-clusters phase.

import { haversineMeters, STOP_CLUSTER_MIN_AGENCIES } from '~~/src/core'
import { rankClusterNames, type ClusterNameCandidate, type NamedStop } from './cluster-names'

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
  /** [lon, lat] */
  point?: number[]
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
   * member when the cluster is built. It moves only when removing routes takes
   * its stop out of the results (restrictClustersToStops).
   */
  anchorStopId: number
  /** Which stops it takes; see ClusterMembership. */
  membership: ClusterMembership
  /** Member stop ids (>= 2). */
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
  /**
   * The names its stops used when the query ran, its own first; see
   * cluster-names.ts. Filters that drop stops leave them as they were.
   */
  names: ClusterNameCandidate[]
}

/** A cluster needs at least this many member stops (a hub is multi-stop). */
export const MIN_CLUSTER_MEMBERS = 2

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
  membership: ClusterMembership,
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
  const names = rankClusterNames(namedStops(memberStopIds, anchor, byId))
  return {
    id: `cluster:${anchor}`,
    anchorStopId: anchor,
    membership,
    memberStopIds: [...memberStopIds].sort((a, b) => a - b),
    agencyIds: [...agencyIds].sort((a, b) => a - b),
    routeIds: [...routeIds].sort((a, b) => a - b),
    maxDistanceMeters,
    name: names[0]?.name ?? `Stop cluster ${anchor}`,
    names,
  }
}

// The named stops among `ids`, as cluster-names.ts takes them.
function namedStops (ids: number[], anchor: number, byId: Map<number, ClusterInputStop>): NamedStop[] {
  const center = byId.get(anchor)?.point
  return ids.flatMap((id) => {
    const stop = byId.get(id)
    const name = stop?.parentName || stop?.name
    if (!stop || !name) {
      return []
    }
    const meters = center && stop.point ? haversineMeters(center, stop.point) : 0
    return [{ id, name, feedOnestopId: stop.feedOnestopId ?? '', routeIds: stop.routeIds, meters }]
  })
}

/**
 * Group nearby stops into cross-agency transfer-hub clusters.
 *
 * Chained clusters are worked out apart (chainedClusters). Otherwise, each
 * candidate cluster is an "anchor ball": a stop plus its in-distance neighbors
 * (so a circle of radius = maxDistanceMeters centered on the anchor contains
 * every member). Within a ball, one representative stop is chosen per agency to
 * rank it, and the membership says whether its other stops join. Clusters are assigned greedily — repeatedly take the largest valid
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

  // Agencies a member set brings together.
  const agencyCount = (members: number[]): number => new Set(members.flatMap(id => byId.get(id)?.agencyIds || [])).size

  // The best cluster around an anchor among the stops left, if there is one.
  const candidateAt = (anchor: number): ClusterCandidate | undefined => {
    const ball = [anchor, ...[...(adj.get(anchor) ?? [])].filter(id => pool.has(id))]
    // The map draws the cluster's circle around its anchor, so the anchor
    // must be one of the stops it holds. Where the anchor loses to a busier
    // stop of its own agency, the members are chosen again starting from it.
    let members = selectClusterMembers(ball, byId)
    const seeded = !members.includes(anchor)
    if (seeded) {
      members = selectClusterMembers(ball, byId, anchor)
    }
    return members.length < MIN_CLUSTER_MEMBERS || !members.includes(anchor)
      ? undefined
      : { anchor, members, agencies: agencyCount(members), seeded }
  }
  const candidates = new Map<number, ClusterCandidate>()
  const consider = (anchor: number): void => {
    const candidate = candidateAt(anchor)
    if (candidate) {
      candidates.set(anchor, candidate)
    } else {
      candidates.delete(anchor)
    }
  }
  pool.forEach(consider)

  // Greedy maximal assignment. An anchor's candidate changes only when a stop
  // near it is taken, so each round works out only those again: statewide, this
  // is the difference between seconds and milliseconds.
  while (candidates.size > 0) {
    const best = [...candidates.values()].reduce((a, b) => compareCandidates(b, a) < 0 ? b : a)
    // Every stop left near the anchor, or only those chosen to bring the
    // agencies together. A stop no route serves adds nothing.
    const members = membership === 'distance'
      ? [best.anchor, ...(adj.get(best.anchor) ?? [])].filter(id => pool.has(id) && byId.get(id)!.routeIds.length > 0)
      : best.members
    clusters.push(buildCluster(best.anchor, members, byId, maxDistanceMeters, membership))
    for (const id of members) {
      pool.delete(id)
      candidates.delete(id)
    }
    new Set(members.flatMap(id => [...(adj.get(id) ?? [])].filter(n => pool.has(n)))).forEach(consider)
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
    if (new Set(members.flatMap(id => byId.get(id)!.agencyIds)).size < STOP_CLUSTER_MIN_AGENCIES || members.length < MIN_CLUSTER_MEMBERS) {
      continue
    }
    const degree = (id: number) => adj.get(id)?.size ?? 0
    const anchor = members.reduce((best, id) => (degree(id) - degree(best) || best - id) > 0 ? id : best)
    clusters.push(buildCluster(anchor, members, byId, maxDistanceMeters, 'chained'))
  }
  return clusters.sort((a, b) => b.agencyIds.length - a.agencyIds.length || a.anchorStopId - b.anchorStopId)
}

/** The agencies and routes at a stop, or at several. */
export interface StopClusterMeta {
  agencyIds: number[]
  routeIds: number[]
}

// Distinct route and agency ids serving a stop, both carried on the association
// row. Shared by the client-side filter and the server-side cluster phase.
export function stopRouteAgencyIds (routeStops?: { route_id: number, agency_id: number }[]): StopClusterMeta {
  const agencyIds = new Set<number>()
  const routeIds = new Set<number>()
  for (const rs of routeStops || []) {
    routeIds.add(rs.route_id)
    agencyIds.add(rs.agency_id)
  }
  return { agencyIds: [...agencyIds], routeIds: [...routeIds] }
}
