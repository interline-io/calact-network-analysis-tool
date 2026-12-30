// The `stop-clusters` scenario phase: fetches the scenario's stops with their
// neighbors, groups them (cluster-groups.ts), and adds names, places and
// demographics. The client then filters the result (cluster-filters.ts).

import {
  chunkArray,
  stopLocationFilter,
  TaskQueue,
  STOP_CLUSTER_NEAR_MAX_RADIUS,
  STOP_CLUSTER_NEAR_RADIUS_FACTOR,
  type GraphQLClient,
  type QueryArea,
} from '~~/src/core'
import {
  stopClusterNearQuery,
  stopClusterQuery,
  type StopClusterNearResponse,
  type StopClusterStopResponse,
} from '~~/src/tl'
import { fetchStopUnionGeographies } from './buffer-passes'
import {
  CLUSTER_PLACE_LAYERS,
  deriveStopClusters,
  namedStops,
  stopRouteAgencyIds,
  type ClusterInputStop,
  type ClusterMembership,
  type ClusterPlaceLayer,
  type StopCluster,
} from './cluster-groups'
import { chooseNearName, chooseStopName, type NamedStop } from './cluster-names'
import {
  PHASE_MAX_CONCURRENT_REQUESTS,
  phaseDone,
  phaseQueue,
  type FeedVersionRef,
  type PhaseEmit,
  type PhaseOpts,
} from './common'
import { fetchStopCensusGeographies, STOP_ID_BATCH_SIZE } from './stop-census'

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
  // Clusters already derived, to load only their demographics.
  clusters?: Pick<StopCluster, 'id' | 'memberStopIds'>[]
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
 * clusters, and emit them, then the demographics around each. Pure over its
 * inputs; callers wrap `emit` with either a stream sender (main scenario /
 * standalone endpoint) or an accumulator.
 */
export async function runStopClustersPhase (
  config: StopClusterFetchConfig,
  client: GraphQLClient,
  emit: PhaseEmit,
  opts: PhaseOpts = {},
): Promise<void> {
  const clusters = config.clusters ?? await deriveAndEmitClusters(config, client, emit, opts)
  if (config.demographics) {
    await emitClusterDemographics(clusters, config.demographics, client, config, emit, opts)
  }
  await emit({ currentStage: 'stop-clusters', phaseProgress: phaseDone('stop-clusters') })
}

async function deriveAndEmitClusters (
  config: StopClusterFetchConfig,
  client: GraphQLClient,
  emit: PhaseEmit,
  opts: PhaseOpts,
): Promise<StopCluster[]> {
  const inputs = await fetchStopClusterInputs(config, client, emit, opts)
  const derived = deriveStopClusters(inputs, config.maxDistanceMeters, config.membership)
  const [named, placed] = await Promise.all([
    addNearNames(derived, inputs, client, config, opts),
    addPlaces(derived, client, config, opts),
  ])
  // Both keep the clusters' order.
  const clusters = named.map((cluster, i) => ({ ...cluster, places: placed[i]!.places }))
  console.log(`[stop-clusters] ${clusters.length} clusters of stops within ${config.maxDistanceMeters}m`)
  await emit({
    currentStage: 'stop-clusters',
    partialData: { stopClusters: clusters },
  })
  return clusters
}

// Emits the census geographies around each cluster: one request per cluster, as
// the buffers of all its stops are read as one area. A failed request is
// reported and leaves that cluster without demographics.
async function emitClusterDemographics (
  clusters: Pick<StopCluster, 'id' | 'memberStopIds'>[],
  demographics: ClusterDemographicsConfig,
  client: GraphQLClient,
  config: StopClusterFetchConfig,
  emit: PhaseEmit,
  opts: PhaseOpts,
): Promise<void> {
  const queue = new TaskQueue<typeof clusters[number]>(PHASE_MAX_CONCURRENT_REQUESTS, async (cluster) => {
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
    for (const [id, geographies] of await fetchStopCensusGeographies({ stopIds: ids, geoDatasetName: config.geoDatasetName, censusLayer: layer }, client)) {
      namesByLayer.get(layer)!.set(id, geographies.map(g => g.name))
    }
  }, { onError: error => opts.onError?.(error) })
  queue.enqueue(CLUSTER_PLACE_LAYERS.flatMap(layer => chunkArray(stopIds, STOP_ID_BATCH_SIZE).map(ids => ({ layer, ids }))))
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
