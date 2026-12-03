import { describe, it, expect } from 'vitest'
import { isReadonly, isRef, ref, type Ref } from 'vue'
import type { LocationQuery } from 'vue-router'
import { PendingQuery, querySource } from '../../app/composables/pendingQuery'
import {
  applyScenarioQuery,
  createScenarioParams,
  pickScenarioQuery,
  savedScenarioQuery,
  SCENARIO_QUERY_KEYS,
  type ScenarioParams,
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

// Every parameter a set can write, by group and name
function writableParams (params: ScenarioParams): [string, Ref<unknown>][] {
  const found: [string, Ref<unknown>][] = []
  for (const [group, refs] of Object.entries(params)) {
    for (const [name, value] of Object.entries(refs as Record<string, unknown>)) {
      if (isRef(value) && !isReadonly(value)) {
        found.push([`${group}.${name}`, value as Ref<unknown>])
      }
    }
  }
  return found
}

// Values for the parameters that are off by default, so their type can't be
// read from their value
const OFF_BY_DEFAULT: Record<string, unknown> = {
  'filters.startTime': new Date(2026, 0, 1, 7, 0, 0),
  'filters.endTime': new Date(2026, 0, 1, 9, 0, 0),
  'filters.selectedRouteTypes': [0, 3],
  'filters.selectedAgencies': ['TriMet'],
  'filters.selectedWeekdays': ['monday'],
  'filters.frequencyUnder': 20,
  'filters.frequencyOver': 5,
  'filters.stopVisitsUnder': 50,
  'filters.stopVisitsOver': 10,
  'filters.selectedFareCategories': ['free'],
  'filters.fareMax': 3.5,
  'filters.fareMin': 1,
  'filters.flexAdvanceNotice': ['same-day'],
  'filters.flexAreaTypesSelected': ['PU'],
  'filters.flexRiderEligibility': ['general'],
}

// A value other than the current one, so the parameter is written
function otherValue (key: string, value: unknown): unknown {
  if (key in OFF_BY_DEFAULT) {
    return OFF_BY_DEFAULT[key]
  }
  if (key === 'inputs.bbox') {
    // A box is written whatever it is
    return value
  }
  if (typeof value === 'boolean') {
    return !value
  }
  if (typeof value === 'number') {
    return value + 7
  }
  if (typeof value === 'string') {
    return `${value}-other`
  }
  if (value instanceof Date) {
    return new Date(2030, 0, 7)
  }
  if (Array.isArray(value)) {
    return [1, 2]
  }
  throw new Error(`No value to write for ${key}, which is ${String(value)}: add one to OFF_BY_DEFAULT`)
}

describe('SCENARIO_QUERY_KEYS', () => {
  it('lists every key a parameter set writes, and no others', async () => {
    const { store, params } = setup()
    // Choosing a canned box clears the bbox, so it goes first
    const all = writableParams(params).sort(([a], [b]) => Number(b === 'inputs.cannedBbox') - Number(a === 'inputs.cannedBbox'))
    for (const [key, param] of all) {
      param.value = otherValue(key, param.value)
    }
    await settle()
    expect(new Set(Object.keys(store.value))).toEqual(new Set(SCENARIO_QUERY_KEYS))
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
