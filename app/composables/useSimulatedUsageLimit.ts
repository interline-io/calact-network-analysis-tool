// The debug menu's simulated usage limit, for seeing what a user at their limit
// sees. Not kept across a reload, and off whenever the debug menu is.

import { computed, ref } from 'vue'

// 'before' refuses the check of a query's inputs, so no run starts. 'during'
// refuses a run's requests after its first few.
export type SimulatedUsageLimit = 'off' | 'before' | 'during'

const chosen = ref<SimulatedUsageLimit>('off')

export function useSimulatedUsageLimit () {
  const debugMenu = useDebugMenu()
  return computed<SimulatedUsageLimit>({
    get: () => debugMenu.value ? chosen.value : 'off',
    set: (v) => { chosen.value = v },
  })
}
