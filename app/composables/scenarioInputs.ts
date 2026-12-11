import { computed, type ComputedRef, type WritableComputedRef } from 'vue'
import {
  asDateString,
  bboxString,
  cannedBboxes,
  defaultEndDate,
  defaultStartDate,
  parseBbox,
  parseDate,
  SCENARIO_DEFAULTS,
  type Bbox,
} from '~~/src/core'
import type { QuerySource } from './pendingQuery'
import { scenarioInputsToPin } from './scenarioInputsToPin'

// Where a run's GraphQL requests come from: the BFF, or the browser. In
// 'hybrid' mode every GraphQL request the browser sends, Apollo's included,
// goes to the hybrid backend.
export type FetchMode = 'bff' | 'direct' | 'hybrid'

// Reads the fetchMode query parameter: 'bff' when it's absent or unknown.
export function parseFetchMode (v: string | undefined): FetchMode {
  return v === 'direct' || v === 'hybrid' ? v : 'bff'
}

// The API proxy backend that answers a fetch mode's GraphQL requests.
export function fetchModeBackend (mode: FetchMode): 'default' | 'hybrid' {
  return mode === 'hybrid' ? 'hybrid' : 'default'
}

// The URL keys a scenario's inputs keep in a query. The debug menu's fetch mode
// is an input too, but belongs to the session rather than the query.
export const SCENARIO_INPUT_KEYS = [
  'example',
  'bbox',
  'geomSource',
  'geographyIds',
  'savedGeographies',
  'startDate',
  'endDate',
  'geoDatasetName',
  'tableDatasetName',
  'fvids',
  'fvidsOnly',
] as const

// The inputs' values in a query, by URL key
export type ScenarioInputValues = Partial<Record<typeof SCENARIO_INPUT_KEYS[number], string>>

// Whether two queries hold the same input values
export function sameInputValues (a: ScenarioInputValues, b: ScenarioInputValues): boolean {
  return SCENARIO_INPUT_KEYS.every(key => a[key] === b[key])
}

export interface ScenarioInputs {
  bbox: WritableComputedRef<Bbox>
  cannedBbox: WritableComputedRef<string>
  startDate: WritableComputedRef<Date>
  endDate: WritableComputedRef<Date>
  geographyIds: WritableComputedRef<number[]>
  geomSource: WritableComputedRef<string>
  // The saved boundaries (IWA asset ids) the 'custom' geomSource combines into
  // one area; none means an uploaded file
  savedGeographies: WritableComputedRef<string[]>
  geoDatasetName: WritableComputedRef<string>
  // The ACS dataset the census values come from
  tableDatasetName: WritableComputedRef<string>
  // fvids CSV — see parseFvids/serializeFvids for the encoding.
  fvids: WritableComputedRef<string>
  // Whether fvids lists every feed version a run uses: a saved query's frozen
  // set, which only an explicit unfreeze clears
  fvidsOnly: WritableComputedRef<boolean>
  // Debug only, and never saved. Kept with the inputs because the hybrid
  // backend can answer with different data.
  fetchMode: WritableComputedRef<FetchMode>
  // Atomic commit of the "Dates & feed versions" modal's staged state —
  // setQuery is only race-safe within a single call, so the three params
  // must land in one navigation.
  applyDatesAndFvids: (v: { startDate: Date, endDate: Date, fvids: string }) => void
  // The inputs' values in the query
  inputValues: ComputedRef<ScenarioInputValues>
  // Writes the inputs a run uses to the query, defaults included, and returns
  // their values as written.
  pinScenarioInputs: () => ScenarioInputValues
}

