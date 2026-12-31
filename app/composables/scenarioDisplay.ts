import { computed, type ComputedRef, type WritableComputedRef } from 'vue'
import {
  AGG_CLIP_MODE_OPTIONS,
  CHOROPLETH_DEFAULT_ELEMENT,
  type AggClipMode,
  type DataDisplayMode,
  type UnitSystem,
} from '~~/src/core'
import type { QuerySource } from './pendingQuery'
import type { ScenarioFetchSettings } from './scenarioFetchSettings'
import type { ScenarioFilters } from './scenarioFilters'

const AGG_CLIP_MODE_DEFAULT: AggClipMode = 'queryArea'

export interface ScenarioDisplay {
  showStopBuffer: WritableComputedRef<boolean>
  // Whether the scenario shows stops with a radius for the census overlay to
  // clip by
  hasStopBuffers: ComputedRef<boolean>
  // The part of each geography the census overlay draws: the whole query area
  // while the scenario has no stop buffers
  aggClipMode: WritableComputedRef<AggClipMode>
  choroplethElement: WritableComputedRef<string>
  shadeByDensity: WritableComputedRef<boolean>
  // Always off outside the stop buffers, where a geography without stops is
  // what the overlay is for
  onlyWithStops: WritableComputedRef<boolean>
  dataDisplayMode: WritableComputedRef<DataDisplayMode>
  hideUnmarked: WritableComputedRef<boolean>
  baseMap: WritableComputedRef<string>
  unitSystem: WritableComputedRef<UnitSystem>
  showBbox: WritableComputedRef<boolean>
  // The census layer the Query tab's boundary search offers
  geomLayer: WritableComputedRef<string>
  isAllDayMode: ComputedRef<boolean>
}

// How the map and reports display a scenario, kept in a query. The census
// overlay's clip also depends on whether the scenario has stop buffers.
export function createScenarioDisplay (
  source: QuerySource,
  fetched: Pick<ScenarioFetchSettings, 'stopBufferRadius'>,
  filters: Pick<ScenarioFilters, 'fixedRouteEnabled' | 'selectedRouteTypes'>,
): ScenarioDisplay {
  const { query, setQuery } = source

  const showStopBuffer = computed<boolean>({
    get: () => query.value.showStopBuffer?.toString() === 'true',
    set: (v) => { setQuery({ showStopBuffer: v ? 'true' : undefined }) }
  })

  const hasStopBuffers = computed(() =>
    fetched.stopBufferRadius.value > 0
    && filters.fixedRouteEnabled.value !== false
    && filters.selectedRouteTypes.value?.length !== 0)

  // The query keeps a choice that needs stop buffers while there are none, so
  // the choice returns with them.
  const aggClipMode = computed<AggClipMode>({
    get: () => {
      const picked = AGG_CLIP_MODE_OPTIONS.find(o => o.value === query.value.aggClip?.toString())
      return picked && (hasStopBuffers.value || !picked.needsStopBuffers) ? picked.value : AGG_CLIP_MODE_DEFAULT
    },
    set: (v) => { setQuery({ aggClip: v === AGG_CLIP_MODE_DEFAULT ? undefined : v }) }
  })

  const choroplethElement = computed<string>({
    get: () => query.value.choroplethElement?.toString() || CHOROPLETH_DEFAULT_ELEMENT,
    set: (v) => { setQuery({ choroplethElement: v === CHOROPLETH_DEFAULT_ELEMENT ? undefined : v }) }
  })

  // Default true; only the off state is persisted to the URL.
  const shadeByDensity = computed<boolean>({
    get: () => query.value.shadeByDensity !== 'false',
    set: (v) => { setQuery({ shadeByDensity: v ? undefined : 'false' }) }
  })

  const onlyWithStops = computed<boolean>({
    get: () => query.value.onlyWithStops === 'true' && aggClipMode.value !== 'outside',
    set: (v) => { setQuery({ onlyWithStops: v ? 'true' : undefined }) }
  })

  const dataDisplayMode = computed<DataDisplayMode>({
    get: () => (query.value.dataDisplayMode?.toString() || 'Transit mode') as DataDisplayMode,
    set: (v) => { setQuery({ dataDisplayMode: v === 'Transit mode' ? undefined : v }) }
  })

  // Default true; only the off state is persisted to the URL.
  const hideUnmarked = computed<boolean>({
    get: () => query.value.hideUnmarked?.toString() !== 'false',
    set: (v) => { setQuery({ hideUnmarked: v ? undefined : 'false' }) }
  })

  const baseMap = computed<string>({
    get: () => query.value.baseMap?.toString() || 'Streets',
    set: (v) => { setQuery({ baseMap: v === 'Streets' ? undefined : v }) }
  })

  const unitSystem = computed<UnitSystem>({
    get: () => query.value.unitSystem === 'eu' ? 'eu' : 'us',
    set: (v) => { setQuery({ unitSystem: v === 'us' ? undefined : v }) }
  })

  // Default true; only the off state is persisted to the URL.
  const showBbox = computed<boolean>({
    get: () => query.value.showBbox?.toString() !== 'false',
    set: (v) => { setQuery({ showBbox: v ? undefined : 'false' }) }
  })

  const geomLayer = computed<string>({
    get: () => query.value.geomLayer?.toString() || 'place',
    set: (v) => { setQuery({ geomLayer: v || undefined }) }
  })

  // Derived from filter state; read-only.
  const isAllDayMode = computed(() => !query.value.startTime && !query.value.endTime)

  return {
    showStopBuffer,
    hasStopBuffers,
    aggClipMode,
    choroplethElement,
    shadeByDensity,
    onlyWithStops,
    dataDisplayMode,
    hideUnmarked,
    baseMap,
    unitSystem,
    showBbox,
    geomLayer,
    isAllDayMode,
  }
}
