// One scenario's data graph, built from its parameters: the query area, the
// config and filter the parameters describe, the run and refetches that load
// the data, and what the map and reports draw from the filtered result.

import { computed, onScopeDispose, shallowRef, type MaybeRefOrGetter, type Ref } from 'vue'
import { until } from '@vueuse/core'
import { useApolloClient, useQuery } from '@vue/apollo-composable'
import type { ScenarioParams } from './scenarioParams'
import { sameInputValues, type FetchMode, type ScenarioInputValues } from './scenarioInputs'
import { useSimulatedUsageLimit } from './useSimulatedUsageLimit'
import type { UploadedGeography } from './useUploadedGeography'
import { useQueryGeography } from './useQueryGeography'
import { useCensusGeographyLayers } from './useCensusGeographyLayers'
import { useFlexDisplayFeatures } from './useFlexDisplayFeatures'
import { useStopBufferFeatures } from './useStopBufferFeatures'
import { useChoroplethClassification } from './useChoroplethClassification'
import { useScenarioRun } from './useScenarioRun'
import { useBufferRefetch } from './useBufferRefetch'
import { useClusterRefetch } from './useClusterRefetch'
import { useStopCensusRefetch } from './useStopCensusRefetch'
import { useAggregateRefetch } from './useAggregateRefetch'
import {
  geographyLayerQuery,
  stopGeoAggregateCsv,
  routesById,
  parseFvids,
  fareCategoryLabels,
  formatFareAmount,
  type CensusDataset,
} from '~~/src/tl'
import {
  routeTypeNames,
  fmtDate,
  fmtTime,
  censusLayerLabels,
  censusApportionGeometry,
  apolloUsageLimit,
  SIMULATED_USAGE_LIMIT,
  censusApportionRatio,
  type FilterTag,
  type GraphQLClient,
  type UsageLimit,
} from '~~/src/core'
import {
  checkInputs,
  getSelectedDateRange,
  type InputCheck,
  type ScenarioConfig,
  type ScenarioData,
  type ScenarioFilter,
  type ScenarioFilterResult,
} from '~~/src/scenario'

interface UseScenarioDeps {
  scenarioParams: ScenarioParams
  fetchMode: MaybeRefOrGetter<FetchMode>
  // The file being uploaded on the Query tab, for the URL's scenario only
  upload?: Ref<UploadedGeography | null>
}

