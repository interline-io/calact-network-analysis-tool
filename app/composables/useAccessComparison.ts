// Two access analyses side by side (#486), against the one loaded browse
// query. The first is the page's own, in the URL; the second starts as its
// copy, held in memory. They share the settings that keep a comparison fair
// (travel times, direction and max walk) and, while linked, their place. Each
// keeps its own day, time and ride types.

import { computed, reactive, ref, watch, type Ref } from 'vue'
import { eachDayOfInterval } from 'date-fns'
import { asDateString, parseDate } from '~~/src/core'
import { memoryQuery, querySource, sharedKeysSource } from './pendingQuery'
import { useAccessAnalysis, type AccessMapState, type AccessRequest, type UseAccessAnalysisDeps } from './useAccessAnalysis'
import { isochroneFetcher, shareIsochrones } from './useTransitlandIsochroneApi'

const SHARED_KEYS = ['isoArriveBy', 'isoCutoffs', 'isoMaxWalk']
// The second analysis's own keys, copied from the first as a comparison starts
const OWN_KEYS = ['isoTime', 'isoMode']

interface UseAccessComparisonDeps extends Omit<UseAccessAnalysisDeps, 'dates'> {
  // The loaded browse query's end date (yyyy-MM-dd)
  endDate: Ref<string | undefined>
}

export function useAccessComparison (deps: UseAccessComparisonDeps) {
  const comparing = ref(false)
  // Whether both analyses are of the same place
  const linked = ref(true)

  // The query's days, to choose from while comparing
  const dates = computed((): string[] | undefined => {
    const start = parseDate(deps.date.value)
    const end = parseDate(deps.endDate.value) ?? start
    if (!comparing.value || !start || !end || end < start) {
      return undefined
    }
    return eachDayOfInterval({ start, end }).map(d => asDateString(d)!)
  })

  // The second starts as a copy, whose area is already in, and may ask what the
  // first is asking
  const fetcher = shareIsochrones(deps.fetcher ?? isochroneFetcher(deps.endpoint))

  const first = reactive(useAccessAnalysis({ ...deps, dates, fetcher }))

  const { store, pending } = memoryQuery()
  const own = querySource(pending)
  const second = reactive(useAccessAnalysis({
    ...deps,
    source: sharedKeysSource(own, deps.source, () => linked.value ? [...SHARED_KEYS, 'isoPlace'] : SHARED_KEYS),
    // Closed, and asking the router for nothing, unless comparing
    date: computed(() => comparing.value ? deps.date.value : undefined),
    dates,
    fetcher,
  }))

  function start () {
    const query = deps.source.query.value
    store.value = Object.fromEntries(OWN_KEYS.filter(k => query[k] != null).map(k => [k, query[k]!]))
    // The debug menu's contouring, which the panel keeps
    Object.assign(second.render, first.render)
    linked.value = true
    comparing.value = true
  }

  function stop () {
    comparing.value = false
    pending.discard()
  }

  // Unlinked, the second analysis stays where it is until it's moved. Linked
  // again, it returns to the first one's place.
  async function setLinked (value: boolean) {
    if (!value) {
      await own.setQuery({ isoPlace: deps.source.query.value.isoPlace?.toString() })
    }
    linked.value = value
  }

  // While linked, the second's place is at the same stop
  watch([linked, () => first.stopName], ([together, stopName]) => {
    if (together) {
      second.stopName = stopName
    }
  }, { immediate: true, flush: 'sync' })

  // What the first map draws. Its zoom takes in both areas, as the maps move
  // together.
  const firstMapState = computed((): AccessMapState => comparing.value
    ? { ...first.mapState, zoomTo: [...first.mapState.bands, ...second.mapState.bands] }
    : first.mapState)

  // While linked, a move on either map moves both
  function requestSecond (request: AccessRequest) {
    (linked.value ? first : second).request(request)
  }

  // Ends with the analysis it compares, as on a reset or a new run
  watch(() => !!first.params, (open) => {
    if (!open) {
      stop()
    }
  })

  return {
    access: first,
    accessMapState: firstMapState,
    accessComparison: reactive({
      comparing,
      linked,
      dates,
      second,
      start,
      stop,
      setLinked,
      request: requestSecond,
    }),
  }
}
