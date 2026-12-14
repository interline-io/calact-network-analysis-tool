// An access analysis (#486): the area a rider can reach from a place, or the
// area that can reach it, within a set of travel times. It runs only against
// a loaded browse query, on that query's start date. Its other settings live
// in the URL (useIsochroneParams), so a link reopens it once its query runs,
// and its bands come from the router (useIsochrone). tne.vue calls this and
// wires the result to the panel and the map.

import { computed, ref, type Ref } from 'vue'
import type { Feature, Point, RouteType } from '~~/src/core'
import { formatIsochronePlace, isochroneDownload, isochroneMapFeatures, type IsochroneDownload } from '~~/src/tl'
import type { QuerySource } from './pendingQuery'
import { useIsochroneParams } from './useIsochroneParams'
import { useIsochrone, type IsochroneFetcher } from './useIsochrone'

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
  // Increments to fit the map to the bands
  zoomKey: number
  // The bands and place to download, once there are bands
  download?: IsochroneDownload
}

// What a map asks of the analysis: one at a place, a stop's (named) or a
// point's, or the open one's place moved
export type AccessRequest
  = | { kind: 'open', place: Point, arriveBy: boolean, stopName?: string }
    | { kind: 'move', place: Point }

export interface UseAccessAnalysisDeps {
  // The query the settings are kept in, the page's URL
  source: QuerySource
  // The loaded browse query's start date (yyyy-MM-dd); undefined while none
  // is loaded, when there's nothing to run an analysis against
  date: Ref<string | undefined>
  // Its filter's start time and route types, which the settings default to
  startTime: Ref<Date | undefined>
  selectedRouteTypes: Ref<RouteType[] | undefined>
  // Asks the router
  fetcher: IsochroneFetcher
  // Called as an analysis opens, for what shares the sidebar to give way
  beforeOpen?: () => void
}

export function useAccessAnalysis (deps: UseAccessAnalysisDeps) {
  const { params, kept, defaultMode, update, close: closeParams } = useIsochroneParams(deps.source, deps)
  const { bands, answered, showLoading, error, empty, cancelled, render, cancel, retry } = useIsochrone(params, deps.fetcher)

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
    closeParams()
  }

  return {
    // The open analysis's settings; undefined while none is open, or no
    // query is loaded to run it against
    params,
    // An analysis is kept in the URL, shown or not: what closing clears
    kept,
    defaultMode,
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
