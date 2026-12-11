// Shared engine for the incremental "recompute one slice" composables (stop
// buffers, stop clusters, aggregation demographics): debounce, abort
// lifecycle, the NDJSON stream into the existing receiver, and loading-modal
// wiring. Each feature supplies its settings, endpoint and request body.

import { markRaw, toValue, watch, onScopeDispose, type ComputedRef, type MaybeRefOrGetter, type Ref, type ShallowRef, type WatchSource } from 'vue'
import { useOpenStream } from './useOpenStream'
import type { FetchMode } from './scenarioInputs'
import {
  ScenarioStreamReceiver,
  type ScenarioConfig,
  type ScenarioData,
  type ScenarioDataReceiver,
  type ScenarioPhaseName,
  type ScenarioProgress,
} from '~~/src/scenario'
import { gateReceiver, type RequestFailure } from '~~/src/core'
import type { StreamEndpoint } from '~~/src/stream-runs'

export interface StreamingRefetchDeps {
  // Shared with the main fetch path so refetched slices land in the same
  // accumulator. The owner assigns into this after each main scenario fetch.
  scenarioReceiver: ShallowRef<ScenarioDataReceiver | undefined>
  // The config the loaded run used. A refetch recomputes one slice of that
  // run, so every field but the refetch's own settings comes from this config.
  runConfig: ShallowRef<ScenarioConfig | undefined>
  scenarioData: Ref<ScenarioData | undefined>
  // The current config, the source of each refetch's own settings. A
  // ComputedRef satisfies Ref for reading, and a refetch only reads the config.
  scenarioConfig: Ref<ScenarioConfig>
  loadingProgress: Ref<ScenarioProgress | undefined>
  showLoadingModal: Ref<boolean>
  error: Ref<any>
  // Shared with the main run: failures reported by this refetch's requests land
  // here too, and hold the modal open so an incomplete recompute is visible.
  requestErrors: Ref<RequestFailure[]>
  // Either of the two above, which holds the modal open
  failed: ComputedRef<boolean>
  // Weighted progress-bar state shared with the loading modal; the refetch
  // installs a single-phase plan so the bar tracks just this pass.
  phasePlan: Ref<ScenarioPhaseName[] | undefined>
  phaseFractions: Ref<Partial<Record<ScenarioPhaseName, number>>>
  // Ref-counts concurrent refetches across the buffer/cluster/aggregate
  // composables (they share these refs). The shared loading modal/progress is
  // only torn down when the last refetch finishes, so a sibling that finishes
  // first can't close it mid-load.
  refetchInFlight: Ref<number>
  // Non-zero while the main scenario run is streaming. A refetch started then
  // would interleave with the run's own phases in the shared accumulator, so
  // it waits for the run to finish instead — see the deferral below.
  runInFlight: Ref<number>
  fetchMode: MaybeRefOrGetter<FetchMode>
}

// What a single refetch should do given the current settings:
//  - an object → the endpoint's request body; its run's result streams into the receiver
//  - 'clear'   → drop this feature's accumulated slice (it's now disabled); no call
//  - 'skip'    → do nothing (prerequisites for the feature aren't met)
export type RefetchPlan = object | 'clear' | 'skip'

export interface StreamingRefetchOptions {
  // The fetch settings, as config fields, that define this refetch's slice. A
  // change to one triggers a debounced refetch, and the plan sees their
  // current values.
  settings: (keyof ScenarioConfig)[]
  // Other sources whose change triggers a debounced refetch
  watchSources?: WatchSource[]
  endpoint: StreamEndpoint
  loadingMessage: string
  // Decide what this run should do (see RefetchPlan). `config` is the run's,
  // with this refetch's settings at their current values.
  plan: (data: ScenarioData, config: ScenarioConfig) => RefetchPlan
  // Drop this feature's accumulated slice (e.g. clearBufferGeographies /
  // clearStopClusters). Used by the 'clear' plan and, if clearOnError, on failure.
  clearStale: (receiver: ScenarioDataReceiver) => void
  // Clear the stale slice up-front, before the server responds. A getter when
  // only some triggers invalidate what's on screen.
  clearBeforeFetch?: MaybeRefOrGetter<boolean>
  // Clear the stale slice when a recompute fails, so a failed run doesn't strand
  // the previous (now mismatched) results.
  clearOnError?: boolean
  // Run without the loading modal, which opens only to report a failure
  quiet?: boolean
}

