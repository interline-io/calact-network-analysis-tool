import { computed, type ComputedRef, type Ref, type WritableComputedRef } from 'vue'
import {
  choroplethDefaultElement,
  type AggClipMode,
  type DataDisplayMode,
  type UnitSystem,
} from '~~/src/core'
import type { QuerySource } from './pendingQuery'

export interface ScenarioDisplay {
  showStopBuffer: WritableComputedRef<boolean>
  choroplethElement: WritableComputedRef<string>
  shadeByDensity: WritableComputedRef<boolean>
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
// overlay's default element follows its clip mode, a fetch setting.
export function createScenarioDisplay (source: QuerySource, aggClipMode: Ref<AggClipMode>): ScenarioDisplay {
  const { query, setQuery } = source

  const showStopBuffer = computed<boolean>({
    get: () => query.value.showStopBuffer?.toString() === 'true',
    set: (v) => { setQuery({ showStopBuffer: v ? 'true' : undefined }) }
  })

  // The default follows the clip, so an explicit pick is always persisted,
  // even one that matches the current clip's default.
  const choroplethElement = computed<string>({
    get: () => query.value.choroplethElement?.toString() || choroplethDefaultElement(aggClipMode.value),
    set: (v) => { setQuery({ choroplethElement: v }) }
  })

  // Default true; only the off state is persisted to the URL.
  const shadeByDensity = computed<boolean>({
    get: () => query.value.shadeByDensity !== 'false',
    set: (v) => { setQuery({ shadeByDensity: v ? undefined : 'false' }) }
  })

  const onlyWithStops = computed<boolean>({
    get: () => query.value.onlyWithStops === 'true',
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
