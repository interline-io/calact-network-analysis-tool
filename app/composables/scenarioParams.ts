import { createScenarioDisplay, type ScenarioDisplay } from './scenarioDisplay'
import { createScenarioFetchSettings, type ScenarioFetchSettings } from './scenarioFetchSettings'
import { createScenarioFilters, type ScenarioFilters } from './scenarioFilters'
import { createScenarioInputs, type ScenarioInputs } from './scenarioInputs'
import type { QuerySource } from './pendingQuery'

// One scenario's parameters, grouped by what a change does. Inputs choose the
// scenario's data, fetch settings choose what a run fetches from that data,
// and filters and display narrow and draw the results.
export interface ScenarioParams {
  inputs: ScenarioInputs
  fetchSettings: ScenarioFetchSettings
  filters: ScenarioFilters
  display: ScenarioDisplay
}

// The query keys a comparison shares with the page's query, so both maps
// display alike
export const COMPARISON_SHARED_KEYS = [
  'showAggAreas',
  'aggClip',
  'aggregateLayer',
  'showStopBuffer',
  'choroplethElement',
  'shadeByDensity',
  'onlyWithStops',
  'dataDisplayMode',
  'hideUnmarked',
  'baseMap',
  'unitSystem',
  'showBbox',
] as const

// A scenario's parameters, read from and written to one query.
export function createScenarioParams (source: QuerySource): ScenarioParams {
  const fetchSettings = createScenarioFetchSettings(source)
  const filters = createScenarioFilters(source, fetchSettings)
  return {
    inputs: createScenarioInputs(source),
    fetchSettings,
    filters,
    display: createScenarioDisplay(source, fetchSettings, filters),
  }
}
