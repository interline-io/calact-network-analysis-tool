// Debounced stop-cluster refetch on a change of cluster distance or membership,
// or of the stop radius and layer that clusters' demographics are read at:
// recomputes only the proximity clusters into the existing receiver, leaving the
// rest of the scenario untouched. The transfer-time prune is client-side and needs no
// refetch. Streaming/abort/debounce machinery lives in useStreamingRefetch.

import { useStreamingRefetch, type StreamingRefetchDeps } from './useStreamingRefetch'
import { queryArea } from '~~/src/core'
import { clusterDemographics, phaseEnabled, type FeedVersionRef, type StopClusterFetchConfig } from '~~/src/scenario'

// scenarioReceiver is created by useScenarioRun and shared so refetched
// clusters land in the same accumulator.
export type UseClusterRefetchDeps = StreamingRefetchDeps

export function useClusterRefetch (deps: UseClusterRefetchDeps): void {
  useStreamingRefetch(deps, {
    settings: ['stopClusterDistance', 'stopClusterMembership', 'stopBufferRadius', 'stopBufferLayer'],
    endpoint: 'stop-clusters',
    loadingMessage: 'Recomputing stop clusters...',
    // A failed recompute would otherwise strand hubs computed at the old distance.
    clearOnError: true,
    clearStale: receiver => receiver.clearStopClusters(),
    plan: (data, config) => {
      const distance = config.stopClusterDistance ?? 0
      // Disabling clustering (distance 0) just clears the slice — no server call.
      if (!(distance > 0)) {
        return 'clear'
      }
      // The phase's own enablement: without fixed-route data no stops are
      // shown, so clusters would decorate a map with nothing under them.
      if (!phaseEnabled('stop-clusters', config)) {
        return 'skip'
      }
      const feedVersions: FeedVersionRef[] = data.feedVersions.map(fv => ({
        feedOnestopId: fv.feed.onestop_id,
        feedVersionSha1: fv.sha1,
      }))
      const body: StopClusterFetchConfig = {
        feedVersions,
        ...queryArea(config),
        geoDatasetName: config.geoDatasetName,
        maxDistanceMeters: distance,
        stopLimit: config.stopLimit,
        membership: config.stopClusterMembership,
        demographics: clusterDemographics(config),
      }
      return body
    },
  })
}
