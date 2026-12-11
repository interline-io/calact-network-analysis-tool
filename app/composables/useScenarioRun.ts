// The main scenario run: streams the 'scenario' run into a ScenarioDataReceiver
// and derives the filtered result whenever the data or filters change.
//
// Stream consumption and progress state live in useScenarioStream. This owns
// the receiver, which the buffer, cluster and aggregate refetches share.

import { shallowRef, ref, watch, markRaw, type MaybeRefOrGetter, type Ref, type ShallowRef } from 'vue'
import { useScenarioStream, type UseScenarioStreamReturn } from './useScenarioStream'
import type { FetchMode, ScenarioInputValues } from './scenarioInputs'
import { hasSearchArea } from '~~/src/core'
import {
  ScenarioDataReceiver,
  applyScenarioResultFilter,
  type ScenarioConfig,
  type ScenarioData,
  type ScenarioFilter,
  type ScenarioFilterResult,
  type ScenarioProgress,
} from '~~/src/scenario'

interface UseScenarioRunDeps {
  // Written here: the data once a run or refetch has loaded, and the result as
  // the data or filters change.
  scenarioData: Ref<ScenarioData | undefined>
  scenarioFilterResult: Ref<ScenarioFilterResult | undefined>
  // Read-only inputs to the request body and the result filter.
  scenarioConfig: Ref<ScenarioConfig>
  scenarioFilter: Ref<ScenarioFilter>
  fetchMode: MaybeRefOrGetter<FetchMode>
  // Writes the inputs a run uses to their query, defaults included, and
  // returns the query's input values.
  pinScenarioInputs: () => ScenarioInputValues
}

// The stream state passes through under its own names; renames happen at the
// consumer's destructure, as the WSDOT components already do.
export interface UseScenarioRunReturn extends Pick<UseScenarioStreamReturn,
  'loadingProgress' | 'showLoadingModal' | 'error' | 'requestErrors' | 'failed'
  | 'phasePlan' | 'phaseFractions' | 'stopDepartureCount'> {
  // Live accumulator, shared with the refetch composables so incremental
  // recomputes land in the same data. Reassigned on each fetch.
  scenarioReceiver: ShallowRef<ScenarioDataReceiver | undefined>
  // The config the receiver's run used
  runConfig: ShallowRef<ScenarioConfig | undefined>
  // The input values that produced the loaded data: the query's when its run
  // started. Set only once a run loads with no failures.
  runInputs: ShallowRef<ScenarioInputValues | undefined>
  // The run's data as it streams in, for the loading modal's counts. The page
  // reads scenarioData, which the run sets once it has loaded.
  loadingData: ShallowRef<ScenarioData | undefined>
  // Ref-counts concurrent refetches so the modal closes only when the last settles.
  refetchInFlight: Ref<number>
  // Non-zero while a run is streaming. The refetch composables hold off while
  // it is, so their writes cannot interleave with the run's own phases.
  runInFlight: Ref<number>
  // Streams a scenario inside the shared modal/toast lifecycle.
  runQuery: (successToast: string) => Promise<void>
  // Stops the run and drops the receiver, which stops the refetches too.
  cancel: () => void
}

export function useScenarioRun (deps: UseScenarioRunDeps): UseScenarioRunReturn {
  const stream = useScenarioStream(deps.fetchMode)
  const refetchInFlight = ref(0)
  const runInFlight = ref(0)
  const scenarioReceiver = shallowRef<ScenarioDataReceiver>()
  const runConfig = shallowRef<ScenarioConfig>()
  const runInputs = shallowRef<ScenarioInputValues>()
  const loadingData = shallowRef<ScenarioData>()

  const fetchScenario = async (): Promise<boolean> => {
    const config = deps.scenarioConfig.value
    if (!hasSearchArea(config)) {
      return false
    }
    // Every run records its inputs in the URL, so a link to its results reruns it.
    const pinned = deps.pinScenarioInputs()
    // The previous run's data stays until this one loads, and didn't come
    // from these inputs.
    runInputs.value = undefined
    // The modal's counts start from zero, not from the previous run's.
    loadingData.value = undefined

    // Create receiver to accumulate scenario data
    const receiver = new ScenarioDataReceiver({
      onProgress: (progress: ScenarioProgress) => {
        stream.foldProgress(progress)

        // Stop, route, flex and fare batches refresh the loading modal's
        // counts. The page's data waits until the run has loaded, so the
        // result filter runs once rather than once per batch.
        const hasRoutes = (progress.partialData?.routes?.length || 0) > 0
        const hasStops = (progress.partialData?.stops?.length || 0) > 0
        const hasFlexAreas = (progress.partialData?.flexAreas?.length || 0) > 0
        const hasRouteFares = (progress.partialData?.routeFares?.length || 0) > 0
        if (!hasRoutes && !hasStops && !hasFlexAreas && !hasRouteFares) {
          return
        }
        loadingData.value = markRaw(receiver.getCurrentData())
      },
      // The run's processing step, and the end of each refetch's stream:
      // publishes the data for the result filter below.
      onComplete: () => {
        stream.loadingProgress.value = undefined
        const data = markRaw(receiver.getCurrentData())
        loadingData.value = data
        deps.scenarioData.value = data
      },
      onError: (err: any) => {
        stream.error.value = err
      }
    })
    // Set before the receiver, so a watch on the receiver finds this run's config
    runConfig.value = config
    scenarioReceiver.value = receiver

    runInFlight.value++
    let loaded: boolean
    try {
      loaded = await stream.run(receiver, 'scenario', config)
    } finally {
      runInFlight.value = Math.max(0, runInFlight.value - 1)
    }
    // Save freezes the feed versions a run used, so only a run that loaded
    // with no failed requests records its inputs.
    if (loaded && !stream.failed.value) {
      runInputs.value = pinned
    }
    return true
  }

  // Apply filters and emit results when data or filters change
  watch(() => [
    deps.scenarioData.value,
    deps.scenarioFilter.value,
  ], () => {
    if (!deps.scenarioData.value) {
      return
    }
    deps.scenarioFilterResult.value = markRaw(
      applyScenarioResultFilter(deps.scenarioData.value, deps.scenarioConfig.value, deps.scenarioFilter.value),
    )
  })

  return {
    scenarioReceiver,
    runConfig,
    runInputs,
    loadingData,
    loadingProgress: stream.loadingProgress,
    showLoadingModal: stream.showLoadingModal,
    error: stream.error,
    requestErrors: stream.requestErrors,
    failed: stream.failed,
    phasePlan: stream.phasePlan,
    phaseFractions: stream.phaseFractions,
    refetchInFlight,
    runInFlight,
    stopDepartureCount: stream.stopDepartureCount,
    runQuery: successToast => stream.runQuery(fetchScenario, successToast),
    cancel: () => {
      stream.cancel()
      runConfig.value = undefined
      runInputs.value = undefined
      scenarioReceiver.value = undefined
      loadingData.value = undefined
    },
  }
}
