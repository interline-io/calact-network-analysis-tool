// The `stop-clusters` scenario phase: fetches the scenario's stops with their
// neighbors and groups them (cluster-groups.ts). The client then filters the
// result (cluster-filters.ts).

import { stopLocationFilter, type GraphQLClient, type QueryArea } from '~~/src/core'
import { stopClusterQuery, type StopClusterStopResponse } from '~~/src/tl'
import { deriveStopClusters, stopRouteAgencyIds, type ClusterInputStop, type StopCluster } from './cluster-groups'
import {
  phaseDone,
  phaseQueue,
  type FeedVersionRef,
  type PhaseEmit,
  type PhaseOpts,
} from './common'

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
    point: stop.geometry?.coordinates,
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
 * clusters, and emit them. Pure over its inputs; callers wrap `emit` with either
 * a stream sender (main scenario / standalone endpoint) or an accumulator.
 */
export async function runStopClustersPhase (
  config: StopClusterFetchConfig,
  client: GraphQLClient,
  emit: PhaseEmit,
  opts: PhaseOpts = {},
): Promise<StopCluster[]> {
  const inputs = await fetchStopClusterInputs(config, client, emit, opts)
  const clusters = deriveStopClusters(inputs, config.maxDistanceMeters)
  console.log(`[stop-clusters] ${clusters.length} clusters of stops within ${config.maxDistanceMeters}m`)
  await emit({
    currentStage: 'stop-clusters',
    partialData: { stopClusters: clusters },
    phaseProgress: phaseDone('stop-clusters'),
  })
  return clusters
}
