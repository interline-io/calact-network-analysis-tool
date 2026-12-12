import { getFeedOnestopId } from '../../tl'
import type { ScenarioFilterResult } from '../scenario-filter'
import { routeLabel } from './transfers'

// The Reports tab's words for hidden duplicate routes (duplicate-routes.ts):
// what each one shares with the route kept in its place, and what hiding them
// took from the stops. Pure, so the wording is tested apart from the page.

/**
 * How many of a hidden duplicate's trips its kept route runs, to complete
 * "<duplicate> from <feed>, … <kept route>": "all 8 of its trips also run by".
 */
export function duplicateTripsLabel (c: { trips: number, matchedTrips: number }): string {
  if (c.trips > 0 && c.matchedTrips >= c.trips) {
    return `all ${c.trips} of its trips also run by`
  }
  return `${c.matchedTrips} of its ${c.trips} trips also run by`
}

// The notes above the stops tables.
export interface HiddenDuplicateStopsNote {
  // For the individual stops table: the stops left out, and the visits taken
  // from stops other routes also serve.
  stopsSummary: string
  // The stops left out, listed under that summary.
  removed: { id: number, name: string, stopId: string, feed: string, routes: string }[]
  // For the aggregated stops table: what the hidden routes took, and from
  // which areas.
  areasSummary: string
}

/**
 * What hidden duplicate routes took from the stops, in words: the stops only
 * they served, which left the results, and the visits they had at stops other
 * routes also serve. `areaNames` names areas by geoid as the aggregated table
 * does. Undefined when they took nothing.
 */
export function hiddenDuplicateStopsNote (
  result: Pick<ScenarioFilterResult, 'hiddenDuplicateRoutes' | 'hiddenDuplicateStops'>,
  areaNames: ReadonlyMap<string, string>,
): HiddenDuplicateStopsNote | undefined {
  const stops = result.hiddenDuplicateStops
  if (stops.length === 0) {
    return undefined
  }
  const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
  const visits = (xs: typeof stops) => xs.reduce((n, s) => n + s.visits, 0)
  const hiddenRoutes = new Map(result.hiddenDuplicateRoutes.map(d => [d.route.id, d.route]))
  const routeName = (id: number) => {
    const route = hiddenRoutes.get(id)
    return route ? `${route.agency_name} ${routeLabel(route)}` : String(id)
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
}
