// The Reports tab's view of hidden duplicate routes: each kept route's
// hidden duplicates as rows under it in the routes table, revealed from its
// menu, and the note above the stops tables (hiddenDuplicateStopsNote).

import { computed, ref, type ComputedRef, type Ref } from 'vue'
import { routeToRouteCsv } from '~~/src/tl'
import { hiddenDuplicateStopsNote, type HiddenDuplicateStopsNote, type ScenarioFilterResult } from '~~/src/scenario'

interface UseDuplicateRouteRowsDeps {
  scenarioFilterResult: Ref<ScenarioFilterResult | undefined>
  // The routes table's rows, which the duplicates go under.
  routeRows: Ref<Record<string, any>[]>
  // The aggregated stops table's rows, whose area names the note uses.
  areaRows: Ref<Record<string, any>[]>
}

export interface UseDuplicateRouteRowsReturn {
  // A route row's hidden duplicates as rows, once revealed, for the datagrid's
  // subRows. Each carries its match as `hidden_duplicate`.
  duplicateRows: (row: Record<string, any>) => Record<string, any>[] | undefined
  duplicateCount: (row: Record<string, any>) => number
  isRevealed: (routeId: number) => boolean
  // The menu action that reveals or hides a route's duplicates, when it has any.
  revealAction: (row: Record<string, any>) => { label: string, icon: string, run: () => void } | undefined
  hiddenDuplicateStopsNote: ComputedRef<HiddenDuplicateStopsNote | undefined>
}

export function useDuplicateRouteRows (deps: UseDuplicateRouteRowsDeps): UseDuplicateRouteRowsReturn {
  // Each route's hidden duplicates as rows, under the first of the routes they
  // were hidden behind that the table shows.
  const rowsByRoute = computed(() => {
    const result = deps.scenarioFilterResult.value
    const byRoute = new Map<number, Record<string, any>[]>()
    if (!result?.hiddenDuplicateRoutes.length) {
      return byRoute
    }
    const shown = new Set(deps.routeRows.value.map(row => row.id))
    for (const hidden of result.hiddenDuplicateRoutes) {
      const keptId = hidden.keptRouteIds.find(id => shown.has(id))
      if (keptId == null) {
        continue
      }
      const rows = byRoute.get(keptId) ?? []
      rows.push({ ...routeToRouteCsv(hidden.route, result.routeBufferGeographies?.get(hidden.route.id)), hidden_duplicate: hidden })
      byRoute.set(keptId, rows)
    }
    return byRoute
  })

  // The routes whose hidden duplicates are revealed under them.
  const revealed = ref(new Set<number>())
  function toggleRevealed (routeId: number) {
    const next = new Set(revealed.value)
    if (!next.delete(routeId)) {
      next.add(routeId)
    }
    revealed.value = next
  }
  const isRevealed = (routeId: number) => revealed.value.has(routeId)
  const duplicateCount = (row: Record<string, any>) => rowsByRoute.value.get(row.id)?.length ?? 0
  const duplicateRows = (row: Record<string, any>) => isRevealed(row.id) ? rowsByRoute.value.get(row.id) : undefined
  const revealAction = (row: Record<string, any>) => {
    if (duplicateCount(row) === 0) {
      return undefined
    }
    const shown = isRevealed(row.id)
    return {
      label: shown ? 'Hide duplicates' : 'Reveal duplicates',
      icon: shown ? 'eye-off' : 'eye',
      run: () => toggleRevealed(row.id),
    }
  }

  // What the hidden routes took from the stops, naming areas as the
  // aggregated table does.
  const stopsNote = computed(() => {
    const result = deps.scenarioFilterResult.value
    return result ? hiddenDuplicateStopsNote(result, new Map(deps.areaRows.value.map(row => [row.geoid, row.name]))) : undefined
  })

  return { duplicateRows, duplicateCount, isRevealed, revealAction, hiddenDuplicateStopsNote: stopsNote }
}
