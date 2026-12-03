import { describe, it, expect } from 'vitest'
import { computed, isReadonly } from 'vue'
import type { LocationQuery } from 'vue-router'
import { createScenarioDisplay, SCENARIO_DISPLAY_KEYS } from '../../app/composables/scenarioDisplay'

describe('createScenarioDisplay', () => {
  it('reads its settings only from SCENARIO_DISPLAY_KEYS', () => {
    // A comparison shares exactly these keys with the URL, so a setting read
    // from any other key would differ between the two maps.
    const read = new Set<string>()
    const query = computed(() => new Proxy({} as LocationQuery, {
      get: (_, key) => {
        if (typeof key === 'string') {
          read.add(key)
        }
        return undefined
      },
    }))
    const display = createScenarioDisplay({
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
    const shared: readonly string[] = SCENARIO_DISPLAY_KEYS
    expect([...read].filter(key => !shared.includes(key))).toEqual([])
  })
})
