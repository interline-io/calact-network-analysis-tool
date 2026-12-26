// Isochrones from the Transitland routing API (#486): tlrouter's GET
// /isochrone, through the API proxy's /routing/isochrone, fetched as an
// access analysis's settings change. Requests wait out quick changes, drop
// superseded ones, and show loading only once one has taken a while.
// useAccessAnalysis calls this; src/tl/isochrone.ts builds and reads its
// requests.

import { onScopeDispose, reactive, ref, shallowRef, toValue, watch, type MaybeRefOrGetter, type Ref, type ShallowRef } from 'vue'
import {
  isochroneIsEmpty,
  isochroneQuery,
  parseIsochroneResponse,
  type IsochroneBand,
  type IsochroneParams,
  type IsochroneRenderOptions,
} from '~~/src/tl'

// Settings changes, a dragged origin among them, wait this long for the next
// before asking the router.
const ISOCHRONE_DEBOUNCE_MS = 350

// A response that arrives sooner never shows the loading state.
const ISOCHRONE_LOADING_DELAY_MS = 500

// One request to the router: the only thing tests replace.
export type IsochroneFetcher = (query: URLSearchParams, signal: AbortSignal) => Promise<{ status: number, body: string }>

// Fetches through the API proxy, given its URL for /routing/isochrone.
export function isochroneFetcher (url: string): IsochroneFetcher {
  return async (query, signal) => {
    const response = await fetch(`${url}?${query}`, { signal })
    return { status: response.status, body: await response.text() }
  }
}

// Shares the router's answers between analyses: one request for those asking
// the same query at once, and none for the query just answered, as when a copy
// of an analysis opens beside it. An asker that aborts stops waiting, and the
// request stops with the last of them. A failure isn't kept, whatever its
// status, so a retry asks again.
export function shareIsochrones (fetcher: IsochroneFetcher): IsochroneFetcher {
  type Answer = Awaited<ReturnType<IsochroneFetcher>>
  interface Running { answer: Promise<Answer>, controller: AbortController, askers: number }
  const running = new Map<string, Running>()
  let last: { key: string, answer: Answer } | undefined

  function run (key: string, query: URLSearchParams): Running {
    const controller = new AbortController()
    const request: Running = {
      controller,
      askers: 0,
      answer: fetcher(query, controller.signal).then((answer) => {
        const failed = parseIsochroneResponse(answer.status, answer.body, []).error !== undefined
        last = failed ? undefined : { key, answer }
        return answer
      }).finally(() => { forget(key, request) }),
    }
    running.set(key, request)
    return request
  }

  // A later request for the same query may have taken its place
  function forget (key: string, request: Running) {
    if (running.get(key) === request) {
      running.delete(key)
    }
  }

  return async (query, signal) => {
    signal.throwIfAborted()
    const key = query.toString()
    if (last?.key === key) {
      return last.answer
    }
    const request = running.get(key) ?? run(key, query)
    request.askers++
    return new Promise<Answer>((resolve, reject) => {
      const leave = () => {
        reject(signal.reason)
        if (--request.askers === 0) {
          forget(key, request)
          request.controller.abort()
        }
      }
      signal.addEventListener('abort', leave, { once: true })
      request.answer.then(resolve, reject).finally(() => signal.removeEventListener('abort', leave))
    })
  }
}

export interface UseTransitlandIsochroneApiReturn {
  // Shortest time first; empty while none are open, or none have arrived.
  bands: ShallowRef<IsochroneBand[]>
  // The settings the bands answer, while there are bands. A change drops
  // the bands, so these are the current settings whenever there are any.
  answered: ShallowRef<IsochroneParams | undefined>
  loading: Ref<boolean>
  // loading, once it has lasted long enough to show.
  showLoading: Ref<boolean>
  error: Ref<string | null>
  // The bands arrived, and none has any area.
  empty: Ref<boolean>
  // Contouring knobs from the debug menu.
  render: IsochroneRenderOptions
  // The last request was cancelled before it answered: no bands, until a
  // retry or a change asks again.
  cancelled: Ref<boolean>
  // Stop the request running, or about to run.
  cancel: () => void
  // Ask again with the same settings.
  retry: () => void
}