// Without debounce a slider drag fires one request per step.
const DEBOUNCE_MS = 500

export function useStreamingRefetch (deps: StreamingRefetchDeps, opts: StreamingRefetchOptions): void {
  const openStream = useOpenStream(deps.fetchMode)
  let abort: AbortController | undefined
  let timer: ReturnType<typeof setTimeout> | undefined

  // A change arrived mid-run and is waiting for the run to finish.
  let deferred = false

  // A new run installs its own receiver, superseding the one a refetch captured
  // when it started. Publishing that one afterwards would put the previous
  // run's results back on screen, so a superseded refetch never reaches the
  // shared data, even one whose stream ended just before the abort below.
  function publish (receiver: ScenarioDataReceiver): void {
    if (deps.scenarioReceiver.value === receiver) {
      deps.scenarioData.value = markRaw(receiver.getCurrentData())
    }
  }

  function applyClear (receiver: ScenarioDataReceiver): void {
    opts.clearStale(receiver)
    publish(receiver)
  }

  async function refetch (): Promise<void> {
    // A run started while this was waiting out its debounce. Its phases write
    // the same slices, so wait for it rather than interleave with it.
    if (deps.runInFlight.value > 0) {
      deferred = true
      return
    }
    const receiver = deps.scenarioReceiver.value
    const data = deps.scenarioData.value
    const run = deps.runConfig.value
    if (!receiver || !data || !run) {
      return
    }
    // The loaded data came from the run's inputs, so the recompute keeps
    // them, even after the query's area or dataset changes, and takes only
    // this refetch's settings from the current config.
    const plan = opts.plan(data, withSettings(run, deps.scenarioConfig.value, opts.settings))
    // Prerequisites unmet: leave any in-flight request alone and do nothing.
    if (plan === 'skip') {
      return
    }
    abort?.abort()
    const localAbort = new AbortController()
    abort = localAbort
    // Feature disabled: drop its slice, no server call.
    if (plan === 'clear') {
      applyClear(receiver)
      return
    }
    if (toValue(opts.clearBeforeFetch)) {
      applyClear(receiver)
    }

    deps.refetchInFlight.value++
    // Failures stay until the user closes the modal. A closed modal means any
    // failures have been seen, so a new refetch starts clean; an open one may
    // still be showing a failed run's or a sibling refetch's report.
    if (!deps.showLoadingModal.value) {
      deps.error.value = undefined
      deps.requestErrors.value = []
    }
    // Cleared now rather than when the endpoint's plan announcement arrives,
    // so the bar doesn't show the previous run's fractions in the meantime,
    // nor beside a quiet refetch's failure that came before the announcement.
    deps.phasePlan.value = undefined
    deps.phaseFractions.value = {}
    if (!opts.quiet) {
      deps.showLoadingModal.value = true
      deps.loadingProgress.value = {
        currentStage: 'ready',
        currentStageMessage: opts.loadingMessage,
      }
    }

    const errorBefore = deps.error.value
    try {
      const stream = await openStream(opts.endpoint, plan, localAbort.signal)
      const streamer = new ScenarioStreamReceiver()
      // Gated like a run's receiver: a superseded or disposed refetch's abort
      // error and abnormal end would otherwise land in the shared modal state.
      const { success } = await streamer.processStream(stream, gateReceiver(receiver, localAbort.signal))
      if (!success) {
        // Keep a cause the stream reported; only a silent end gets the generic
        // error. An error already there before this refetch began came from an
        // earlier failure.
        throw deps.error.value !== errorBefore
          ? deps.error.value
          : new Error(`Refetch stream from /api/${opts.endpoint} ended unexpectedly`)
      }
      publish(receiver)
    } catch (err: any) {
      // Superseded or disposed; a stale run must not touch shared state. Keyed
      // off the signal since a mid-stream abort surfaces as a drain failure.
      if (localAbort.signal.aborted) {
        return
      }
      if (opts.clearOnError) {
        applyClear(receiver)
      }
      deps.error.value = err
    } finally {
      // Every run that incremented must decrement, even a superseded one (whose
      // abort !== localAbort), or the count leaks and the modal never closes.
      deps.refetchInFlight.value = Math.max(0, deps.refetchInFlight.value - 1)
      if (abort === localAbort) {
        abort = undefined
      }
      // Only the last refetch standing tears down the shared loading state, and
      // the modal closes only when nothing failed: a failure report, fatal or
      // per-request, has to stay on screen. A run streaming now owns the modal.
      if (deps.refetchInFlight.value === 0 && deps.runInFlight.value === 0) {
        deps.loadingProgress.value = undefined
        if (!deps.failed.value) {
          deps.showLoadingModal.value = false
        }
      }
      // The modal opens on a quiet refetch's failure without having shown the
      // refetch, so name the recompute that failed.
      if (opts.quiet && deps.failed.value && !deps.showLoadingModal.value) {
        deps.loadingProgress.value = { currentStage: 'error', currentStageMessage: opts.loadingMessage }
        deps.showLoadingModal.value = true
      }
    }
  }

  function schedule (): void {
    if (timer) {
      clearTimeout(timer)
    }
    timer = setTimeout(() => {
      timer = undefined
      refetch()
    }, DEBOUNCE_MS)
  }

  // Initial query reads these settings via `scenarioConfig` directly; this
  // watch only kicks in once a scenario is loaded.
  const settingSources = opts.settings.map(key => () => deps.scenarioConfig.value[key])
  watch([...settingSources, ...(opts.watchSources ?? [])], () => {
    // Checked before the receiver/data guard below: on a session's first run
    // there is no data until the first batch arrives, and a change made in that
    // window has to be recorded or it is lost — the run has already captured
    // the old value and nothing would fire once it finishes.
    //
    // Both this refetch and the run's own phases write the same slices of the
    // shared accumulator, and neither can supersede the other's stream — a
    // clear-then-fetch here would be overwritten piecemeal by whatever the run
    // has left to emit, leaving the slice holding both values' results at once.
    if (deps.runInFlight.value > 0) {
      deferred = true
      return
    }
    if (!deps.scenarioReceiver.value || !deps.scenarioData.value) {
      return
    }
    schedule()
  }, {
    // Judged when the value changes, not at the next flush: a run started in
    // the same tick has already read the new value, so it isn't deferred.
    flush: 'sync',
  })

  // The run that was in the way has finished; apply what it deferred. The plan
  // is built at that point, so it reflects the settings as they stand now.
  watch(deps.runInFlight, (inFlight) => {
    if (inFlight === 0 && deferred) {
      deferred = false
      schedule()
    }
  })

  // A new run or a clear replaces the receiver. A run reads the whole config
  // as it starts, and a clear leaves nothing to recompute, so drop any pending
  // or deferred refetch and stop one in flight. Sync, so a failure arriving in
  // the meantime can't land in the shared error state.
  watch(deps.scenarioReceiver, () => {
    if (timer) {
      clearTimeout(timer)
      timer = undefined
    }
    deferred = false
    abort?.abort()
  }, { flush: 'sync' })

  onScopeDispose(() => {
    if (timer) { clearTimeout(timer) }
    abort?.abort()
  })
}

// The run's config, with `settings` taken from the current one
function withSettings<K extends keyof ScenarioConfig> (run: ScenarioConfig, current: ScenarioConfig, settings: K[]): ScenarioConfig {
  const config = { ...run }
  for (const key of settings) {
    config[key] = current[key]
  }
  return config
}
