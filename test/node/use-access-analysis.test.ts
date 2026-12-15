import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import type { LocationQuery } from 'vue-router'
import { memoryQuery, querySource } from '../../app/composables/pendingQuery'
import { useAccessAnalysis } from '../../app/composables/useAccessAnalysis'
import type { IsochroneFetcher } from '../../app/composables/useTransitlandIsochroneApi'
import { isochroneRecording } from '../isochrone-recordings'

// The router can't run in the test stack, so its one fetch is answered with
// recorded responses.

const PLACE = { lat: 45.518898, lon: -122.679303 }
const ELSEWHERE = { lat: 45.53, lon: -122.66 }

// date: the loaded query's start date; null while none is loaded
function setup (initial: LocationQuery = {}, date: string | null = '2026-12-14') {
  const { store, pending } = memoryQuery(initial)
  const queries: URLSearchParams[] = []
  const fetcher: IsochroneFetcher = async (query) => {
    queries.push(query)
    const { status, body } = isochroneRecording('leaving-from')
    return { status, body }
  }
  const loadedDate = ref<string | undefined>(date ?? undefined)
  const beforeOpen = vi.fn()
  const scope = effectScope()
  const access = scope.run(() => useAccessAnalysis({
    source: querySource(pending),
    date: loadedDate,
    startTime: ref(undefined),
    selectedRouteTypes: ref(undefined),
    endpoint: '',
    fetcher,
    beforeOpen,
  }))!
  return { store, queries, loadedDate, beforeOpen, scope, access }
}

async function settle () {
  await vi.advanceTimersByTimeAsync(400)
  await nextTick()
}

describe('useAccessAnalysis', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('offers and runs nothing until a query has loaded, then runs a link\'s on its date', async () => {
    const { queries, loadedDate, scope, access } = setup({ isoPlace: '45.518898,-122.679303' }, null)
    await settle()
    expect(access.mapState.value.offered).toBe(false)
    expect(access.params.value).toBeUndefined()
    expect(queries).toHaveLength(0)
    loadedDate.value = '2026-12-14'
    await settle()
    expect(access.mapState.value.offered).toBe(true)
    expect(access.params.value?.date).toBe('2026-12-14')
    expect(queries.at(-1)?.get('date')).toBe('2026-12-14')
    scope.stop()
  })

  it('opens at a place, giving the sidebar way first', async () => {
    const { store, beforeOpen, scope, access } = setup()
    access.request({ kind: 'open', place: PLACE, arriveBy: true, stopName: 'Main St & 1st Ave' })
    await settle()
    expect(beforeOpen).toHaveBeenCalledOnce()
    expect(store.value.isoPlace).toBe('45.518898,-122.679303')
    expect(store.value.isoArriveBy).toBe('true')
    expect(access.stopName.value).toBe('Main St & 1st Ave')
    expect(access.mapState.value.place).toEqual(PLACE)
    expect(access.mapState.value.arriveBy).toBe(true)
    scope.stop()
  })

  it('names the download for its stop only while the bands answer that stop\'s place', async () => {
    const { scope, access } = setup()
    access.request({ kind: 'open', place: PLACE, arriveBy: false, stopName: 'Main St & 1st Ave' })
    await settle()
    expect(access.download.value?.features.at(-1)?.properties.name).toBe('Main St & 1st Ave')
    expect(access.mapState.value.download).toBe(access.download.value)
    access.request({ kind: 'move', place: ELSEWHERE })
    await nextTick()
    // The bands still answer the stop's place until the new ones arrive, and
    // the name has gone with the move.
    expect(access.download.value?.features.at(-1)?.properties.name).toBe('45.518898,-122.679303')
    await settle()
    expect(access.download.value?.features.at(-1)?.properties.name).toBe('45.530000,-122.660000')
    scope.stop()
  })

  it('asks for nothing while no query is loaded, as from a menu left open across a reset', async () => {
    const { store, beforeOpen, scope, access } = setup({}, null)
    access.request({ kind: 'open', place: PLACE, arriveBy: false })
    access.request({ kind: 'move', place: ELSEWHERE })
    await settle()
    expect(beforeOpen).not.toHaveBeenCalled()
    expect(store.value.isoPlace).toBeUndefined()
    scope.stop()
  })

  it('keeps an analysis in the URL while no loaded query runs it, until closed', async () => {
    const { loadedDate, scope, access } = setup({ isoPlace: '45.518898,-122.679303' })
    await settle()
    expect(access.kept.value).toBe(true)
    // A run replacing the loaded one clears its inputs while it loads.
    loadedDate.value = undefined
    await settle()
    expect(access.params.value).toBeUndefined()
    expect(access.kept.value).toBe(true)
    access.close()
    await settle()
    expect(access.kept.value).toBe(false)
    scope.stop()
  })

  it('writes only the settings that differ from their defaults', async () => {
    const { store, scope, access } = setup({ isoPlace: '45.518898,-122.679303' })
    access.update({ cutoffs: [45, 15, 30], time: '08:00', maxWalk: 800, mode: { walkOnly: false } })
    await settle()
    for (const key of ['isoCutoffs', 'isoTime', 'isoMaxWalk', 'isoMode']) {
      expect(store.value[key], key).toBeUndefined()
    }
    access.update({ cutoffs: [60, 15], time: '09:15', maxWalk: 400, mode: { walkOnly: true } })
    await settle()
    expect(store.value).toMatchObject({ isoCutoffs: '15,60', isoTime: '09:15', isoMaxWalk: '400', isoMode: 'walk' })
    scope.stop()
  })

  it('reads a link\'s settings, falling back from ones it can\'t read', async () => {
    const { scope, access } = setup({ isoPlace: '45.518898,-122.679303', isoTime: '99:99', isoCutoffs: 'x', isoMode: '999', isoMaxWalk: '-5', isoArriveBy: 'true' })
    await settle()
    expect(access.params.value).toEqual({
      place: PLACE,
      arriveBy: true,
      date: '2026-12-14',
      time: '08:00',
      cutoffs: [15, 30, 45],
      mode: { walkOnly: false },
      maxWalk: 800,
    })
    scope.stop()
  })

  it('counts zoom requests for the map', () => {
    const { scope, access } = setup()
    const before = access.mapState.value.zoomKey
    access.zoom()
    expect(access.mapState.value.zoomKey).toBe(before + 1)
    scope.stop()
  })

  it('closes, clearing its settings', async () => {
    const { store, scope, access } = setup({ isoPlace: '45.518898,-122.679303', isoCutoffs: '10,20' })
    await settle()
    expect(access.params.value).toBeDefined()
    access.close()
    await settle()
    expect(store.value.isoPlace).toBeUndefined()
    expect(store.value.isoCutoffs).toBeUndefined()
    expect(access.params.value).toBeUndefined()
    expect(access.mapState.value.place).toBeUndefined()
    scope.stop()
  })
})
