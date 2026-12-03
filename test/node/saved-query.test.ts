import { describe, it, expect } from 'vitest'
import { computed, isRef, ref } from 'vue'
import type { LocationQuery } from 'vue-router'
import { PendingQuery, querySource } from '../../app/composables/pendingQuery'
import {
  applyScenarioQuery,
  createScenarioParams,
  pickScenarioQuery,
  savedScenarioQuery,
  SCENARIO_QUERY_KEYS,
} from '../../app/composables/scenarioParams'

// A parameter set over a query held in memory rather than in the URL.
function setup (initial: LocationQuery = {}) {
  const store = ref<LocationQuery>(initial)
  const pq = new PendingQuery(() => store.value, async (query) => {
    store.value = query as LocationQuery
  })
  const source = querySource(pq)
  return { store, source, params: createScenarioParams(source) }
}

// Lets pending writes reach their store.
function settle () {
  return new Promise(resolve => setTimeout(resolve, 0))
}

describe('SCENARIO_QUERY_KEYS', () => {
  it('lists exactly the keys a parameter set reads', () => {
    // As scenario-display.test.ts does for the display settings: a saved
    // query keeps only these keys, so a setting read from any other key would
    // be lost, and a listed key nothing reads would be saved for nothing.
    const read = new Set<string>()
    const query = computed(() => new Proxy({} as LocationQuery, {
      get: (_, key) => {
        if (typeof key === 'string') {
          read.add(key)
        }
        return undefined
      },
    }))
    const params = createScenarioParams({
      query,
      setQuery: async () => {},
      getArrayParam: (key) => {
        read.add(key)
        return undefined
      },
      setArrayParam: () => {},
    })
    for (const group of Object.values(params)) {
      for (const setting of Object.values(group)) {
        if (isRef(setting)) {
          void setting.value
        }
      }
    }
    expect(read).toEqual(new Set(SCENARIO_QUERY_KEYS))
  })
})

describe('pickScenarioQuery', () => {
  it('keeps the scenario\'s keys and drops the page\'s', () => {
    const picked = pickScenarioQuery({
      startDate: '2026-12-07',
      selectedRouteTypes: '0,3',
      aggregateLayer: 'county',
      transferAt: 'stop:123',
      transferStops: '+1,-2',
      advancedReport: 'wsdot',
      calculateFrequencyMode: 'true',
    })
    expect(picked).toEqual({ startDate: '2026-12-07', selectedRouteTypes: '0,3', aggregateLayer: 'county' })
  })

  it('reads a key repeated in a link as one list', () => {
    expect(pickScenarioQuery({ selectedAgencies: ['TriMet', 'C-TRAN'] })).toEqual({ selectedAgencies: 'TriMet,C-TRAN' })
  })
})

describe('savedScenarioQuery', () => {
  const everyArea = {
    example: 'downtown-portland',
    bbox: '-122.7,45.5,-122.6,45.6',
    geographyIds: '12,34',
    geomLayer: 'county',
    savedGeographies: 'a1',
    startDate: '2026-12-07',
  }

  it('writes out a box, the default kind of area, and keeps only its keys', () => {
    expect(savedScenarioQuery(everyArea)).toEqual({
      geomSource: 'bbox',
      example: 'downtown-portland',
      bbox: '-122.7,45.5,-122.6,45.6',
      startDate: '2026-12-07',
    })
  })

  it('keeps an administrative boundary query\'s geographies', () => {
    expect(savedScenarioQuery({ ...everyArea, geomSource: 'adminBoundary' })).toEqual({
      geomSource: 'adminBoundary',
      geographyIds: '12,34',
      geomLayer: 'county',
      startDate: '2026-12-07',
    })
  })

  it('keeps a saved boundary query\'s boundaries', () => {
    expect(savedScenarioQuery({ ...everyArea, geomSource: 'custom', transferAt: 'stop:1' })).toEqual({
      geomSource: 'custom',
      savedGeographies: 'a1',
      startDate: '2026-12-07',
    })
  })
})

describe('applyScenarioQuery', () => {
  it('opens a saved query in another parameter set', async () => {
    const a = setup()
    a.params.inputs.startDate.value = new Date(2026, 11, 7)
    a.params.inputs.geomSource.value = 'adminBoundary'
    a.params.inputs.geographyIds.value = [12, 34]
    a.params.inputs.stopBufferRadius.value = 800
    a.params.filters.selectedRouteTypes.value = [0]
    a.params.filters.fareMax.value = 2.5
    a.params.display.aggregateLayer.value = 'county'
    await settle()
    const saved = pickScenarioQuery(a.store.value)

    // b has its own parameters, and a page key, before opening the saved query
    const b = setup({ bbox: '-122.7,45.5,-122.6,45.6', flexServicesEnabled: 'true', transferAt: 'stop:1' })
    await applyScenarioQuery(b.source, saved)
    await settle()

    expect(b.params.inputs.startDate.value).toEqual(a.params.inputs.startDate.value)
    expect(b.params.inputs.geomSource.value).toBe('adminBoundary')
    expect(b.params.inputs.geographyIds.value).toEqual([12, 34])
    expect(b.params.inputs.stopBufferRadius.value).toBe(800)
    expect(b.params.filters.selectedRouteTypes.value).toEqual([0])
    expect(b.params.filters.fareMax.value).toBe(2.5)
    expect(b.params.display.aggregateLayer.value).toBe('county')
    // b's own parameters the saved query doesn't have go back to defaults;
    // its page keys stay
    expect(b.params.filters.flexServicesEnabled.value).toBe(false)
    expect(b.store.value).toEqual({ ...saved, transferAt: 'stop:1' })
  })
})
