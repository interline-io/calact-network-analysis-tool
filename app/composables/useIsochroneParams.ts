// The open access analysis's settings (#486), kept in the URL so a link
// reopens it once its browse query has run. isoPlace is set while one is
// open. Every other key is written only when it differs from its default,
// and the defaults follow the scenario: its filter's start time and its route
// type filter. The date is the loaded query's start date, never the URL's.

import { computed, type ComputedRef, type Ref } from 'vue'
import { fmtTime, type RouteType } from '~~/src/core'
import {
  ISOCHRONE_DEFAULT_CUTOFFS,
  ISOCHRONE_DEFAULT_MAX_WALK,
  ISOCHRONE_DEFAULT_TIME,
  ISOCHRONE_MAX_CUTOFFS,
  ISOCHRONE_MAX_CUTOFF_MINUTES,
  ISOCHRONE_ROUTE_TYPES,
  formatIsochronePlace,
  isochroneModeFromRouteTypes,
  isochroneModeParam,
  normalizeIsochroneMode,
  parseIsochronePlace,
  type IsochroneMode,
  type IsochroneParams,
} from '~~/src/tl'
import type { QuerySource } from './pendingQuery'

const ISOCHRONE_KEYS = ['isoPlace', 'isoArriveBy', 'isoTime', 'isoCutoffs', 'isoMode', 'isoMaxWalk'] as const

export interface IsochroneParamsState {
  // undefined while no analysis is open, or no query is loaded to run it
  // against; set isoPlace through update to open one.
  params: ComputedRef<IsochroneParams | undefined>
  // An analysis is kept in the URL, whether or not a loaded query runs it
  // now: while a run loads, or after one fails, there are no params, but
  // the analysis returns with the next run that loads.
  kept: ComputedRef<boolean>
  // What the scenario's route type filter rides, which Transit returns to.
  defaultMode: ComputedRef<IsochroneMode>
  update: (next: Partial<IsochroneParams>) => Promise<void>
  close: () => Promise<void>
}

// A clock time the time field can show: 00:00 to 23:59.
const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/

function parseCutoffs (s: string | undefined): number[] | undefined {
  if (!s) {
    return undefined
  }
  const cutoffs = [...new Set(s.split(',').map(Number))]
    .filter(n => Number.isInteger(n) && n >= 1 && n <= ISOCHRONE_MAX_CUTOFF_MINUTES)
    .sort((a, b) => a - b)
    .slice(0, ISOCHRONE_MAX_CUTOFFS)
  return cutoffs.length ? cutoffs : undefined
}

// "walk", "transit" (every route type), or a comma list of route types.
function parseMode (s: string | undefined): IsochroneMode | undefined {
  if (s === 'walk') {
    return { walkOnly: true }
  }
  if (s === 'transit') {
    return { walkOnly: false }
  }
  if (!s) {
    return undefined
  }
  const types = s.split(',').map(Number).filter(n => ISOCHRONE_ROUTE_TYPES.includes(n as RouteType)) as RouteType[]
  return types.length ? normalizeIsochroneMode({ walkOnly: false, routeTypes: types }) : undefined
}

function formatMode (mode: IsochroneMode): string {
  const m = normalizeIsochroneMode(mode)
  if (m.walkOnly) {
    return 'walk'
  }
  return m.routeTypes ? m.routeTypes.join(',') : 'transit'
}

// What the settings follow: the loaded query's start date, and the defaults
// from its filter's start time and its route type filter.
export interface IsochroneScenarioDefaults {
  // The loaded query's start date (yyyy-MM-dd); undefined while none is
  // loaded, when there's no analysis to run
  date: Ref<string | undefined>
  startTime: Ref<Date | undefined>
  selectedRouteTypes: Ref<RouteType[] | undefined>
}

// source: the query the settings are kept in, the page's URL.
export function useIsochroneParams (source: QuerySource, scenario: IsochroneScenarioDefaults): IsochroneParamsState {
  const { query, setQuery } = source
  const { date, startTime, selectedRouteTypes } = scenario

  const defaults = computed(() => ({
    time: startTime.value ? fmtTime(startTime.value, 'HH:mm') : ISOCHRONE_DEFAULT_TIME,
    cutoffs: ISOCHRONE_DEFAULT_CUTOFFS,
    mode: isochroneModeFromRouteTypes(selectedRouteTypes.value),
    maxWalk: ISOCHRONE_DEFAULT_MAX_WALK,
  }))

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
      time: time && timePattern.test(time) ? time : d.time,
      cutoffs: parseCutoffs(q.isoCutoffs?.toString()) ?? d.cutoffs,
      mode: parseMode(q.isoMode?.toString()) ?? d.mode,
      maxWalk: Number.isFinite(maxWalk) && maxWalk > 0 ? maxWalk : d.maxWalk,
    }
  })

  // Only what differs from the defaults reaches the URL.
  function update (next: Partial<IsochroneParams>): Promise<void> {
    const d = defaults.value
    const out: Record<string, string | undefined> = {}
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
      const cutoffs = [...next.cutoffs].sort((a, b) => a - b).join(',')
      out.isoCutoffs = cutoffs === d.cutoffs.join(',') ? undefined : cutoffs
    }
    if (next.mode !== undefined) {
      out.isoMode = isochroneModeParam(next.mode) === isochroneModeParam(d.mode) ? undefined : formatMode(next.mode)
    }
    if (next.maxWalk !== undefined) {
      out.isoMaxWalk = next.maxWalk === d.maxWalk ? undefined : String(next.maxWalk)
    }
    return setQuery(out)
  }

  function close (): Promise<void> {
    return setQuery(Object.fromEntries(ISOCHRONE_KEYS.map(k => [k, undefined])))
  }

  const kept = computed(() => !!parseIsochronePlace(query.value.isoPlace?.toString()))

  return { params, kept, defaultMode: computed(() => defaults.value.mode), update, close }
}
