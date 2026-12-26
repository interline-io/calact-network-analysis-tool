// An access analysis (#486): the area a rider can reach from a place, or the
// area that can reach it, within a set of travel times. It runs only against
// a loaded browse query, on that query's start date, or another of its days
// while two are compared. Its other settings live in a query, the URL for the
// page's own, so a link reopens it once its browse query runs: isoPlace is set
// while one is open, and every other key is written only when it differs from
// its default, which follows the filter's start time and route types. Its
// bands come from the Transitland routing API (useTransitlandIsochroneApi).
// useAccessComparison calls this for the page's analysis and the second one.

import { computed, ref, watch, type Ref } from 'vue'
import { fmtTime, type Feature, type Point, type RouteType } from '~~/src/core'
import {
  ISOCHRONE_DEFAULT_CUTOFFS,
  ISOCHRONE_DEFAULT_MAX_WALK,
  ISOCHRONE_DEFAULT_TIME,
  formatIsochronePlace,
  formatIsochroneUrlCutoffs,
  formatIsochroneUrlMode,
  isClockTime,
  isochroneDownload,
  isochroneMapFeatures,
  isochroneModeFromRouteTypes,
  isochroneModeParam,
  parseIsochronePlace,
  parseIsochroneUrlCutoffs,
  parseIsochroneUrlMode,
  type IsochroneDownload,
  type IsochroneParams,
} from '~~/src/tl'
import type { QuerySource } from './pendingQuery'
import { isochroneFetcher, useTransitlandIsochroneApi, type IsochroneFetcher } from './useTransitlandIsochroneApi'

// The URL keys that keep an analysis
const ACCESS_KEYS = ['isoPlace', 'isoArriveBy', 'isoTime', 'isoCutoffs', 'isoMode', 'isoMaxWalk'] as const

// What a map draws of the analysis, and whether it offers one. A map given
// none, as the comparison's and the analysis views' are, offers none.
export interface AccessMapState {
  // It offers one, from its right-click menu and a stop's popup: once a
  // query has loaded
  offered: boolean
  // The bands, longest first
  bands: Feature[]
  // The place, while an analysis is open: a destination for arrive-by
  place?: Point
  arriveBy: boolean
  // Increments to fit the map to the bands, or to zoomTo
  zoomKey: number
  zoomTo?: Feature[]
  // The bands and place to download, once there are bands
  download?: IsochroneDownload
}

// What a map asks of the analysis: one at a place, a stop's (named) or a
// point's, or the open one's place moved
export type AccessRequest
  = | { kind: 'open', place: Point, arriveBy: boolean, stopName?: string }
    | { kind: 'move', place: Point }

export interface UseAccessAnalysisDeps {
  // The query the settings are kept in
  source: QuerySource
  // The loaded browse query's start date (yyyy-MM-dd); undefined while none
  // is loaded, when there's nothing to run an analysis against
  date: Ref<string | undefined>
  // Days to choose another date from, as while comparing two analyses; the
  // date is fixed without them. A chosen day isn't kept in the URL.
  dates?: Ref<string[] | undefined>
  // Its filter's start time and route types, which the settings default to
  startTime: Ref<Date | undefined>
  selectedRouteTypes: Ref<RouteType[] | undefined>
  // The API proxy's URL for the router's /routing/isochrone
  endpoint: string
  // Replaces the fetch to `endpoint`, as tests do
  fetcher?: IsochroneFetcher
  // Called as an analysis opens, for what shares the sidebar to give way
  beforeOpen?: () => void
}

