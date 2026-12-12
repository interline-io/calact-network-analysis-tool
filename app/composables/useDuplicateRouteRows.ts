// The Reports tab's view of the duplicate route collapse: each kept route's
// hidden duplicates as rows under it in the routes table, revealed from its
// menu, and what the hidden routes took from the stops, in words for the notes
// above the stops tables.

import { computed, ref, type ComputedRef, type Ref } from 'vue'
import { getFeedOnestopId, routeToRouteCsv } from '~~/src/tl'
import type { ScenarioFilterResult } from '~~/src/scenario'

interface UseDuplicateRouteRowsDeps {
  scenarioFilterResult: Ref<ScenarioFilterResult | undefined>
  // The routes table's rows, which the duplicates go under.
  routeRows: Ref<Record<string, any>[]>
  // The aggregated stops table's rows, whose area names the note uses.
  areaRows: Ref<Record<string, any>[]>
}

export interface CollapsedStopsNote {
  // For the individual stops table: the stops left out, and the visits taken
  // from stops other routes also serve.
  stopsSummary: string
  // The stops left out, listed under that summary.
  removed: { id: number, name: string, stopId: string, feed: string, routes: string }[]
  // For the aggregated stops table: what the hidden routes took, and from
  // which areas.
  areasSummary: string
}

export interface UseDuplicateRouteRowsReturn {
  // A route row's hidden duplicates as rows, once revealed, for the datagrid's
  // subRows. Each carries the collapse's match as `hidden_duplicate`.
  duplicateRows: (row: Record<string, any>) => Record<string, any>[] | undefined
  duplicateCount: (row: Record<string, any>) => number
  isRevealed: (routeId: number) => boolean
  // The menu action that reveals or hides a route's duplicates, when it has any.
  revealAction: (row: Record<string, any>) => { label: string, icon: string, run: () => void } | undefined
  collapsedStopsNote: ComputedRef<CollapsedStopsNote | undefined>
}

export function useDuplicateRouteRows (deps: UseDuplicateRouteRowsDeps): UseDuplicateRouteRowsReturn {
  // Each route's hidden duplicates as rows, under the first of the routes they
  // were hidden behind that the table shows.
  const rowsByRoute = computed(() => {
    const result = deps.scenarioFilterResult.value
    const byRoute = new Map<number, Record<string, any>[]>()
    if (!result?.collapsedRoutes.length) {
      return byRoute
    }
    const shown = new Set(deps.routeRows.value.map(row => row.id))
    for (const hidden of result.collapsedRoutes) {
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

  // The stops only hidden duplicate routes served, which left the results, and
  // the visits they had at stops other routes also serve.
  const collapsedStopsNote = computed((): CollapsedStopsNote | undefined => {
    const result = deps.scenarioFilterResult.value
    const stops = result?.collapsedStops ?? []
    if (stops.length === 0) {
      return undefined
    }
    const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
    const visits = (xs: typeof stops) => xs.reduce((n, s) => n + s.visits, 0)
    const hiddenRoutes = new Map(result!.collapsedRoutes.map(d => [d.route.id, d.route]))
    const routeName = (id: number) => {
      const route = hiddenRoutes.get(id)
      return route ? `${route.agency_name} ${route.route_short_name || route.route_long_name}` : String(id)
    }
    const removed = stops.filter(s => s.removed)
    const trimmed = stops.filter(s => !s.removed)
    const sentences: string[] = []
    if (removed.length > 0) {
      sentences.push(`${count(removed.length, 'stop', 'stops')} only hidden duplicate routes serve ${removed.length === 1 ? 'is' : 'are'} left out, with ${count(visits(removed), 'visit', 'visits')}.`)
    }
    if (trimmed.length > 0) {
      sentences.push(`${count(trimmed.length, 'stop', 'stops')} other routes also serve ${trimmed.length === 1 ? 'counts' : 'count'} ${count(visits(trimmed), 'visit', 'visits')} fewer without them.`)
    }
    // The areas as the aggregated table names them.
    const areaNames = new Map(deps.areaRows.value.map(row => [row.geoid, row.name]))
    const areas = new Map<string, string>()
    for (const area of stops.flatMap(s => s.areas ?? [])) {
      areas.set(area.geoid, areaNames.get(area.geoid) || area.name || area.geoid)
    }
    const taken = removed.length > 0
      ? `${count(removed.length, 'stop', 'stops')} and ${count(visits(stops), 'visit', 'visits')}`
      : count(visits(stops), 'visit', 'visits')
    return {
      stopsSummary: sentences.join(' '),
      areasSummary: areas.size > 0
        ? `Hidden duplicate routes take ${taken} out of ${[...areas.values()].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).join(', ')}.`
        : `Hidden duplicate routes take ${taken} out of these areas.`,
      removed: removed.map(s => ({
        id: s.stop.id,
        name: s.stop.stop_name || s.stop.stop_id,
        stopId: s.stop.stop_id,
        feed: getFeedOnestopId(s.stop),
        routes: [...new Set(s.routeIds.map(routeName))].join(', '),
      })),
    }
  })

  return { duplicateRows, duplicateCount, isRevealed, revealAction, collapsedStopsNote }
}
