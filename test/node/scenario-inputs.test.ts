import { describe, it, expect } from 'vitest'
import { computed, isRef } from 'vue'
import type { LocationQuery } from 'vue-router'
import { memoryQuery, querySource } from '../../app/composables/pendingQuery'
import { createScenarioInputs, SCENARIO_INPUT_KEYS } from '../../app/composables/scenarioInputs'

// Lets pending writes reach their store.
function settle () {
  return new Promise(resolve => setTimeout(resolve, 0))
}

describe('createScenarioInputs', () => {
  it('reads its inputs only from SCENARIO_INPUT_KEYS and the session\'s fetch mode', () => {
    // Save compares these keys with those a run started with, so an input
    // read from any other key could change without blocking the save.
    const read = new Set<string>()
    const query = computed(() => new Proxy({} as LocationQuery, {
      get: (_, key) => {
        if (typeof key === 'string') {
          read.add(key)
        }
        return undefined
      },
    }))
    const inputs = createScenarioInputs({
      query,
      setQuery: async () => {},
      getArrayParam: (key) => {
        read.add(key)
        return undefined
      },
      setArrayParam: () => {},
    })
    for (const input of Object.values(inputs)) {
      if (isRef(input)) {
        expect(input.value).toBeDefined()
      }
    }
    expect(read.size).toBeGreaterThan(0)
    const known: readonly string[] = [...SCENARIO_INPUT_KEYS, 'fetchMode']
    expect([...read].filter(key => !known.includes(key))).toEqual([])
  })

  it('returns the input values the query holds once a run\'s pin lands', async () => {
    // Save compares the values a run started with to the query's, so the two
    // have to agree as soon as the run's own write lands.
    const { pending } = memoryQuery({ geomSource: 'bbox', fvids: 'f-c20-trimet:83', fvidsOnly: 'true' })
    const inputs = createScenarioInputs(querySource(pending))
    const pinned = inputs.pinScenarioInputs()
    await settle()
    expect(inputs.inputValues.value).toEqual(pinned)
    expect(pinned).toMatchObject({ example: 'downtown-portland', fvidsOnly: 'true' })
  })
})