// What data a scenario uses, kept in a query: its area, dates, census datasets
// and feed versions. A change makes a different scenario.
export function createScenarioInputs (source: QuerySource): ScenarioInputs {
  const { query, setQuery, getArrayParam } = source

  const cannedBbox = computed<string>({
    get: () => query.value.example?.toString() || 'downtown-portland',
    // Clear explicit bbox so the canned bbox value takes effect.
    set: (v) => { setQuery({ example: v || undefined, bbox: undefined }) }
  })

  const bbox = computed<Bbox>({
    get: () => {
      const defaultBbox = cannedBboxes[cannedBbox.value as keyof typeof cannedBboxes]?.bboxString || ''
      return parseBbox(query.value.bbox?.toString() ?? defaultBbox)
    },
    set: (v) => { setQuery({ bbox: bboxString(v) }) }
  })

  const startDate = computed<Date>({
    get: () => parseDate(query.value.startDate?.toString()) || defaultStartDate(),
    set: (v) => { setQuery({ startDate: asDateString(v) }) }
  })

  const endDate = computed<Date>({
    get: () => parseDate(query.value.endDate?.toString()) || defaultEndDate(startDate.value),
    set: (v) => { setQuery({ endDate: asDateString(v) }) }
  })

  const geographyIds = computed<number[]>({
    get: () => getArrayParam('geographyIds')?.map(s => Number.parseInt(s)) || [],
    set: (v) => { setQuery({ geographyIds: v.length > 0 ? v.map(String).join(',') : undefined }) }
  })

  const geomSource = computed<string>({
    get: () => query.value.geomSource?.toString() || 'bbox',
    set: (v) => { setQuery({ geomSource: v }) }
  })

  const savedGeographies = computed<string[]>({
    get: () => getArrayParam('savedGeographies') || [],
    set: (v) => { setQuery({ savedGeographies: v.length > 0 ? v.join(',') : undefined }) }
  })

  const geoDatasetName = computed<string>({
    get: () => query.value.geoDatasetName?.toString() || SCENARIO_DEFAULTS.geoDatasetName,
    // Written even when it's the default, as a run records it (see scenarioInputsToPin).
    set: (v) => { setQuery({ geoDatasetName: v }) }
  })

  const tableDatasetName = computed<string>({
    get: () => query.value.tableDatasetName?.toString() || SCENARIO_DEFAULTS.tableDatasetName,
    // Written even when it's the default, as a run records it (see scenarioInputsToPin).
    set: (v) => { setQuery({ tableDatasetName: v }) }
  })

  const fvids = computed<string>({
    get: () => query.value.fvids?.toString() || '',
    set: (v) => { setQuery({ fvids: v || undefined }) }
  })

  const fvidsOnly = computed<boolean>({
    get: () => query.value.fvidsOnly?.toString() === 'true',
    set: (v) => { setQuery({ fvidsOnly: v ? 'true' : undefined }) }
  })

  const fetchMode = computed<FetchMode>({
    get: () => parseFetchMode(query.value.fetchMode?.toString()),
    set: (v) => { setQuery({ fetchMode: v === 'bff' ? undefined : v }) }
  })

  function applyDatesAndFvids (v: { startDate: Date, endDate: Date, fvids: string }) {
    setQuery({
      startDate: asDateString(v.startDate),
      endDate: asDateString(v.endDate),
      fvids: v.fvids || undefined,
    })
  }

  const inputValues = computed((): ScenarioInputValues => {
    const values: ScenarioInputValues = {}
    for (const key of SCENARIO_INPUT_KEYS) {
      const v = query.value[key]?.toString()
      if (v !== undefined) {
        values[key] = v
      }
    }
    return values
  })

  // Records the inputs a run uses in the query (see scenarioInputsToPin). The
  // write lands with the next navigation, so the values it returns are the
  // query's with the pin applied.
  function pinScenarioInputs (): ScenarioInputValues {
    const pin = scenarioInputsToPin({
      geomSource: geomSource.value,
      bboxParam: query.value.bbox?.toString(),
      cannedBbox: cannedBbox.value,
      startDate: startDate.value,
      endDate: endDate.value,
      geoDatasetName: geoDatasetName.value,
      tableDatasetName: tableDatasetName.value,
    })
    setQuery(pin)
    return { ...inputValues.value, ...pin }
  }

  return {
    bbox,
    cannedBbox,
    startDate,
    endDate,
    geographyIds,
    geomSource,
    savedGeographies,
    geoDatasetName,
    tableDatasetName,
    fvids,
    fvidsOnly,
    fetchMode,
    applyDatesAndFvids,
    inputValues,
    pinScenarioInputs,
  }
}
