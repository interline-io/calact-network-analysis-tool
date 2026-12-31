import { describe, it, expect } from 'vitest'
import { computed, isReadonly, isRef } from 'vue'
import type { LocationQuery } from 'vue-router'
import { memoryQuery, querySource, sharedKeysSource } from '../../app/composables/pendingQuery'
import { SCENARIO_INPUT_KEYS } from '../../app/composables/scenarioInputs'
import { COMPARISON_SHARED_KEYS, createScenarioParams } from '../../app/composables/scenarioParams'

// A query held in memory rather than in the URL, as a source
function memorySource (initial: LocationQuery = {}) {
  const { store, pending } = memoryQuery(initial)
  return { store, source: querySource(pending) }
}

// A parameter set over a query held in memory.
function setup (initial: LocationQuery = {}) {
  const { store, source } = memorySource(initial)
  return { store, params: createScenarioParams(source) }
}

// A parameter set over an empty query that records each key its settings read
function recordingSetup () {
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
  return { params, read }
}

// Lets pending writes reach their store.
function settle () {
  return new Promise(resolve => setTimeout(resolve, 0))
}

describe('createScenarioParams', () => {
  it('writes each set to its own query', async () => {
    const a = setup()
    const b = setup()
    a.params.fetchSettings.stopBufferRadius.value = 400
    a.params.filters.fareMax.value = 2.5
    a.params.fetchSettings.aggregateLayer.value = 'county'
    expect(a.params.fetchSettings.stopBufferRadius.value).toBe(400)
    expect(a.params.filters.fareMax.value).toBe(2.5)
    expect(a.params.fetchSettings.aggregateLayer.value).toBe('county')

    await settle()
    expect(a.store.value).toEqual({ stopBufferRadius: '400', fareMax: '2.5', aggregateLayer: 'county' })
    expect(b.store.value).toEqual({})
    expect(b.params.filters.fareMax.value).toBeUndefined()
    expect(b.params.fetchSettings.aggregateLayer.value).toBe('tract')
  })

  it('derives values across groups from one query', () => {
    const a = setup({ startTime: '07:00:00' })
    const b = setup()
    // isAllDayMode is display state read from the time filters.
    expect(a.params.display.isAllDayMode.value).toBe(false)
    expect(b.params.display.isAllDayMode.value).toBe(true)
  })

  it('leaves the census overlay off, over the entire query area, until the query says otherwise', async () => {
    const { store, params } = setup()
    const { showAggAreas } = params.fetchSettings
    const { aggClipMode } = params.display
    expect(showAggAreas.value).toBe(false)
    expect(aggClipMode.value).toBe('queryArea')
    showAggAreas.value = true
    aggClipMode.value = 'buffer'
    await settle()
    expect(store.value).toEqual({ showAggAreas: 'true', aggClip: 'buffer' })
    // Defaults leave the URL
    showAggAreas.value = false
    aggClipMode.value = 'queryArea'
    await settle()
    expect(store.value).toEqual({})
  })

  it('clips the census overlay by stop buffers only while the scenario has them', async () => {
    const mode = (query: LocationQuery) => setup({ aggClip: 'outside', ...query }).params.display.aggClipMode.value
    expect(mode({})).toBe('outside')
    expect(mode({ stopBufferRadius: '0' })).toBe('queryArea')
    // Only flex services are shown
    expect(mode({ fixedRouteEnabled: 'false' })).toBe('queryArea')
    expect(mode({ includeFixedRoute: 'false' })).toBe('queryArea')
    expect(mode({ selectedRouteTypes: '' })).toBe('queryArea')

    // The choice returns with the buffers
    const { store, params } = setup({ aggClip: 'outside', stopBufferRadius: '0' })
    params.fetchSettings.stopBufferRadius.value = 400
    await settle()
    expect(params.display.aggClipMode.value).toBe('outside')
    expect(store.value).toEqual({ aggClip: 'outside', stopBufferRadius: '400' })
  })

  it('shows geographies without stops outside the stop buffers, whatever the query says', async () => {
    const { params } = setup({ onlyWithStops: 'true', aggClip: 'outside' })
    expect(params.display.onlyWithStops.value).toBe(false)
    params.display.aggClipMode.value = 'buffer'
    await settle()
    expect(params.display.onlyWithStops.value).toBe(true)
  })

  it('shows the service types a query fetches, unless the query says otherwise', () => {
    const shown = (initial: LocationQuery) => {
      const { fixedRouteEnabled, flexServicesEnabled } = setup(initial).params.filters
      return { fixed: fixedRouteEnabled.value, flex: flexServicesEnabled.value }
    }
    expect(shown({})).toEqual({ fixed: true, flex: false })
    expect(shown({ includeFlexAreas: 'false' })).toEqual({ fixed: true, flex: false })
    expect(shown({ includeFixedRoute: 'false' })).toEqual({ fixed: false, flex: true })
    expect(shown({ includeFixedRoute: 'false', includeFlexAreas: 'false' })).toEqual({ fixed: true, flex: false })
    expect(shown({ flexServicesEnabled: 'true', fixedRouteEnabled: 'false' })).toEqual({ fixed: false, flex: true })
    expect(shown({ includeFixedRoute: 'false', flexServicesEnabled: 'false', fixedRouteEnabled: 'true' })).toEqual({ fixed: true, flex: false })
  })

  it('records a service type toggle only when it differs from the default', async () => {
    const mixed = setup()
    mixed.params.filters.flexServicesEnabled.value = true
    await settle()
    expect(mixed.store.value).toEqual({ flexServicesEnabled: 'true' })
    mixed.params.filters.flexServicesEnabled.value = false
    await settle()
    expect(mixed.store.value).toEqual({})

    // Turned off in a flex-only query, flex stays off
    const flexOnly = setup({ includeFixedRoute: 'false' })
    flexOnly.params.filters.flexServicesEnabled.value = false
    await settle()
    expect(flexOnly.store.value).toEqual({ includeFixedRoute: 'false', flexServicesEnabled: 'false' })
    expect(flexOnly.params.filters.flexServicesEnabled.value).toBe(false)
    flexOnly.params.filters.flexServicesEnabled.value = true
    await settle()
    expect(flexOnly.store.value).toEqual({ includeFixedRoute: 'false' })
  })

  it('shares the comparison keys with another query, keeping its own others', async () => {
    const url = memorySource({ aggregateLayer: 'county' })
    const own = memorySource({ startTime: '07:00:00' })
    const params = createScenarioParams(sharedKeysSource(own.source, url.source, COMPARISON_SHARED_KEYS))
    // The time filters stay this set's own, and the buffer layer falls back
    // to the shared aggregation layer.
    expect(params.fetchSettings.aggregateLayer.value).toBe('county')
    expect(params.display.isAllDayMode.value).toBe(false)
    expect(params.fetchSettings.stopBufferLayer.value).toBe('county')

    params.fetchSettings.showAggAreas.value = true
    params.fetchSettings.stopBufferRadius.value = 400
    await settle()
    expect(url.store.value).toEqual({ aggregateLayer: 'county', showAggAreas: 'true' })
    expect(own.store.value).toEqual({ startTime: '07:00:00', stopBufferRadius: '400' })
  })

  it('shares the census overlay\'s clip with another query, which applies it to its own stop buffers', async () => {
    const url = memorySource()
    const own = memorySource({ stopBufferRadius: '0' })
    const params = createScenarioParams(sharedKeysSource(own.source, url.source, COMPARISON_SHARED_KEYS))
    createScenarioParams(url.source).display.aggClipMode.value = 'buffer'
    await settle()
    expect(params.display.aggClipMode.value).toBe('queryArea')
    params.fetchSettings.stopBufferRadius.value = 400
    await settle()
    expect(params.display.aggClipMode.value).toBe('buffer')
  })

  // A comparison shares only COMPARISON_SHARED_KEYS with the URL, so a shared
  // setting read from any other key would differ between the two maps.
  it('reads display settings only from keys a comparison shares', () => {
    const { params, read } = recordingSetup()
    // Each setting falls back to a default, and reading it records its keys.
    // The read-only isAllDayMode derives from the time filters, which each
    // query keeps for itself. The census overlay's clip and its stops filter
    // also read whether the query has stop buffers.
    const ownStopBuffers: unknown[] = [params.display.aggClipMode, params.display.onlyWithStops]
    for (const setting of Object.values(params.display)) {
      if (!isReadonly(setting) && !ownStopBuffers.includes(setting)) {
        expect(setting.value).toBeDefined()
      }
    }
    expect(read.size).toBeGreaterThan(0)
    // The boundary search's layer belongs to the Query tab, which only the
    // page's own query has.
    const shared: readonly string[] = [...COMPARISON_SHARED_KEYS, 'geomLayer']
    expect([...read].filter(key => !shared.includes(key))).toEqual([])
  })

  // A run records its inputs' defaults in the query, which mustn't read as an
  // edit of the inputs
  it('reads the same input values before and after a run records them', async () => {
    const { store, params } = setup({ fvids: 'f-a:1', fvidsOnly: 'true' })
    const before = params.inputs.inputValues.value
    params.inputs.pinScenarioInputs()
    await settle()
    expect(Object.keys(store.value).length).toBeGreaterThan(2)
    expect(params.inputs.inputValues.value).toEqual(before)
  })

  // Save compares these keys with the loaded run's inputs, so an input read
  // from any other key could change without blocking the save.
  it('reads the inputs only from SCENARIO_INPUT_KEYS and the session\'s fetch mode', () => {
    const { params, read } = recordingSetup()
    for (const input of Object.values(params.inputs)) {
      if (isRef(input)) {
        expect(input.value).toBeDefined()
      }
    }
    expect(read.size).toBeGreaterThan(0)
    const known: readonly string[] = [...SCENARIO_INPUT_KEYS, 'fetchMode']
    expect([...read].filter(key => !known.includes(key))).toEqual([])
  })

  it('reads the census overlay settings only from keys a comparison shares', () => {
    const { params, read } = recordingSetup()
    const { showAggAreas, aggregateLayer } = params.fetchSettings
    for (const setting of [showAggAreas, aggregateLayer]) {
      expect(setting.value).toBeDefined()
    }
    expect(read.size).toBeGreaterThan(0)
    const shared: readonly string[] = COMPARISON_SHARED_KEYS
    expect([...read].filter(key => !shared.includes(key))).toEqual([])
  })
})