// A scenario: its query area, its run, and its results.
export function useScenario (deps: UseScenarioDeps) {
  const {
    choroplethElement,
    shadeByDensity,
    onlyWithStops,
    showStopBuffer,
    hideUnmarked,
    unitSystem,
  } = deps.scenarioParams.display
  const {
    bbox,
    startDate,
    endDate,
    geographyIds,
    geomSource,
    savedGeographies,
    geoDatasetName,
    tableDatasetName,
    fvids,
    fvidsOnly,
    inputValues,
    pinScenarioInputs,
  } = deps.scenarioParams.inputs
  const {
    includeFixedRoute,
    includeFlexAreas,
    includeCensus,
    detectDuplicateRoutes,
    stopBufferRadius,
    stopBufferLayer,
    clusterDistance,
    aggregateLayer,
    showAggAreas,
    aggClipMode,
  } = deps.scenarioParams.fetchSettings
  const {
    startTime,
    endTime,
    selectedRouteTypes,
    selectedAgencies,
    selectedWeekdays,
    selectedWeekdayMode,
    frequencyUnder,
    frequencyOver,
    stopVisitsUnder,
    stopVisitsOver,
    selectedFareCategories,
    fareMax,
    fareMin,
    clusterMaxTransferMinutes,
    hideDuplicateRoutes,
    flexServicesEnabled,
    flexAdvanceNotice,
    flexAreaTypesSelected,
    flexRiderEligibility,
    flexColorBy,
  } = deps.scenarioParams.filters

  // The loaded scenario data, replaced whole with each streamed batch.
  //
  // A shallowRef, since the data is huge: deep proxying would add tracking
  // overhead to every stop, route and departure read without enabling anything.
  const scenarioData = shallowRef<ScenarioData>()
  const scenarioFilterResult = shallowRef<ScenarioFilterResult | undefined>(undefined)

  /////////////////
  // Query area
  /////////////////

  // The query area from a saved or uploaded boundary, and the census
  // geographies it (or the Administrative boundaries mode) names. The geoid
  // check reads the census geographies, so it takes them lazily.
  const {
    savedGeographyAccess,
    savedGeographyLoading,
    savedSelectionRunnable,
    savedSelectionKind,
    accountHasSavedBoundaries,
    queryPolygon,
    queryGeographyIds,
    queryAreaName,
    queryGeographyMessages,
    savedGeographyLoads,
    rememberSavedGeography,
  } = useQueryGeography({
    geomSource,
    savedGeographies,
    geographyIds,
    geoDatasetName,
    censusGeographiesSelected: () => censusGeographiesSelected.value,
    upload: deps.upload,
  })
  const { censusGeographyLayerOptions, censusGeographiesSelected } = useCensusGeographyLayers(queryGeographyIds, geoDatasetName)

  /////////////////
  // Config and filter
  /////////////////

  const fvidsParsed = computed(() => parseFvids(fvids.value))

  // Map/Set don't survive the BFF JSON boundary — emit Record/array instead.
  const fvidsForConfig = computed(() => {
    const picks = fvidsParsed.value.picks
    const excluded = fvidsParsed.value.excluded
    return {
      feedVersionOverrides: picks.size > 0 ? Object.fromEntries(picks) : undefined,
      excludedFeeds: excluded.size > 0 ? [...excluded] : undefined,
    }
  })

  const scenarioConfig = computed((): ScenarioConfig => ({
    geoDatasetName: geoDatasetName.value,
    tableDatasetName: tableDatasetName.value,
    aggregateLayer: aggregateLayer.value,
    reportName: 'Transit Network Explorer',
    bbox: bbox.value,
    startDate: startDate.value,
    endDate: endDate.value,
    geographyIds: queryGeographyIds.value,
    // An uploaded or saved area, in place of the bbox and geographyIds
    polygon: queryPolygon.value,
    // Data loading toggles from Query tab > Advanced Settings
    includeFixedRoute: includeFixedRoute.value,
    includeFlexAreas: includeFlexAreas.value,
    includeCensus: includeCensus.value,
    detectDuplicateRoutes: detectDuplicateRoutes.value,
    includeIntersectionGeometry: showAggAreas.value && aggClipMode.value !== 'unclipped',
    // The census panel splits every geography inside and outside the stop
    // buffers, so the run always asks for the outside clip.
    includeOutsideClip: true,
    // Feed version picks from the Query-tab picker modal.
    feedVersionOverrides: fvidsForConfig.value.feedVersionOverrides,
    excludedFeeds: fvidsForConfig.value.excludedFeeds,
    exactFeedVersions: fvidsOnly.value,
    stopBufferRadius: stopBufferRadius.value,
    stopBufferLayer: stopBufferLayer.value,
    stopClusterDistance: clusterDistance.value,
  }))

  const scenarioFilter = computed((): ScenarioFilter => ({
    startTime: startTime.value,
    endTime: endTime.value,
    selectedRouteTypes: selectedRouteTypes.value,
    selectedWeekdays: selectedWeekdays.value,
    selectedWeekdayMode: selectedWeekdayMode.value,
    selectedAgencies: selectedAgencies.value,
    frequencyUnder: frequencyUnder.value,
    frequencyOver: frequencyOver.value,
    stopVisitsUnder: stopVisitsUnder.value,
    stopVisitsOver: stopVisitsOver.value,
    selectedFareCategories: selectedFareCategories.value,
    fareMax: fareMax.value,
    fareMin: fareMin.value,
    clusterMaxTransferMinutes: clusterMaxTransferMinutes.value,
    hideDuplicateRoutes: hideDuplicateRoutes.value,
  }))

  const selectedDateRange = computed(() => getSelectedDateRange(scenarioConfig.value))

  // Flex display features for the map and the Reports tab.
  const { flexDisplayFeatures, flexFeaturesForReport } = useFlexDisplayFeatures({
    scenarioData,
    scenarioFilterResult,
    startTime,
    endTime,
    flexServicesEnabled,
    flexAdvanceNotice,
    flexAreaTypesSelected,
    flexRiderEligibility,
    flexColorBy,
    hideUnmarked,
  })

  // Unique census geography IDs in the aggregate layer across marked stops.
  const aggregateGeoIds = computed((): number[] => {
    if (!scenarioFilterResult.value) { return [] }
    const ids = new Set<number>()
    for (const stop of scenarioFilterResult.value.stops) {
      if (!stop.marked) { continue }
      for (const geo of stop.census_geographies || []) {
        if (geo.layer_name === aggregateLayer.value) {
          ids.add(geo.id)
        }
      }
    }
    return [...ids]
  })

  const aggregateGeoCount = computed((): number => aggregateGeoIds.value.length)

  const aggregateLayerLabel = computed((): string => {
    const labels = censusLayerLabels[aggregateLayer.value]
    if (!labels) {
      return aggregateGeoCount.value === 1 ? 'area' : 'areas'
    }
    return aggregateGeoCount.value === 1 ? labels.singular : labels.plural
  })

  /////////////////
  // Choropleth aggregation overlay
  /////////////////

  // Geographies that still need a full outline for the choropleth: all of them
  // when unclipped, and otherwise those the clip doesn't reach or whose clipped
  // outline hasn't streamed in yet. Empty when the overlay is off.
  const choroplethGeoIds = computed((): number[] => {
    if (!showAggAreas.value) { return [] }
    const mode = aggClipMode.value
    const geos = scenarioFilterResult.value?.censusGeographies
    if (!geos) { return [] }
    return [...geos.values()]
      .filter(g => !censusApportionGeometry(g, mode))
      .map(g => g.id)
  })

  // Fetch geometry for the choropleth geographies
  const {
    result: choroplethGeoResult,
  } = useQuery<{ census_datasets: CensusDataset[] }>(
    geographyLayerQuery,
    () => ({
      dataset_name: geoDatasetName.value,
      geography_ids: choroplethGeoIds.value,
      include_geographies: true,
    }),
    () => ({
      enabled: choroplethGeoIds.value.length > 0,
    })
  )

  // The marked stops, which the census clip buffers, so coverage tracks the
  // filter rather than the whole query area.
  const markedStopIds = computed((): number[] =>
    (scenarioFilterResult.value?.stops || []).filter(s => s.marked).map(s => s.id))

  // Every geography's aggregation row, before the clip filter below. The census
  // panel reads these, so a selection survives a switch to a clip that doesn't
  // reach the geography.
  const aggregateRows = computed(() => {
    if (!showAggAreas.value || !scenarioFilterResult.value) {
      return []
    }
    const markedStops = scenarioFilterResult.value.stops.filter(s => s.marked)
    return stopGeoAggregateCsv(
      markedStops,
      aggregateLayer.value,
      routesById(scenarioFilterResult.value.routes),
      scenarioFilterResult.value.censusGeographies,
      { onlyWithStops: onlyWithStops.value },
    )
  })

  const choroplethAggregateData = computed(() => {
    // A clipped mode measures nothing for a geography the clip doesn't reach, so
    // drop it rather than paint an empty polygon at zero. Filtered here so the
    // legend's breaks aren't skewed by a pile of zeroes either. Rows with no
    // census entry are stop-derived and unaffected.
    const mode = aggClipMode.value
    const geos = scenarioFilterResult.value?.censusGeographies
    return aggregateRows.value.filter((r) => {
      const geo = geos?.get(r.geoid)
      return !geo || censusApportionRatio(geo, mode) > 0
    })
  })

  const { stopBufferFeatures } = useStopBufferFeatures({ scenarioFilterResult, showStopBuffer, stopBufferRadius })

  const { choroplethClassification, choroplethFeatures } = useChoroplethClassification({
    choroplethAggregateData,
    censusGeographies: computed(() => scenarioFilterResult.value?.censusGeographies),
    choroplethGeoResult,
    showAggAreas,
    aggClipMode,
    choroplethElement,
    shadeByDensity,
    unitSystem,
  })

  /////////////////
  // Run and refetches
  /////////////////

  // The scenario run lifecycle owns the loading/progress state, the streaming
  // fetch, and the shared receiver that the refetch composables reuse.
  const run = useScenarioRun({
    scenarioData,
    scenarioFilterResult,
    scenarioConfig,
    scenarioFilter,
    fetchMode: deps.fetchMode,
    pinScenarioInputs,
  })

  // Whether the loaded data came from a run of the query's current inputs that
  // had no failures
  const inputsMatchRun = computed(() => !!run.runInputs.value && sameInputValues(run.runInputs.value, inputValues.value))

  // The state each refetch shares with the run.
  const refetchDeps = {
    scenarioReceiver: run.scenarioReceiver,
    runConfig: run.runConfig,
    scenarioData,
    scenarioConfig,
    loadingProgress: run.loadingProgress,
    showLoadingModal: run.showLoadingModal,
    error: run.error,
    requestErrors: run.requestErrors,
    failed: run.failed,
    phasePlan: run.phasePlan,
    phaseFractions: run.phaseFractions,
    refetchInFlight: run.refetchInFlight,
    runInFlight: run.runInFlight,
    fetchMode: deps.fetchMode,
  }

  // Debounced standalone recomputes that stream into the same receiver without
  // re-running the whole scenario.
  useBufferRefetch(refetchDeps)

  // recompute clusters when the distance changes, reusing the same receiver.
  useClusterRefetch(refetchDeps)

  // reload each stop's census geography when the Aggregate-by layer changes —
  // the phase fetches one layer, so the previous one's entries no longer match.
  useStopCensusRefetch(refetchDeps)

  // recompute census values when the Aggregate-by layer, the stop buffer radius
  // or the marked stops change, reusing the same receiver.
  const { reset: resetCensusClip } = useAggregateRefetch({ ...refetchDeps, markedStopIds })

  /////////////////
  // Filter tags
  /////////////////

  const filterTags = computed((): FilterTag[] => {
    const tags: FilterTag[] = []

    // route types
    const selectedRtypes = scenarioFilter.value.selectedRouteTypes
    if (selectedRtypes == null || selectedRtypes.length === 0 || selectedRtypes.length === routeTypeNames.size) {
      tags.push({ label: 'Route Type', value: 'All', active: false })
    } else {
      for (const rt of selectedRtypes) {
        const name = toTitleCase(routeTypeNames.get(rt) || '')
        if (name) {
          tags.push({ label: 'Route Type', value: name, active: true })
        }
      }
    }

    // date range
    const sd = startDate.value
    const ed = endDate.value
    const sameMonthYear = fmtDate(sd, 'MMM yyyy') === fmtDate(ed, 'MMM yyyy')
    if (sameMonthYear) {
      tags.push({ label: 'Dates', value: `${fmtDate(sd, 'dd')} – ${fmtDate(ed, 'dd MMM, yyyy')}`, active: true })
    } else {
      tags.push({ label: 'Dates', value: `${fmtDate(sd, 'dd MMM, yyyy')} – ${fmtDate(ed, 'dd MMM, yyyy')}`, active: true })
    }

    // days of week
    const days = scenarioFilter.value.selectedWeekdays
    const dowMode = scenarioFilter.value.selectedWeekdayMode
    if (days == null || days.length === 0) {
      tags.push({ label: 'Days of Week', value: 'All', active: false })
    } else {
      const modePrefix = dowMode === 'All' ? 'All of ' : 'Any of '
      tags.push({ label: 'Days of Week', value: modePrefix + days.map(val => toTitleCase(val)).join(', '), active: true })
    }

    // time of day
    const stime = fmtTime(scenarioFilter.value.startTime, 'p')
    const etime = fmtTime(scenarioFilter.value.endTime, 'p')
    if (stime && etime && stime !== etime) {
      tags.push({ label: 'Time of Day', value: `${stime} – ${etime}`, active: true })
    } else if (stime && !etime) {
      tags.push({ label: 'Time of Day', value: `After ${stime}`, active: true })
    } else if (etime && !stime) {
      tags.push({ label: 'Time of Day', value: `Before ${etime}`, active: true })
    } else {
      tags.push({ label: 'Time of Day', value: 'All', active: false })
    }

    // route frequency and stop visits thresholds. The "Over" filters are the
    // panel's ">" rows and the "Under" filters its "≦" rows, so Over is the
    // range minimum and Under the maximum.
    tags.push(rangeTag('Route frequency', scenarioFilter.value.frequencyOver, scenarioFilter.value.frequencyUnder, 'min', '≥'))
    tags.push(rangeTag('Stop visits', scenarioFilter.value.stopVisitsOver, scenarioFilter.value.stopVisitsUnder, 'visits', '>'))

    // fare categories
    const fareCategories = scenarioFilter.value.selectedFareCategories
    if (fareCategories == null) {
      tags.push({ label: 'Fares', value: 'All', active: false })
    } else {
      const value = fareCategories.length === 0 ? 'None' : fareCategories.map(c => fareCategoryLabels[c]).join(', ')
      tags.push({ label: 'Fares', value, active: true })
    }
    tags.push(fareAmountTag(scenarioFilter.value.fareMin, scenarioFilter.value.fareMax))

    // duplicate routes (hidden by default, so "Shown" is the active state;
    // "Not compared" when the query skips detecting them)
    if (scenarioConfig.value.detectDuplicateRoutes === false) {
      tags.push({ label: 'Duplicate Routes', value: 'Not compared', active: true })
    } else if (scenarioFilter.value.hideDuplicateRoutes === false) {
      tags.push({ label: 'Duplicate Routes', value: 'Shown', active: true })
    } else {
      tags.push({ label: 'Duplicate Routes', value: 'Hidden', active: false })
    }

    // agencies
    const agencies = scenarioFilter.value.selectedAgencies
    if (agencies == null || agencies.length === 0) {
      tags.push({ label: 'Agencies', value: 'All', active: false })
    } else {
      for (const agency of agencies) {
        tags.push({ label: 'Agency', value: agency, active: true })
      }
    }

    return tags
  })

  const { resolveClient } = useApolloClient()
  const simulatedLimit = useSimulatedUsageLimit()

  // The query's preflight: why it can't run as it is. Inputs that change
  // during the check are checked again, so the result holds for the inputs as
  // they stand when it resolves.
  async function preflight (): Promise<InputCheck> {
    let checked: ScenarioInputValues
    let check: InputCheck
    do {
      checked = inputValues.value
      check = await checkQuery()
    } while (!sameInputValues(checked, inputValues.value))
    return check
  }

  // Why the query can't run as it is, once its area has loaded: an area it
  // can't use, or what checkInputs finds
  async function checkQuery (): Promise<InputCheck> {
    await until(savedGeographyLoading).toBe(false)
    if (geomSource.value === 'custom' && !queryPolygon.value && queryGeographyIds.value.length === 0) {
      const areaProblems = [...new Set(queryGeographyMessages.value.filter(m => m.variant === 'danger').map(m => m.text))]
      return { problems: areaProblems.length > 0 ? areaProblems : ['The query\'s area is an uploaded file that wasn\'t saved.'] }
    }
    // Checks go through Apollo, to the fetch mode's backend
    let usageLimit: UsageLimit | undefined
    const client: GraphQLClient = {
      query: async (query, variables) => {
        try {
          if (simulatedLimit.value === 'before') {
            const { status, body } = SIMULATED_USAGE_LIMIT
            throw Object.assign(new Error('Simulated usage limit'), { statusCode: status, result: body })
          }
          return await resolveClient().query({ query, variables, fetchPolicy: 'no-cache' })
        } catch (e) {
          usageLimit = apolloUsageLimit(e)
          throw e
        }
      },
    }
    const check = await checkInputs(scenarioConfig.value, client)
    return 'error' in check ? { ...check, usageLimit } : check
  }

  // Counts clears, so a run still being checked knows it was cleared
  let clears = 0

  // Runs the scenario once its inputs pass preflight, calling onStart as the
  // run starts. Returns why it can't run, or no problems when it ran or was
  // cleared first.
  async function runQuery (successToast: string, onStart?: () => void): Promise<InputCheck> {
    const cleared = clears
    const check = await preflight()
    if (clears !== cleared) {
      return { problems: [] }
    }
    if ('error' in check || check.problems.length > 0) {
      return check
    }
    onStart?.()
    await run.runQuery(successToast)
    return { problems: [] }
  }

  // Stops the run and its refetches, drops the loaded data and its filtered
  // result, and resets the census clip for the next run.
  function clear () {
    clears++
    run.cancel()
    scenarioData.value = undefined
    scenarioFilterResult.value = undefined
    resetCensusClip()
  }

  // A run still being checked mustn't start once its page is gone
  onScopeDispose(() => { clears++ })

  return {
    scenarioData,
    scenarioFilterResult,
    scenarioConfig,
    inputsMatchRun,
    // The inputs the loaded run used, pinned: its start date and feed
    // versions among them. Undefined until a run has loaded.
    runInputs: run.runInputs,
    selectedDateRange,
    // Query area
    savedGeographyAccess,
    savedGeographyLoading,
    savedSelectionRunnable,
    savedSelectionKind,
    accountHasSavedBoundaries,
    queryPolygon,
    queryGeographyIds,
    queryAreaName,
    queryGeographyMessages,
    savedGeographyLoads,
    rememberSavedGeography,
    censusGeographyLayerOptions,
    censusGeographiesSelected,
    // What the map and reports draw
    flexDisplayFeatures,
    flexFeaturesForReport,
    aggregateGeoCount,
    aggregateLayerLabel,
    aggregateRows,
    choroplethAggregateData,
    stopBufferFeatures,
    choroplethClassification,
    choroplethFeatures,
    filterTags,
    // Run state, under useScenarioRun's names
    loadingData: run.loadingData,
    loadingProgress: run.loadingProgress,
    showLoadingModal: run.showLoadingModal,
    error: run.error,
    requestErrors: run.requestErrors,
    failed: run.failed,
    phasePlan: run.phasePlan,
    phaseFractions: run.phaseFractions,
    stopDepartureCount: run.stopDepartureCount,
    refetchInFlight: run.refetchInFlight,
    runInFlight: run.runInFlight,
    preflight,
    runQuery,
    clear,
  }
}

