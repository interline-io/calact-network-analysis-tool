import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { effectScope, nextTick, ref, type EffectScope } from 'vue'
import type { LocationQuery } from 'vue-router'
import { memoryQuery, querySource } from '../../app/composables/pendingQuery'
import { useAccessComparison } from '../../app/composables/useAccessComparison'
import { isochroneRecording } from '../isochrone-recordings'

const PLACE = { lat: 45.518898, lon: -122.679303 }
const ELSEWHERE = { lat: 45.53, lon: -122.66 }

describe('useAccessComparison', () => {
  let scope: EffectScope
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => {
    scope.stop()
    vi.useRealTimers()
  })

  function setup (initial: LocationQuery = {}) {
    const { store, pending } = memoryQuery({ isoPlace: '45.518898,-122.679303', ...initial })
    const queries: URLSearchParams[] = []
    const date = ref<string | undefined>('2026-12-14')
    scope = effectScope()
    const { access, accessComparison } = scope.run(() => useAccessComparison({
      source: querySource(pending),
      date,
      endDate: ref('2026-12-20'),
      startTime: ref(undefined),
      selectedRouteTypes: ref(undefined),
      endpoint: '',
      fetcher: async (query) => {
        queries.push(query)
        const { status, body } = isochroneRecording('leaving-from')
        return { status, body }
      },
    }))!
    return { store, queries, date, access, comparison: accessComparison }
  }

  async function settle () {
    await vi.advanceTimersByTimeAsync(400)
    await nextTick()
  }

  it('asks for nothing more until it starts, then opens a copy of the first', async () => {
    const { queries, access, comparison } = setup({ isoTime: '17:30', isoMode: 'walk' })
    await settle()
    expect(queries).toHaveLength(1)
    expect(comparison.second.params).toBeUndefined()
    expect(comparison.dates).toBeUndefined()
    comparison.start()
    await settle()
    expect(comparison.second.params).toEqual(access.params)
    expect(comparison.dates).toHaveLength(7)
    // Its area is the first's, already in
    expect(comparison.second.bands.length).toBeGreaterThan(0)
    expect(queries).toHaveLength(1)
  })

  it('shares travel times, direction and walk, and keeps each one\'s day, time and ride', async () => {
    const { store, access, comparison } = setup()
    comparison.start()
    await access.update({ cutoffs: [20], arriveBy: true, maxWalk: 1600 })
    await comparison.second.update({ date: '2026-12-19', time: '10:00', mode: { walkOnly: true } })
    await settle()
    expect(comparison.second.params).toMatchObject({ cutoffs: [20], arriveBy: true, maxWalk: 1600, date: '2026-12-19', time: '10:00', mode: { walkOnly: true } })
    expect(access.params).toMatchObject({ date: '2026-12-14', time: '08:00', mode: { walkOnly: false } })
    expect(Object.keys(store.value).sort()).toEqual(['isoArriveBy', 'isoCutoffs', 'isoMaxWalk', 'isoPlace'])
  })

  it('moves both places while linked, and one while not', async () => {
    const { access, comparison } = setup()
    comparison.start()
    comparison.request({ kind: 'move', place: ELSEWHERE })
    await settle()
    expect(access.params?.place).toEqual(ELSEWHERE)
    expect(comparison.second.params?.place).toEqual(ELSEWHERE)

    await comparison.setLinked(false)
    await settle()
    expect(comparison.second.params?.place).toEqual(ELSEWHERE)
    comparison.request({ kind: 'move', place: PLACE })
    await settle()
    expect(access.params?.place).toEqual(ELSEWHERE)
    expect(comparison.second.params?.place).toEqual(PLACE)

    await comparison.setLinked(true)
    await settle()
    expect(comparison.second.params?.place).toEqual(ELSEWHERE)
  })

  it('asks once for a change to both while they match', async () => {
    const { queries, access, comparison } = setup()
    comparison.start()
    await settle()
    const asked = queries.length
    await access.update({ arriveBy: true })
    await settle()
    expect(queries).toHaveLength(asked + 1)
    expect(access.bands.length).toBeGreaterThan(0)
    expect(comparison.second.bands.length).toBeGreaterThan(0)
  })

  it('returns the first to the query\'s date as it stops, and stops with it', async () => {
    const { date, access, comparison } = setup()
    comparison.start()
    await access.update({ date: '2026-12-19' })
    expect(access.params?.date).toBe('2026-12-19')
    comparison.stop()
    await settle()
    expect(access.params?.date).toBe('2026-12-14')
    comparison.start()
    await settle()
    date.value = undefined
    await settle()
    expect(comparison.comparing).toBe(false)
  })

  it('names the second\'s place for its stop, which its download carries', async () => {
    const { access, comparison } = setup()
    access.request({ kind: 'open', place: PLACE, arriveBy: false, stopName: 'Stop X' })
    comparison.start()
    await settle()
    expect(comparison.second.stopName).toBe('Stop X')
    expect(comparison.second.download?.features.at(-1)?.properties?.name).toBe('Stop X')

    await comparison.setLinked(false)
    comparison.request({ kind: 'open', place: ELSEWHERE, arriveBy: false, stopName: 'Stop Y' })
    expect(comparison.second.stopName).toBe('Stop Y')
    expect(access.stopName).toBe('Stop X')

    await comparison.setLinked(true)
    expect(comparison.second.stopName).toBe('Stop X')
    comparison.request({ kind: 'move', place: ELSEWHERE })
    expect(comparison.second.stopName).toBeUndefined()
  })

  it('draws the second with the first\'s contouring', async () => {
    const { queries, access, comparison } = setup()
    access.render.expansion = 'disk'
    await settle()
    const asked = queries.length
    comparison.start()
    await settle()
    expect(comparison.second.render.expansion).toBe('disk')
    expect(queries).toHaveLength(asked)
  })
})
