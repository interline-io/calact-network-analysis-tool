import { describe, it, expect } from 'vitest'
import { computed, isReadonly } from 'vue'
import type { LocationQuery } from 'vue-router'
import { COMPARISON_SHARED_KEYS, createScenarioParams } from '../../app/composables/scenarioParams'

describe('createScenarioDisplay', () => {
  it('reads its settings only from keys a comparison shares', () => {
    // A comparison shares these keys with the URL, so a setting read from any
    // other key would differ between the two maps. The boundary search's
    // layer is the exception: it belongs to the Query tab, which only the
    // page's own query has.
    const read = new Set<string>()
    const query = computed(() => new Proxy({} as LocationQuery, {
      get: (_, key) => {
        if (typeof key === 'string') {
          read.add(key)
        }
        return undefined
      },
    }))
    const { display } = createScenarioParams({
      query,
      setQuery: async () => {},
      getArrayParam: () => undefined,
      setArrayParam: () => {},
    })
    // Each setting falls back to a default, and reading it records its keys.
    // The read-only isAllDayMode derives from the time filters, which each
    // query keeps for itself.
    for (const setting of Object.values(display)) {
      if (!isReadonly(setting)) {
        expect(setting.value).toBeDefined()
      }
    }
    expect(read.size).toBeGreaterThan(0)
    const shared: readonly string[] = [...COMPARISON_SHARED_KEYS, 'geomLayer']
    expect([...read].filter(key => !shared.includes(key))).toEqual([])
  })
})