// Tag for a min/max threshold pair; inactive "All" when neither is set.
//
// The caller passes the lower-bound operator because the filters differ:
// routeMarked rejects a route only below the bound, so frequency admits
// equality (≥), while the stop-visits gate is strictly greater (>). An equal
// pair still shows both operators rather than "N unit", since it is an exact
// match under ≥ but matches nothing under >.
function rangeTag (label: string, min: number | undefined, max: number | undefined, unit: string, minOp: '≥' | '>'): FilterTag {
  if (min != null && max != null) {
    return { label, value: `${minOp}${min}, ≤${max} ${unit}`, active: true }
  }
  if (min != null) {
    return { label, value: `${minOp}${min} ${unit}`, active: true }
  }
  if (max != null) {
    return { label, value: `≤${max} ${unit}`, active: true }
  }
  return { label, value: 'All', active: false }
}

// "$1.00 to $2.50", "At most $2.50", or "At least $1.00".
function fareAmountTag (min: number | undefined, max: number | undefined): FilterTag {
  const label = 'Fare amount'
  if (min != null && max != null) {
    return { label, value: `${formatFareAmount(min)} to ${formatFareAmount(max)}`, active: true }
  }
  if (max != null) {
    return { label, value: `At most ${formatFareAmount(max)}`, active: true }
  }
  if (min != null) {
    return { label, value: `At least ${formatFareAmount(min)}`, active: true }
  }
  return { label, value: 'All', active: false }
}

function toTitleCase (str: string): string {
  return str.replace(
    /\w\S*/g,
    text => text.charAt(0).toUpperCase() + text.substring(1).toLowerCase()
  )
}
