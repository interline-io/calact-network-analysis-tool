// Shared client-side consumption of a scenario NDJSON stream, used by browse
// and both WSDOT reports: the state refs the loading modal reads, foldProgress
// for receiver callbacks (refetches into the shared receiver fold into the
// same state), run() for one run's lifecycle, and runQuery() for the
// modal/toast framing around it.

import { computed, nextTick, onScopeDispose, ref, toValue, type ComputedRef, type MaybeRefOrGetter, type Ref } from 'vue'
import { useToastNotification } from './useToastNotification'
import { useOpenStream } from './useOpenStream'
import { useUsageLimit } from './useUsageLimit'
import type { FetchMode } from './scenarioInputs'
import { afterPaint } from '~/utils/paint'
import {
  ScenarioStreamReceiver,
  trackPhaseProgress,
  type ScenarioDataReceiver,
  type ScenarioPhaseName,
  type ScenarioProgress,
} from '~~/src/scenario'
import { gateReceiver, type RequestFailure } from '~~/src/core'
import type { StreamEndpoint } from '~~/src/stream-runs'

// Stream state and lifecycle for one scenario run at a time.
export interface UseScenarioStreamReturn {
  loadingProgress: Ref<ScenarioProgress | undefined>
  error: Ref<Error | undefined>
  // Requests that failed after all retries; non-fatal, but the results are
  // incomplete and the user has to see that.
  requestErrors: Ref<RequestFailure[]>
  // Whether a run is streaming or processing. A failed request doesn't end a
  // run, so this isn't the inverse of `failed`.
  running: Ref<boolean>
  // A fatal error or a failed request, either of which holds the modal open
  failed: ComputedRef<boolean>
  // Weighted progress-bar state, accumulated in foldProgress so no events are
  // missed (template watchers only sample the latest event).
  phasePlan: Ref<ScenarioPhaseName[] | undefined>
  phaseFractions: Ref<Partial<Record<ScenarioPhaseName, number>>>
  stopDepartureCount: Ref<number>
  // The loading modal's visibility, shared with the refetch composables.
  showLoadingModal: Ref<boolean>
  // Fold one progress event into the state above; call from every receiver's
  // onProgress, whichever run or refetch the event came from.
  foldProgress: (progress: ScenarioProgress) => void
  // Reset the state and stream one endpoint's run into the receiver, resolving
  // to whether the run loaded. A new run supersedes any still-draining
  // predecessor: it aborts and its remaining events are dropped, never merged.
  //
  // The receiver's onComplete is the run's processing step. It runs once the
  // stream has ended with 'complete' and the modal shows the finalizing stage.
  // A run that fails, refuses or is superseded loads nothing.
  run: (receiver: ScenarioDataReceiver, endpoint: StreamEndpoint, body: unknown) => Promise<boolean>
  // The modal/toast lifecycle around `fetch`, which returns false when it
  // declined to run (failed validation) — the modal then closes with no toast.
  runQuery: (fetch: () => Promise<boolean>, successToast: string) => Promise<void>
  // Abandons the current run: aborts its stream, drops its modal and toast,
  // and clears the state the modal shows.
  cancel: () => void
}

