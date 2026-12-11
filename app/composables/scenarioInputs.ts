import { computed, type WritableComputedRef } from 'vue'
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
  // fvids CSV — see parseFvids/serializeFvids for the encoding.
  fvids: WritableComputedRef<string>
  // Debug only, and never saved. Kept with the inputs because the hybrid
  // backend can answer with different data.
  fetchMode: WritableComputedRef<FetchMode>
  // Atomic commit of the "Dates & feed versions" modal's staged state —
  // setQuery is only race-safe within a single call, so the three params
  // must land in one navigation.
  applyDatesAndFvids: (v: { startDate: Date, endDate: Date, fvids: string }) => void
  // Writes the area and dates a run uses to the query, defaults included.
  pinScenarioInputs: () => void
}

// What data a scenario uses, kept in a query: its area, dates, census dataset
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

  const fvids = computed<string>({
    get: () => query.value.fvids?.toString() || '',
    set: (v) => { setQuery({ fvids: v || undefined }) }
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

  // Records the inputs a run uses in the query (see scenarioInputsToPin).
  function pinScenarioInputs () {
    setQuery(scenarioInputsToPin({
      geomSource: geomSource.value,
      bboxParam: query.value.bbox?.toString(),
      cannedBbox: cannedBbox.value,
      startDate: startDate.value,
      endDate: endDate.value,
      geoDatasetName: geoDatasetName.value,
    }))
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
    fvids,
    fetchMode,
    applyDatesAndFvids,
    pinScenarioInputs,
  }
}
