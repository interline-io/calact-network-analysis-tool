import type { LocationQuery } from 'vue-router'
import { createScenarioDisplay, SCENARIO_DISPLAY_KEYS, type ScenarioDisplay } from './scenarioDisplay'
import { createScenarioFilters, SCENARIO_FILTER_KEYS, type ScenarioFilters } from './scenarioFilters'
import { createScenarioInputs, SCENARIO_INPUT_KEYS, type ScenarioInputs } from './scenarioInputs'
import type { QuerySource, QueryValue } from './pendingQuery'

// One scenario's parameters: what it fetches, how it filters the results, and
// how it displays them.
export interface ScenarioParams {
  inputs: ScenarioInputs
  filters: ScenarioFilters
  display: ScenarioDisplay
}

// A scenario's parameters, read from and written to one query.
export function createScenarioParams (source: QuerySource): ScenarioParams {
  return {
    inputs: createScenarioInputs(source),
    filters: createScenarioFilters(source),
    display: createScenarioDisplay(source),
  }
}

// The query keys that hold a scenario's parameters. The page keeps its own
// keys beside them, such as the Transfer Analyst's and the open report's.
export const SCENARIO_QUERY_KEYS: readonly string[] = [
  ...SCENARIO_INPUT_KEYS,
  ...SCENARIO_FILTER_KEYS,
  ...SCENARIO_DISPLAY_KEYS,
]

// A query's scenario parameters, as strings: what a saved query keeps, and
// what a comparison runs. The page's own keys, and keys nothing reads any
// more, are left out.
export function pickScenarioQuery (query: LocationQuery | Record<string, string | string[]>): Record<string, string> {
  const picked: Record<string, string> = {}
  for (const key of SCENARIO_QUERY_KEYS) {
    const value = query[key]
    if (value == null) {
      continue
    }
    // A key repeated in a link reads as an array, which the parameters read
    // as one comma-separated list
    picked[key] = Array.isArray(value) ? value.filter(v => v != null).join(',') : value
  }
  return picked
}

// The keys that say where a query runs, by its kind of area (geomSource). A
// query keeps the others in the URL, so switching back finds them again.
const AREA_KEYS: Record<string, readonly string[]> = {
  bbox: ['example', 'bbox'],
  mapExtent: ['example', 'bbox'],
  adminBoundary: ['geographyIds', 'geomLayer'],
  custom: ['savedGeographies'],
}
const ALL_AREA_KEYS = new Set(Object.values(AREA_KEYS).flat())

// What a saved query keeps of a query: its scenario parameters, with its kind
// of area written out and without the area keys that kind doesn't use.
export function savedScenarioQuery (query: LocationQuery | Record<string, string | string[]>): Record<string, string> {
  const picked = pickScenarioQuery(query)
  const geomSource = picked.geomSource || 'bbox'
  const used = AREA_KEYS[geomSource] ?? []
  const saved: Record<string, string> = { geomSource }
  for (const [key, value] of Object.entries(picked)) {
    if (!ALL_AREA_KEYS.has(key) || used.includes(key)) {
      saved[key] = value
    }
  }
  return saved
}

// Replaces a query's scenario parameters with another query's, in one write.
// A key the other query doesn't have goes back to its default. The page's own
// keys are left alone.
export function applyScenarioQuery (source: QuerySource, query: Record<string, string>): Promise<void> {
  const params: Record<string, QueryValue> = {}
  for (const key of SCENARIO_QUERY_KEYS) {
    params[key] = query[key] ?? null
  }
  return source.setQuery(params)
}
