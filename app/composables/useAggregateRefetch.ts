// Debounced census-values refetch: recomputes the ACS census geographies and
// values into the existing receiver, leaving the rest of the scenario
// untouched, when the Aggregate-by layer, the stop buffer radius, the clipped
// outlines wanted, or the marked stops change.
//
// The per-stop half of a layer change is useStopCensusRefetch's; the two run
// concurrently. Streaming/abort/debounce machinery lives in useStreamingRefetch.

import { computed, ref, watch, watchEffect, type Ref } from 'vue'
import { useStreamingRefetch, type StreamingRefetchDeps } from './useStreamingRefetch'
import { queryArea } from '~~/src/core'
import { phaseEnabled, type CensusValuesPhaseConfig } from '~~/src/scenario'

// scenarioReceiver is created by useScenarioRun and shared so refetched
// census values land in the same accumulator.
export interface UseAggregateRefetchDeps extends StreamingRefetchDeps {
  // Marked stops from the filtered result. The stop-buffer clip follows the
  // filter, so buffer coverage answers "within reach of the service you
  // selected" rather than of every stop in the query area.
  markedStopIds: Ref<number[]>
}

// What a set of census values was computed for
interface ClipRequest {
  layer?: string
  radius?: number
  geometry: boolean
  // The stop ids clipped against, joined; undefined for every stop the run
  // loaded
  stops?: string
}

export function useAggregateRefetch (deps: UseAggregateRefetchDeps): { reset: () => void } {
  // The scenario run fetches clipped outlines when the display already wants
  // them, so this only has to cover turning a clipped mode on afterwards.
  // Latched, so switching back to unclipped doesn't throw the outlines away
  // and make returning cost another round trip.
  const geometryLatch = ref(false)
  watchEffect(() => {
    if (deps.scenarioConfig.value.includeIntersectionGeometry) {
      geometryLatch.value = true
    }
  })

  // Compared as a string, since each refilter builds a new array
  const markedStops = computed(() => deps.markedStopIds.value.join(','))

  // What the loaded values cover, so a recompute that would ask for the same
  // again is skipped. A run computes its own over every stop it loads, and
  // the marked set changes as its results stream in, so without this every
  // run would be followed by a recompute of what it just fetched.
  let loaded: ClipRequest | undefined
  watch(deps.scenarioReceiver, () => {
    const config = deps.scenarioConfig.value
    loaded = {
      layer: config.aggregateLayer,
      radius: config.stopBufferRadius,
      geometry: !!config.includeIntersectionGeometry,
    }
  })

  useStreamingRefetch(deps, {
    // The radius defines the stop buffer clip, so changing it changes the
    // numbers just as much as changing the layer does.
    watchSources: [
      () => deps.scenarioConfig.value.aggregateLayer,
      () => deps.scenarioConfig.value.stopBufferRadius,
      geometryLatch,
      markedStops,
    ],
    // Reuse the standalone census-values phase endpoint (it takes
    // geographyIds or a plain bbox) rather than a bespoke one.
    endpoint: 'scenario/census-values',
    loadingMessage: 'Recomputing aggregation demographics...',
    // Filter changes set this off, and the modal would block the page for
    // each one
    quiet: true,
    // Drop the previous layer's geographies up-front so a slow/failed refetch
    // can't leave the choropleth painting the old layer. Only for a layer
    // change: a filter change keeps the same geographies and only moves their
    // numbers, so blanking the map on every checkbox would be worse than a
    // moment of staleness.
    clearBeforeFetch: () => {
      const loadedGeo = deps.scenarioData.value?.censusGeographies?.values().next().value
      return !!loadedGeo && loadedGeo.layer !== deps.scenarioConfig.value.aggregateLayer
    },
    clearStale: receiver => receiver.clearCensusGeographies(),
    plan: (data, config) => {
      // The phase's own enablement: census excluded at query time, or no
      // layer/dataset to aggregate against — nothing to recompute.
      if (!phaseEnabled('census-values', config)) {
        return 'skip'
      }
      const request: ClipRequest = {
        layer: config.aggregateLayer,
        radius: config.stopBufferRadius,
        geometry: geometryLatch.value,
        stops: markedStops.value,
      }
      if (loaded && sameRequest(loaded, request, data.stops.map(s => s.id).join(','))) {
        return 'skip'
      }
      loaded = request
      const body: CensusValuesPhaseConfig = {
        ...queryArea(config),
        geoDatasetName: config.geoDatasetName,
        // The predicate above guarantees these are set.
        tableDatasetName: config.tableDatasetName!,
        aggregateLayer: config.aggregateLayer!,
        stopBufferRadius: config.stopBufferRadius,
        // An empty marked set means the filter excluded everything, so the
        // clip pass correctly skips and the values stay query-area.
        stopIds: deps.markedStopIds.value,
        includeIntersectionGeometry: geometryLatch.value,
        includeOutsideClip: config.includeOutsideClip,
      }
      return body
    },
  })

  return {
    // Forgets the loaded run: the latch goes back to its value on a fresh page.
    reset: () => {
      geometryLatch.value = !!deps.scenarioConfig.value.includeIntersectionGeometry
    },
  }
}

// allStops spells out a request's stops when it has none: every stop the run
// loaded
function sameRequest (a: ClipRequest, b: ClipRequest, allStops: string): boolean {
  return a.layer === b.layer
    && a.radius === b.radius
    && a.geometry === b.geometry
    && (a.stops ?? allStops) === (b.stops ?? allStops)
}