export function useAccessAnalysis (deps: UseAccessAnalysisDeps) {
  const { query, setQuery } = deps.source

  const defaults = computed(() => ({
    time: deps.startTime.value ? fmtTime(deps.startTime.value, 'HH:mm') : ISOCHRONE_DEFAULT_TIME,
    cutoffs: ISOCHRONE_DEFAULT_CUTOFFS,
    mode: isochroneModeFromRouteTypes(deps.selectedRouteTypes.value),
    maxWalk: ISOCHRONE_DEFAULT_MAX_WALK,
  }))

  // The day chosen from `dates`, forgotten when there's no longer a choice
  const chosenDate = ref<string>()
  watch(() => !!deps.dates?.value, () => { chosenDate.value = undefined }, { flush: 'sync' })
  const date = computed(() => deps.dates?.value?.find(d => d === chosenDate.value) ?? deps.date.value)

  // The open analysis's settings; undefined while none is open, or no query
  // is loaded to run it against
  const params = computed((): IsochroneParams | undefined => {
    const q = query.value
    const place = parseIsochronePlace(q.isoPlace?.toString())
    if (!place || !date.value) {
      return undefined
    }
    const d = defaults.value
    const time = q.isoTime?.toString()
    const maxWalk = Number(q.isoMaxWalk)
    return {
      place,
      arriveBy: q.isoArriveBy === 'true',
      date: date.value,
      time: isClockTime(time) ? time : d.time,
      cutoffs: parseIsochroneUrlCutoffs(q.isoCutoffs?.toString()) ?? d.cutoffs,
      mode: parseIsochroneUrlMode(q.isoMode?.toString()) ?? d.mode,
      maxWalk: Number.isFinite(maxWalk) && maxWalk > 0 ? maxWalk : d.maxWalk,
    }
  })

  // An analysis is kept in the URL, shown or not: while a run loads, or after
  // one fails, there are no params, but the analysis returns with the next
  // run that loads. What closing clears.
  const kept = computed(() => !!parseIsochronePlace(query.value.isoPlace?.toString()))

  const { bands, answered, showLoading, error, empty, cancelled, render, cancel, retry }
    = useTransitlandIsochroneApi(params, deps.fetcher ?? isochroneFetcher(deps.endpoint))

  // The stop it was opened from, until the place moves off it. Not in the
  // URL: a link reopens it by its coordinates.
  const stopName = ref<string | undefined>(undefined)
  const zoomKey = ref(0)

  // Its own value, so the map redraws the bands only when they change
  const mapBands = computed(() => isochroneMapFeatures(bands.value))

  // Described by the settings the bands answer, which lag changed settings
  // until the new bands arrive. The stop's name goes with its own place only.
  const download = computed((): IsochroneDownload | undefined => {
    const a = answered.value
    if (!a || !bands.value.length || empty.value) {
      return undefined
    }
    const current = params.value?.place
    const atStop = current && formatIsochronePlace(current) === formatIsochronePlace(a.place)
    return isochroneDownload(a, bands.value, atStop ? stopName.value : undefined)
  })

  const mapState = computed((): AccessMapState => ({
    offered: !!deps.date.value,
    bands: mapBands.value,
    place: params.value?.place,
    arriveBy: !!params.value?.arriveBy,
    zoomKey: zoomKey.value,
    download: download.value,
  }))

  // Only what differs from the defaults reaches the URL.
  function update (next: Partial<IsochroneParams>): Promise<void> {
    const d = defaults.value
    const out: Record<string, string | undefined> = {}
    if (next.date !== undefined) {
      chosenDate.value = next.date
    }
    if (next.place) {
      out.isoPlace = formatIsochronePlace(next.place)
    }
    if (next.arriveBy !== undefined) {
      out.isoArriveBy = next.arriveBy ? 'true' : undefined
    }
    if (next.time !== undefined) {
      out.isoTime = next.time === d.time ? undefined : next.time
    }
    if (next.cutoffs !== undefined) {
      const cutoffs = formatIsochroneUrlCutoffs(next.cutoffs)
      out.isoCutoffs = cutoffs === formatIsochroneUrlCutoffs(d.cutoffs) ? undefined : cutoffs
    }
    if (next.mode !== undefined) {
      out.isoMode = isochroneModeParam(next.mode) === isochroneModeParam(d.mode) ? undefined : formatIsochroneUrlMode(next.mode)
    }
    if (next.maxWalk !== undefined) {
      out.isoMaxWalk = next.maxWalk === d.maxWalk ? undefined : String(next.maxWalk)
    }
    return setQuery(out)
  }

  function request (r: AccessRequest) {
    // Only against a loaded query: a menu or popup still open from before a
    // reset, or from a run being replaced, asks for nothing.
    if (!deps.date.value) {
      return
    }
    if (r.kind === 'open') {
      deps.beforeOpen?.()
      stopName.value = r.stopName
      // Other settings stay, so opening from another stop compares like
      // with like.
      update({ place: r.place, arriveBy: r.arriveBy })
    } else {
      stopName.value = undefined
      update({ place: r.place })
    }
  }

  // Clears the analysis and its settings
  function close () {
    stopName.value = undefined
    setQuery(Object.fromEntries(ACCESS_KEYS.map(k => [k, undefined])))
  }

  return {
    params,
    kept,
    // What the query's route type filter rides, which Transit returns to
    defaultMode: computed(() => defaults.value.mode),
    stopName,
    // Shortest time first, as the panel lists them
    bands,
    showLoading,
    error,
    empty,
    cancelled,
    render,
    download,
    mapState,
    update,
    request,
    zoom: () => { zoomKey.value++ },
    cancel,
    retry,
    close,
  }
}
