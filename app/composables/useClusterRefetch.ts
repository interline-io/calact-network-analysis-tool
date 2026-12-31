// Debounced stop-cluster refetch: recomputes the proximity clusters into the
// existing receiver on a change of cluster distance or membership, or only the
// demographics around them on a change of the stop radius or layer, leaving the
// rest of the scenario untouched. One refetch does both, so a change of each at
// once can't mix one's results with the other's. The cluster filters are client-side and need no
// refetch. Streaming/abort/debounce machinery lives in useStreamingRefetch.

import { useStreamingRefetch, type StreamingRefetchDeps } from './useStreamingRefetch'
import { queryArea } from '~~/src/core'
import { clusterDemographics, phaseEnabled, type FeedVersionRef, type StopClusterFetchConfig } from '~~/src/scenario'

// scenarioReceiver is created by useScenarioRun and shared so refetched
// clusters land in the same accumulator.
export type UseClusterRefetchDeps = StreamingRefetchDeps

export function useClusterRefetch (deps: UseClusterRefetchDeps): void {
  // Whether the refetch planned last keeps the clusters loaded.
  let demographicsOnly = false
  useStreamingRefetch(deps, {
    settings: ['stopClusterDistance', 'stopClusterMembership', 'stopBufferRadius', 'stopBufferLayer'],
    endpoint: 'stop-clusters',
    loadingMessage: 'Recomputing stop clusters...',
    // A failed recompute would otherwise strand what the old settings gave.
    clearOnError: true,
    clearBeforeFetch: () => demographicsOnly,
    clearStale: receiver => demographicsOnly ? receiver.clearClusterDemographics() : receiver.clearStopClusters(),
    plan: (data, config) => {
      demographicsOnly = false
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
      const demographics = clusterDemographics(config)
      const membership = config.stopClusterMembership ?? 'agency'
      const loaded = data.stopClusters?.[0]
      demographicsOnly = loaded?.maxDistanceMeters === distance && loaded.membership === membership
      if (demographicsOnly && !demographics) {
        return 'clear'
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
        membership,
        clusters: demographicsOnly ? data.stopClusters?.map(({ id, memberStopIds }) => ({ id, memberStopIds })) : undefined,
        demographics,
      }
      return body
    },
  })
}