export function useTransitlandIsochroneApi (
  params: MaybeRefOrGetter<IsochroneParams | undefined>,
  fetcher: IsochroneFetcher,
): UseTransitlandIsochroneApiReturn {
  const bands = shallowRef<IsochroneBand[]>([])
  const answered = shallowRef<IsochroneParams | undefined>(undefined)
  const loading = ref(false)
  const showLoading = ref(false)
  const error = ref<string | null>(null)
  const empty = ref(false)
  const cancelled = ref(false)
  const render = reactive<IsochroneRenderOptions>({})

  // The newest request; a response checks it, so one superseded by a later
  // request (an earlier drag of the origin) never overwrites newer bands.
  let seq = 0
  let controller: AbortController | undefined
  let debounceTimer: ReturnType<typeof setTimeout> | undefined
  let loadingTimer: ReturnType<typeof setTimeout> | undefined

  function setLoading (v: boolean) {
    loading.value = v
    clearTimeout(loadingTimer)
    if (v) {
      loadingTimer = setTimeout(() => { showLoading.value = true }, ISOCHRONE_LOADING_DELAY_MS)
    } else {
      showLoading.value = false
    }
  }

  function reset () {
    // Only when there are bands to drop, so the map isn't redrawn for nothing.
    if (bands.value.length) {
      bands.value = []
    }
    answered.value = undefined
    error.value = null
    empty.value = false
    cancelled.value = false
  }

  // Whatever is in flight answers settings that have changed: drop it, so
  // it can't draw bands for those while the next request waits.
  function supersede () {
    seq++
    controller?.abort()
    controller = undefined
  }

  async function compute () {
    // Claimed before anything else, so whatever is in flight is superseded
    // even when this run has nothing to ask.
    supersede()
    const mySeq = seq
    const p = toValue(params)
    if (!p || p.cutoffs.length === 0) {
      setLoading(false)
      reset()
      return
    }
    cancelled.value = false
    const myController = new AbortController()
    controller = myController
    setLoading(true)
    try {
      const { status, body } = await fetcher(isochroneQuery(p, { ...render }), myController.signal)
      if (mySeq !== seq) {
        return
      }
      const result = parseIsochroneResponse(status, body, p.cutoffs)
      reset()
      if (result.error !== undefined) {
        error.value = result.error
      } else {
        bands.value = result.bands
        answered.value = p
        empty.value = isochroneIsEmpty(result.bands)
      }
    } catch (err: any) {
      if (mySeq !== seq || err?.name === 'AbortError') {
        return
      }
      reset()
      error.value = err?.message || String(err)
    } finally {
      if (mySeq === seq) {
        controller = undefined
        setLoading(false)
      }
    }
  }

  // Keyed by value, so a recomputed but equal settings object asks nothing.
  // Opening or closing acts at once; changes to an open one, such as a
  // dragged origin, wait for the next. A change drops the bands at once:
  // they answered other settings, so the map would show the old reach around
  // a new place, and the panel's travel time buttons would mis-key them.
  let wasOpen = false
  watch(
    () => JSON.stringify([toValue(params) ?? null, render]),
    () => {
      clearTimeout(debounceTimer)
      const open = !!toValue(params)
      if (open && wasOpen) {
        supersede()
        reset()
        debounceTimer = setTimeout(compute, ISOCHRONE_DEBOUNCE_MS)
      } else {
        compute()
      }
      wasOpen = open
    },
    { immediate: true },
  )

  // Bands for settings since changed would be mislabeled by the panel and
  // its download, so a cancel drops them too.
  function cancel () {
    clearTimeout(debounceTimer)
    supersede()
    setLoading(false)
    reset()
    cancelled.value = true
  }

  function retry () {
    clearTimeout(debounceTimer)
    compute()
  }

  onScopeDispose(() => {
    clearTimeout(debounceTimer)
    clearTimeout(loadingTimer)
    seq++
    controller?.abort()
  })

  return { bands, answered, loading, showLoading, error, empty, cancelled, render, cancel, retry }
}