export function useScenarioStream (fetchMode: MaybeRefOrGetter<FetchMode>): UseScenarioStreamReturn {
  const openStream = useOpenStream(fetchMode)
  const { reportUsageLimit } = useUsageLimit()
  const loadingProgress = ref<ScenarioProgress>()
  const error = ref<Error>()
  const requestErrors = ref<RequestFailure[]>([])
  const running = ref(false)
  const failed = computed(() => !!error.value || requestErrors.value.length > 0)
  const phasePlan = ref<ScenarioPhaseName[] | undefined>()
  const phaseFractions = ref<Partial<Record<ScenarioPhaseName, number>>>({})
  const stopDepartureCount = ref<number>(0)
  const showLoadingModal = ref(false)

  const foldProgress = (progress: ScenarioProgress): void => {
    loadingProgress.value = progress

    const tracked = trackPhaseProgress(
      { plan: phasePlan.value, fractions: phaseFractions.value },
      progress,
    )
    phasePlan.value = tracked.plan
    phaseFractions.value = tracked.fractions

    stopDepartureCount.value += progress.partialData?.stopDepartures?.length || 0

    if (progress.requestErrors && progress.requestErrors.length > 0) {
      requestErrors.value = [...requestErrors.value, ...progress.requestErrors]
      const refused = progress.requestErrors.find(failure => failure.usageLimit)
      if (refused?.usageLimit) {
        reportUsageLimit(refused.usageLimit)
      }
    }

    if (progress.warnings && progress.warnings.length > 0) {
      for (const msg of progress.warnings) {
        useToastNotification().showToast(msg)
      }
    }
  }

  // Run identity is the run's own AbortController: a new run aborts its
  // predecessor, and everything the old run might still do is gated on its
  // signal.
  let abort: AbortController | undefined
  let disposed = false

  // Clears a run's progress, errors and counts
  const resetState = (): void => {
    loadingProgress.value = undefined
    error.value = undefined
    requestErrors.value = []
    stopDepartureCount.value = 0
    phasePlan.value = undefined
    phaseFractions.value = {}
  }

  const run = async (receiver: ScenarioDataReceiver, endpoint: StreamEndpoint, body: unknown): Promise<boolean> => {
    // A caller's checks can outlast its component
    if (disposed) {
      return false
    }
    abort?.abort()
    const controller = new AbortController()
    abort = controller
    running.value = true
    try {
      return await consume(controller, receiver, endpoint, body)
    } finally {
      // A newer run is the one running now
      if (abort === controller) {
        running.value = false
      }
    }
  }

  const consume = async (controller: AbortController, receiver: ScenarioDataReceiver, endpoint: StreamEndpoint, body: unknown): Promise<boolean> => {
    // Clear state left by a prior run so a fresh run starts clean — a stale
    // error would keep the success path (gated on !error) suppressed.
    resetState()

    // The query is timed from opening the stream to folding its last event,
    // and the processing that follows is timed on its own.
    const mode = toValue(fetchMode)
    const queryStart = performance.now()

    let stream: ReadableStream<Uint8Array>
    try {
      stream = await openStream(endpoint, body, controller.signal)
    } catch (err) {
      // Superseded runs abort their own fetch; that is not a failure.
      if (controller.signal.aborted) {
        return false
      }
      throw err
    }

    // The receiver is gated on run identity, so a superseded run's buffered
    // tail cannot write into its successor's state. Its onComplete waits for
    // the processing step below.
    const gated = { ...gateReceiver(receiver, controller.signal), onComplete: () => {} }
    const { success } = await new ScenarioStreamReceiver().processStream(stream, gated)
    if (controller.signal.aborted) {
      return false
    }
    // A server-reported failure is already in `error`; only a stream that
    // stopped without saying anything gets the generic cause.
    if (!success && !error.value) {
      error.value = new Error('Stream ended unexpectedly. The server may have run out of memory. Try a smaller region.')
    }
    const queryEnd = performance.now()
    const query = ((queryEnd - queryStart) / 1000).toFixed(2)
    // A run that didn't finish loads nothing: what arrived before it stopped
    // is part of a run, and would read as the whole of one.
    if (!success) {
      console.log(`[${endpoint}] ${mode} run failed: query ${query}s`)
      return false
    }

    // Processing a large run's data holds the page for seconds, so the modal
    // shows the finalizing stage before it starts.
    loadingProgress.value = { currentStage: 'complete', currentStageMessage: 'Finalizing results...' }
    await afterPaint()
    if (controller.signal.aborted) {
      return false
    }
    const processingStart = performance.now()
    receiver.onComplete()
    // Waits for the watchers and renders that the new data triggers
    await nextTick()
    const processingEnd = performance.now()

    const processing = ((processingEnd - processingStart) / 1000).toFixed(2)
    console.log(`[${endpoint}] ${mode} run ${failed.value ? 'failed' : 'finished'}: query ${query}s, processing ${processing}s`)
    return true
  }

  // Gates the modal/toast framing on being the most recent runQuery
  // invocation — a counter rather than the run's abort signal, because a
  // fetch that declines validation never starts a run at all.
  let queryToken = 0

  const runQuery = async (fetch: () => Promise<boolean>, successToast: string): Promise<void> => {
    const token = ++queryToken
    showLoadingModal.value = true
    let ran: boolean
    try {
      ran = await fetch()
    } catch (err: any) {
      if (token === queryToken) {
        error.value = err
      }
      ran = true
    }
    // A newer invocation owns the modal and toasts now; this one is done.
    if (token !== queryToken) {
      return
    }
    // Declined validation: nothing ran, so there is nothing to report.
    if (!ran) {
      showLoadingModal.value = false
      loadingProgress.value = undefined
      return
    }
    // Request failures hold the modal open too — the run finished, but the
    // results are incomplete and the user has to see that.
    if (!failed.value) {
      useToastNotification().showToast(successToast)
      showLoadingModal.value = false
    }
    loadingProgress.value = undefined
  }

  const cancel = (): void => {
    abort?.abort()
    abort = undefined
    // A runQuery still awaiting its run is no longer the latest, so it leaves
    // the modal and toasts alone.
    queryToken++
    running.value = false
    showLoadingModal.value = false
    resetState()
  }

  // A run doesn't outlive its component
  onScopeDispose(() => {
    disposed = true
    cancel()
  })

  return {
    loadingProgress,
    error,
    requestErrors,
    running,
    failed,
    phasePlan,
    phaseFractions,
    stopDepartureCount,
    showLoadingModal,
    foldProgress,
    run,
    runQuery,
    cancel,
  }
}
