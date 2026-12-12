<template>
  <div class="cal-report">
    <div class="cal-report-title-row">
      <cal-title :title="reportHeading">
        {{ reportHeading }}
      </cal-title>
      <!-- Hidden on the Transfer Analyst, which has its own downloads; the
           scenario's features say nothing of transfers. -->
      <cal-geojson-download
        v-if="!isTransfers"
        :data="downloadFeatures"
        variant="primary"
      />
    </div>

    <div class="cal-report-header block">
      <div class="cal-report-filter-tags mb-4">
        <span
          v-for="tag of filterTags"
          :key="tag.label + tag.value"
          class="tag is-medium"
          :class="tag.active ? 'is-primary' : 'is-light'"
        >
          {{ tag.label }}: {{ tag.value }}
        </span>
      </div>

      <cat-tabs v-model="activeReportTab" type="boxed">
        <cat-tab-item v-if="fixedRouteEnabled" value="routes" label="Routes" />
        <cat-tab-item v-if="fixedRouteEnabled" value="stops" label="Stops (Individual)" />
        <cat-tab-item v-if="fixedRouteEnabled && hasAggregateLayer" value="stops-aggregated" label="Stops (Aggregated)" />
        <cat-tab-item v-if="fixedRouteEnabled && hasClusterData" value="stop-clusters" label="Stop Clusters" />
        <cat-tab-item v-if="fixedRouteEnabled" value="agencies" label="Agencies" />
        <cat-tab-item v-if="hasFlexData" value="flex" label="Flex Areas" />
        <cat-tab-item v-if="fixedRouteEnabled && $slots.transfers" value="transfers" label="Transfer Analyst" />
      </cat-tabs>
    </div>

    <!-- Aggregation layer selector for aggregated tab -->
    <div v-if="activeReportTab === 'stops-aggregated'" class="mb-4 is-flex is-align-items-center" style="gap: 0.5rem">
      <span class="has-text-weight-semibold">Aggregate by:</span>
      <cat-select v-model="aggregateLayer" style="width: auto">
        <option
          v-for="option of censusGeographyLayerOptions"
          :key="option.value"
          :value="option.value"
          :disabled="layerNeedsNoRadius(option.value, stopBufferRadius)"
        >
          {{ option.label }}{{ layerNeedsNoRadius(option.value, stopBufferRadius) ? ' (needs radius = 0)' : '' }}
        </option>
      </cat-select>
      <cat-tooltip text="The selected geography level determines how stop data is grouped. Enable 'Show Agg. Areas' in Map Display to visualize these areas on the map.">
        <cat-icon icon="information" />
      </cat-tooltip>
    </div>

    <!-- Buffer apportionment is only rolled up for state/county/tract/bg — for
         place/cbsa/csa/uac20/rural we'd need server-side geographic containment
         that doesn't exist yet. Surface this honestly rather than silently
         showing un-apportioned values. -->
    <cat-msg
      v-if="activeReportTab === 'stops-aggregated' && layerNeedsNoRadius(aggregateLayer, stopBufferRadius)"
      variant="warning"
      title="Buffer apportionment not available for this layer"
      class="mb-4"
    >
      <p>
        Stop statistical radius apportionment is only supported when aggregating
        by State, County, Census Tract, or Block Group. Demographic columns below show the
        full geography's values (no buffer apportionment). Switch to a supported
        layer above, or set the stop statistical radius to 0 to acknowledge.
      </p>
    </cat-msg>

    <!-- What hidden duplicate routes took from the stops, which the stops
         tables no longer show. -->
    <cat-msg
      v-if="collapsedStopsNote && activeReportTab === 'stops'"
      variant="info"
      title="Stops served by hidden duplicate routes"
      expandable
      :open="false"
      class="mb-4"
    >
      <div class="content">
        <p>{{ collapsedStopsNote.stopsSummary }}</p>
        <ul v-if="collapsedStopsNote.removed.length > 0">
          <li v-for="s of collapsedStopsNote.removed" :key="s.id">
            {{ s.name }} ({{ s.stopId }}) from <code>{{ s.feed }}</code>, served by {{ s.routes }}
          </li>
        </ul>
      </div>
    </cat-msg>
    <cat-msg
      v-if="collapsedStopsNote && activeReportTab === 'stops-aggregated'"
      variant="info"
      title="Stops served by hidden duplicate routes"
      expandable
      :open="false"
      class="mb-4"
    >
      <p>{{ collapsedStopsNote.areasSummary }}</p>
    </cat-msg>

    <!-- Transfers at one stop or cluster, given by the page. -->
    <slot v-if="isTransfers" name="transfers" />

    <!-- One per tab, so each keeps its own filter, sort and page. -->
    <cal-datagrid
      v-else
      :key="activeReportTab"
      v-model:view="activeTableView"
      :table-report="activeTableReport"
      :caption="activeReportTabLabel"
      :row-actions="activeReportTab === 'agencies' ? undefined : rowActions"
      :row-label="rowLabel"
      :row-key="rowKey"
      :sub-rows="activeReportTab === 'routes' ? routeCopyRows : undefined"
      :highlight-row-key="highlightRowKey"
      :reveal-key="revealKey"
      @revealed="emit('revealed')"
    >
      <!-- Custom rendering for URLs column (flex areas) -->
      <template #column-urls="{ row }">
        <span class="flex-url-links">
          <span v-if="row.info_url" title="Service Information" class="mr-2">
            <cat-safelink :url="row.info_url">
              <cat-icon icon="information-outline" size="small" />
            </cat-safelink>
          </span>
          <span v-if="row.booking_url" title="Book Online">
            <cat-safelink :url="row.booking_url">
              <cat-icon icon="calendar-check" size="small" />
            </cat-safelink>
          </span>
          <span v-if="!row.info_url && !row.booking_url" class="has-text-grey-light">—</span>
        </span>
      </template>
      <!-- A route's hidden duplicates, revealed as rows under it from its
           menu. Until then the route says how many it has; once they show,
           it names its feed, as each of them does. -->
      <template #column-route_name="{ value, row }">
        <template v-if="row.hidden_copy">
          <span class="tag mr-1">Hidden duplicate</span>{{ value }}
          <span class="is-block is-size-7">
            from <code>{{ feedOf(row.hidden_copy.route) }}</code>, {{ copyTripsLabel(row.hidden_copy) }} the route above
          </span>
        </template>
        <template v-else>
          {{ value }}
          <template v-if="routeCopyCount(row) > 0">
            <span v-if="revealedCopies.has(row.id)" class="is-block is-size-7">
              from <code>{{ feedOf(routeLookup.get(row.id)!) }}</code>
            </span>
            <span v-else class="is-block is-size-7 has-text-grey">
              {{ routeCopyCount(row) }} hidden {{ routeCopyCount(row) === 1 ? 'duplicate' : 'duplicates' }}
            </span>
          </template>
        </template>
      </template>
      <template
        v-for="col of routeDrillColumns"
        :key="col.id"
        #[`column-${col.id}`]="{ value, row }"
      >
        <!-- Only a route in the current results drills in, as handleRouteDrill
             requires; a hidden duplicate shows its value alone. -->
        <button
          v-if="value != null && routeLookup.has(row.id)"
          type="button"
          class="cal-report-cell-button"
          :title="col.title"
          @click="handleRouteDrill(row.id, col.tab)"
        >
          {{ col.format(value) }}
          <cat-icon icon="arrow-expand" size="small" class="cal-report-drill-icon" />
        </button>
        <span v-else-if="value != null">{{ col.format(value) }}</span>
        <cat-tooltip
          v-if="col.caveat && (row.frequency_irregular || row.frequency_directions_differ)"
          :text="frequencyCaveatText(row)"
          class="cal-report-frequency-caveat"
        >
          <cat-icon icon="alert" size="small" />
        </cat-tooltip>
      </template>
      <!-- A stop's visits, and a cluster by name, open their trips. The
           aggregated stops table has the same visits column but no one stop. -->
      <template #column-visit_count_total="{ value, row }">
        <button
          v-if="activeReportTab === 'stops' && value != null && row.id != null"
          type="button"
          class="cal-report-cell-button"
          title="View this stop's trips"
          @click="emit('openTrips', { kind: 'stop', stopId: row.id })"
        >
          {{ value }}
          <cat-icon icon="arrow-expand" size="small" class="cal-report-drill-icon" />
        </button>
        <span v-else>{{ value }}</span>
      </template>
      <template #column-cluster="{ value, row }">
        <button
          v-if="value && row.id != null"
          type="button"
          class="cal-report-cell-button"
          title="View this cluster's trips"
          @click="emit('openTrips', { kind: 'cluster', clusterId: row.id })"
        >
          {{ value }}
          <cat-icon icon="arrow-expand" size="small" class="cal-report-drill-icon" />
        </button>
        <span v-else>{{ value }}</span>
        <button
          v-if="value && row.id != null"
          type="button"
          class="cal-report-cell-button ml-3"
          title="Open this cluster in Transfer Analyst"
          @click="emit('openTransfers', { kind: 'cluster', clusterId: row.id })"
        >
          Transfer Analyst
        </button>
      </template>
      <template
        v-for="key of fareAmountColumns"
        :key="key"
        #[`column-${key}`]="{ value }"
      >
        {{ typeof value === 'number' ? formatFareAmount(value) : '' }}
      </template>
      <template
        v-for="col of CENSUS_COLUMNS"
        :key="col.id"
        #[`column-${col.id}`]="{ value, row }"
      >
        <button
          v-if="drillableBufferTab && value != null && row.id != null && !row.hidden_copy"
          type="button"
          class="cal-report-cell-button"
          :title="`View per-geography derivation for this ${drillableBufferTab}`"
          @click="handleOpenBufferDetails(row)"
        >
          {{ formatCensusValue(toFiniteNumber(value), col.format) }}
          <cat-icon icon="arrow-expand" size="small" class="cal-report-drill-icon" />
        </button>
        <span v-else>
          {{ formatCensusValue(toFiniteNumber(value), col.format) }}
        </span>
      </template>
    </cal-datagrid>
    <div class="cal-report-spacer" />
  </div>
</template>

<script setup lang="ts">
import type { TripDetailsTab } from './trip-details.vue'
import type { DatagridRowAction, DatagridView } from './datagrid.vue'
import { stopToStopCsv, stopGeoAggregateCsv, routeToRouteCsv, agencyToAgencyCsv, routesById, formatFareAmount, type Route, type Stop, type Agency } from '~~/src/tl'
import { copyTripsLabel, feedOf, stopClusterCsv, type ScenarioFilterResult, type TripSubject, type BufferDetailsKind, type BufferDetailsPayload, buildRouteColumns, buildStopColumns, buildStopGeoAggregateColumns, buildAgencyColumns, stopClusterColumns, flexAreaColumns, flexFeatureToCsv, crossrefKey, crossrefReportTab, reportRowKey, reportRowLabel, reportRowTarget, REPORT_TAB_DISPLAY_MODES, type CrossrefTarget, type ReportTab } from '~~/src/scenario'
import { fmtDate, formatGtfsTime, formatDuration, formatCensusValue, toFiniteNumber, CENSUS_COLUMNS, HIERARCHICAL_TIGER_LAYERS, layerNeedsNoRadius, type Feature, type FilterTag, type TableReport } from '~~/src/core'
import type { ScenarioParams } from '~/composables/scenarioParams'

const props = defineProps<{
  scenarioParams: ScenarioParams
  filterTags: FilterTag[]
  censusGeographyLayerOptions: { label: string, value: string }[]
  scenarioFilterResult?: ScenarioFilterResult
  exportFeatures?: Feature[]
  flexDisplayFeatures?: Feature[]
  // The row the map last pointed at, highlighted in its table.
  highlight?: CrossrefTarget | null
  // Changed to bring the highlighted row into view.
  revealKey?: number
}>()

const { onlyWithStops, dataDisplayMode, isAllDayMode } = props.scenarioParams.display
const { startDate, endDate, geoDatasetName, tableDatasetName } = props.scenarioParams.inputs
const { aggregateLayer, stopBufferRadius, stopBufferLayer } = props.scenarioParams.fetchSettings
const { fixedRouteEnabled } = props.scenarioParams.filters

const emit = defineEmits<{
  openBufferDetails: [payload: BufferDetailsPayload]
  // Every trip behind a row's count, in the full trip table; for a route's
  // frequency, on the tab that shows how it was worked out.
  openTrips: [subject: TripSubject, tab?: TripDetailsTab]
  // Transfers at a stop or cluster, in the Transfer Analyst tab.
  openTransfers: [subject: TripSubject]
  // A row's feature, shown on the map.
  seeOnMap: [target: CrossrefTarget]
  // An aggregation area's census details, as its census panel opens them.
  openCensusDetails: [geoid: string]
  // The highlighted row, highlighted no more.
  clearHighlight: []
  // The highlighted row was brought into view.
  revealed: []
}>()

// Each table's filter, sort and page, kept by the page: this component goes
// whenever the map is shown.
const tableViews = defineModel<Partial<Record<ReportTab, DatagridView>>>('tableViews', { default: () => ({}) })
const activeTableView = computed({
  get: () => tableViews.value[activeReportTab.value],
  set: (v) => {
    tableViews.value = { ...tableViews.value, [activeReportTab.value]: v }
  },
})

// The highlighted row, when it is in the table shown; the grid reveals
// nothing without one.
const highlightRowKey = computed(() => props.highlight && crossrefReportTab(props.highlight) === activeReportTab.value
  ? crossrefKey(props.highlight)
  : undefined)

// A row's key and name, as the table shown gives them.
function rowKey (row: Record<string, any>): string | undefined {
  return reportRowKey(activeReportTab.value, row)
}
function rowLabel (row: Record<string, any>): string | undefined {
  return reportRowLabel(activeReportTab.value, row)
}

// A row's menu: "See on map", then what the map popup or census panel offers
// for the same feature: its trips, its transfers, its census details.
function rowActions (row: Record<string, any>): DatagridRowAction[] {
  const target = reportRowTarget(activeReportTab.value, row)
  if (!target) {
    return []
  }
  // A route without a shape has nothing to show on the map, nor an area
  // seeded only from stop buffers, which has no census outline.
  const hasCensus = target.kind === 'geography' && !!props.scenarioFilterResult?.censusGeographies?.has(target.geoid)
  const onMap = target.kind === 'route'
    ? !!routeLookup.value.get(target.id)?.geometry
    : target.kind !== 'geography' || hasCensus
  const actions: DatagridRowAction[] = onMap
    ? [{ label: 'See on map', icon: 'map-marker', run: () => emit('seeOnMap', target) }]
    : []
  const tripsAction = (run: () => void): DatagridRowAction =>
    ({ label: 'Show trip information', icon: 'bus-clock', run })
  const transfersAction = (subject: TripSubject): DatagridRowAction =>
    ({ label: 'Enter Transfer Analyst', icon: 'transit-transfer', run: () => emit('openTransfers', subject) })
  switch (target.kind) {
    case 'route':
      // Only a route in the current results, as with its drill buttons.
      actions.push(tripsAction(() => handleRouteDrill(target.id, 'trips')))
      // Its hidden copies, as rows under it.
      if (routeCopyCount(row) > 0) {
        const revealed = revealedCopies.value.has(target.id)
        actions.push({
          label: revealed ? 'Hide duplicates' : 'Reveal duplicates',
          icon: revealed ? 'eye-off' : 'eye',
          run: () => toggleRevealedCopies(target.id),
        })
      }
      break
    case 'stop':
      actions.push(tripsAction(() => emit('openTrips', { kind: 'stop', stopId: target.id })), transfersAction({ kind: 'stop', stopId: target.id }))
      break
    case 'cluster':
      actions.push(tripsAction(() => emit('openTrips', { kind: 'cluster', clusterId: target.id })), transfersAction({ kind: 'cluster', clusterId: target.id }))
      break
    case 'geography':
      // Rows seeded only from stop buffers may have no census details.
      if (hasCensus) {
        actions.push({ label: 'View census details', icon: 'chart-box-outline', run: () => emit('openCensusDetails', target.geoid) })
      }
      break
  }
  // The highlight stays until the reader is done with it, rather than going
  // on a timer they may not notice.
  if (highlightRowKey.value != null && crossrefKey(target) === highlightRowKey.value) {
    actions.push({ label: 'Remove highlight', icon: 'close', run: () => emit('clearHighlight') })
  }
  return actions
}

// The trips/frequency columns all render a drill button into the route's trip
// details; they vary only by which tab it opens and how the value is
// formatted. Trip counts and times open the trips, which are counted the same
// way and show each trip's first and last in-area departure; frequencies open
// the calculations, which show how they were worked out.
// average_frequency additionally shows the #368 frequency caveat tooltip.
const tripsTitle = 'View this route\'s trips'
const frequencyTitle = 'View how this frequency is calculated'
const routeDrillColumns: {
  id: string
  tab: TripDetailsTab
  // What the button opens, on hover.
  title: string
  format: (value: unknown) => unknown
  caveat?: boolean
}[] = [
  { id: 'average_trips_per_day', tab: 'trips', title: tripsTitle, format: value => value },
  { id: 'average_trips_per_hour', tab: 'trips', title: tripsTitle, format: value => value },
  { id: 'average_frequency', tab: 'calculations', title: frequencyTitle, format: formatDuration, caveat: true },
  { id: 'fastest_frequency', tab: 'calculations', title: frequencyTitle, format: formatDuration },
  { id: 'slowest_frequency', tab: 'calculations', title: frequencyTitle, format: formatDuration },
  { id: 'earliest_trip_start', tab: 'trips', title: tripsTitle, format: formatGtfsTime },
  { id: 'earliest_trip_end', tab: 'trips', title: tripsTitle, format: formatGtfsTime },
  { id: 'latest_trip_start', tab: 'trips', title: tripsTitle, format: formatGtfsTime },
  { id: 'latest_trip_end', tab: 'trips', title: tripsTitle, format: formatGtfsTime },
]

// Only a route in the current results: a stale row opens nothing rather than
// an empty modal.
function handleRouteDrill (routeId: number, tab: TripDetailsTab) {
  if (props.scenarioFilterResult?.routes.some(r => r.id === routeId)) {
    emit('openTrips', { kind: 'route', routeId }, tab)
  }
}

// Fare amounts (#454), numeric in the data so they sort by value.
const fareAmountColumns = ['fare_min', 'fare_max']

// Issue #368: explain the frequency caveat flags in the routes table, where
// analysts compare the derived frequency against agencies' own classifications.
function frequencyCaveatText (row: { frequency_irregular?: boolean, frequency_directions_differ?: boolean }): string {
  const reasons: string[] = []
  if (row.frequency_irregular) {
    reasons.push('service has a multi-hour gap during the day (e.g. commuter, school, or peak-only)')
  }
  if (row.frequency_directions_differ) {
    reasons.push('the two directions run at materially different frequencies')
  }
  if (reasons.length === 0) {
    return ''
  }
  return `This frequency may not be representative: ${reasons.join('; ')}. Open its calculations for details.`
}

const drillableBufferTab = computed<BufferDetailsKind | null>(() => {
  if (stopBufferRadius.value <= 0) {
    return null
  }
  switch (activeReportTab.value) {
    case 'stops': return 'stop'
    case 'routes': return 'route'
    case 'agencies': return 'agency'
    default: return null
  }
})

function stopLabel (s: Stop): string {
  return `${s.stop_name || '(unnamed)'} (${s.stop_id})`
}

function routeLabel (r: Route): string {
  const agency = r.agency?.agency_name
  const name = r.route_short_name || r.route_long_name || r.route_id
  return agency ? `${agency} — ${name}` : name
}

function agencyLabel (a: Agency): string {
  return `${a.agency_name} (${a.agency_id})`
}

function handleOpenBufferDetails (row: { id?: number }) {
  const kind = drillableBufferTab.value
  const filterResult = props.scenarioFilterResult
  if (!kind || !filterResult || row.id == null) {
    return
  }
  const common = {
    radius: stopBufferRadius.value,
    layer: stopBufferLayer.value,
    geoDatasetName: geoDatasetName.value,
    tableDatasetName: tableDatasetName.value,
  }
  if (kind === 'stop') {
    const stop = filterResult.stops?.find(s => s.id === row.id)
    if (!stop) { return }
    emit('openBufferDetails', {
      kind, entityId: stop.id, entityLabel: stopLabel(stop),
      entries: filterResult.stopBufferGeographies?.get(stop.id) ?? [],
      ...common,
    })
  } else if (kind === 'route') {
    const route = filterResult.routes?.find(r => r.id === row.id)
    if (!route) { return }
    emit('openBufferDetails', {
      kind, entityId: route.id, entityLabel: routeLabel(route),
      entries: filterResult.routeBufferGeographies?.get(route.id) ?? [],
      ...common,
    })
  } else if (kind === 'agency') {
    const agency = filterResult.agencies?.find(a => a.id === row.id)
    if (!agency) { return }
    emit('openBufferDetails', {
      kind, entityId: agency.id, entityLabel: agencyLabel(agency),
      entries: filterResult.agencyBufferGeographies?.get(agency.id) ?? [],
      ...common,
    })
  }
}

/**
 * Features to export as GeoJSON based on current view mode
 * Uses exportFeatures from parent (map component)
 */
const downloadFeatures = computed((): Feature[] => {
  return props.exportFeatures || []
})

const reportHeading = computed(() => {
  if (!startDate.value || !endDate.value) {
    return 'Reports'
  }
  const sameMonthYear = fmtDate(startDate.value, 'MMM yyyy') === fmtDate(endDate.value, 'MMM yyyy')
  if (sameMonthYear) {
    return `Reports: ${fmtDate(startDate.value, 'dd')} - ${fmtDate(endDate.value, 'dd MMM, yyyy')}`
  }
  return `Reports: ${fmtDate(startDate.value, 'dd MMM, yyyy')} - ${fmtDate(endDate.value, 'dd MMM, yyyy')}`
})

const activeReportTab = defineModel<ReportTab>('tab', { default: 'routes' })
// Whether the Transfer Analyst tab is open: it shows the page's slot in place
// of a table, and has no map display mode.
const isTransfers = computed(() => activeReportTab.value === 'transfers')

const reportTabLabels: Record<ReportTab, string> = {
  'routes': 'Routes',
  'stops': 'Stops (Individual)',
  'stops-aggregated': 'Stops (Aggregated)',
  'stop-clusters': 'Stop Clusters',
  'agencies': 'Agencies',
  'flex': 'Flex Areas',
  'transfers': 'Transfer Analyst',
}

const activeReportTabLabel = computed(() => reportTabLabels[activeReportTab.value])

const hasAggregateLayer = computed(() => {
  return aggregateLayer.value !== '' && aggregateLayer.value !== 'none'
})

// the Stop Clusters tab only appears when the scenario produced clusters.
const hasClusterData = computed(() => (props.scenarioFilterResult?.stopClusters?.length ?? 0) > 0)
// Keyed on all flex areas, not the filtered rows, so a filter that matches no
// areas shows an empty table instead of hiding the tab.
const hasFlexData = computed(() => (props.scenarioFilterResult?.flexAreas?.length ?? 0) > 0)

// Sync dataDisplayMode when the user switches tabs. The Transfer Analyst has
// no display mode of its own, so opening it keeps the current mode, and a mode
// change doesn't switch away from the Transfer Analyst.
watch(activeReportTab, (tab) => {
  const mode = REPORT_TAB_DISPLAY_MODES[tab]
  if (mode) {
    dataDisplayMode.value = mode
  }
})

// Immediate, as the tab (a v-model) outlives this component: remounted with
// its tab gone, the report switches tabs.
watch(hasAggregateLayer, (has) => {
  if (!has && activeReportTab.value === 'stops-aggregated') {
    activeReportTab.value = 'stops'
  }
}, { immediate: true })

watch(hasClusterData, (has) => {
  if (!has && activeReportTab.value === 'stop-clusters') {
    activeReportTab.value = 'stops'
  }
}, { immediate: true })

// Without fixed-route service the Transfer Analyst tab goes, so leave it
// for Flex Areas, the one tab left.
watch(fixedRouteEnabled, (enabled) => {
  if (!enabled && isTransfers.value) {
    activeReportTab.value = 'flex'
  }
}, { immediate: true })

// Keep tab in sync if dataDisplayMode changes externally; immediate to set correct initial tab
watch(dataDisplayMode, (mode) => {
  if (isTransfers.value) {
    return
  }
  if (mode === 'Transit mode' || mode === 'Route frequency') {
    activeReportTab.value = 'routes'
  } else if (mode === 'Stop visits' && activeReportTab.value !== 'stops-aggregated' && activeReportTab.value !== 'stop-clusters') {
    activeReportTab.value = 'stops'
  } else if (mode === 'Agency') {
    activeReportTab.value = 'agencies'
  } else if (mode === 'Service area') {
    activeReportTab.value = 'flex'
  }
}, { immediate: true })

const routeColumns = computed(() => buildRouteColumns(isAllDayMode.value, stopBufferRadius.value > 0))

const stopColumns = computed(() => buildStopColumns(isAllDayMode.value, stopBufferRadius.value > 0))

const bufferAggregationActive = computed(() => {
  return stopBufferRadius.value > 0
    && HIERARCHICAL_TIGER_LAYERS.has(aggregateLayer.value)
    && (props.scenarioFilterResult?.aggregationBufferGeographies?.length ?? 0) > 0
})

const stopGeoAggregateColumns = computed(() => buildStopGeoAggregateColumns(isAllDayMode.value, bufferAggregationActive.value))

const agencyColumns = computed(() => buildAgencyColumns(stopBufferRadius.value > 0))

const routeLookup = computed(() => routesById(props.scenarioFilterResult?.routes || []))

const geoReportData = computed((): TableReport => {
  if (aggregateLayer.value === '' || aggregateLayer.value === 'none') {
    return { data: [], columns: [] }
  }
  return {
    data: stopGeoAggregateCsv(
      (props.scenarioFilterResult?.stops || []).filter(s => (s.marked)),
      aggregateLayer.value,
      routeLookup.value,
      props.scenarioFilterResult?.censusGeographies,
      {
        onlyWithStops: onlyWithStops.value,
        aggregationBufferGeographies: bufferAggregationActive.value
          ? props.scenarioFilterResult?.aggregationBufferGeographies
          : undefined,
      },
    ),
    columns: stopGeoAggregateColumns.value
  }
})

const routesReportData = computed((): TableReport => {
  const routeBufferGeographies = props.scenarioFilterResult?.routeBufferGeographies
  return {
    data: (props.scenarioFilterResult?.routes || [])
      .filter(s => s.marked)
      .map(r => routeToRouteCsv(r, routeBufferGeographies?.get(r.id))),
    columns: routeColumns.value
  }
})

// Each route's hidden copies, as rows of this table carrying what the
// collapse matched, under the first of the routes they were hidden behind that
// the table shows.
const routeCopyRowsByRoute = computed(() => {
  const result = props.scenarioFilterResult
  const byRoute = new Map<number, Record<string, any>[]>()
  if (!result?.collapsedRoutes.length) {
    return byRoute
  }
  const shown = new Set(routesReportData.value.data.map(row => row.id))
  for (const hidden of result.collapsedRoutes) {
    const keptId = hidden.keptRouteIds.find(id => shown.has(id))
    if (keptId == null) {
      continue
    }
    const rows = byRoute.get(keptId) ?? []
    rows.push({ ...routeToRouteCsv(hidden.route, result.routeBufferGeographies?.get(hidden.route.id)), hidden_copy: hidden })
    byRoute.set(keptId, rows)
  }
  return byRoute
})
// What hidden duplicate routes took from the stops, in words, for the notes
// above the stops tables: the stops only they served, which left the results,
// and the visits they had at stops other routes also serve.
const collapsedStopsNote = computed(() => {
  const result = props.scenarioFilterResult
  const stops = result?.collapsedStops ?? []
  if (stops.length === 0) {
    return undefined
  }
  const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
  const visits = (xs: typeof stops) => xs.reduce((n, s) => n + s.visits, 0)
  const routeName = (id: number) => {
    const route = result!.collapsedRoutes.find(d => d.route.id === id)?.route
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
  const areaNames = new Map(geoReportData.value.data.map(row => [row.geoid, row.name]))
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
      feed: feedOf(s.stop),
      routes: [...new Set(s.hiddenRouteIds.map(routeName))].join(', '),
    })),
  }
})

// The routes whose hidden copies are revealed under them, from their menus.
const revealedCopies = ref(new Set<number>())
function toggleRevealedCopies (routeId: number) {
  const next = new Set(revealedCopies.value)
  if (!next.delete(routeId)) {
    next.add(routeId)
  }
  revealedCopies.value = next
}
function routeCopyRows (row: Record<string, any>): Record<string, any>[] | undefined {
  return revealedCopies.value.has(row.id) ? routeCopyRowsByRoute.value.get(row.id) : undefined
}
function routeCopyCount (row: Record<string, any>): number {
  return routeCopyRowsByRoute.value.get(row.id)?.length ?? 0
}

const stopsReportData = computed((): TableReport => {
  const stopBufferGeographies = props.scenarioFilterResult?.stopBufferGeographies
  return {
    data: (props.scenarioFilterResult?.stops || [])
      .filter(s => s.marked)
      .map(s => stopToStopCsv(s, routeLookup.value, stopBufferGeographies?.get(s.id))),
    columns: stopColumns.value
  }
})

const agenciesReportData = computed((): TableReport => {
  const agencyBufferGeographies = props.scenarioFilterResult?.agencyBufferGeographies
  return {
    data: (props.scenarioFilterResult?.agencies || [])
      .filter(s => s.marked)
      .map(a => agencyToAgencyCsv(a, agencyBufferGeographies?.get(a.id))),
    columns: agencyColumns.value
  }
})

const flexReportData = computed((): TableReport => {
  return {
    data: (props.flexDisplayFeatures || []).map(flexFeatureToCsv),
    columns: flexAreaColumns
  }
})

const stopClusterReportData = computed((): TableReport => {
  const stopById = new Map<number, Stop>()
  for (const s of props.scenarioFilterResult?.stops || []) {
    stopById.set(s.id, s)
  }
  return {
    data: stopClusterCsv(props.scenarioFilterResult?.stopClusters || [], stopById, routeLookup.value),
    columns: stopClusterColumns,
  }
})

const activeTableReport = computed((): TableReport => {
  switch (activeReportTab.value) {
    case 'routes':
      return routesReportData.value
    case 'stops':
      return stopsReportData.value
    case 'stops-aggregated':
      return geoReportData.value
    case 'stop-clusters':
      return stopClusterReportData.value
    case 'agencies':
      return agenciesReportData.value
    case 'flex':
      return flexReportData.value
    default:
      return { data: [], columns: [] }
  }
})
</script>

<style scoped lang="scss">
  .cal-report {
    display:flex;
    flex-direction:column;
    background: var(--bulma-scheme-main);
    height:100%;
    width: calc(100vw - 100px);
    padding-left:20px;
    padding-right:20px;
  }

  .cal-report-title-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }

  .cal-report-filter-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }

  .cal-report-spacer {
    min-height: 3rem;
  }

  .cal-report-cell-button {
    background: none;
    border: none;
    padding: 0;
    font: inherit;
    color: inherit;
    cursor: pointer;
    text-decoration: underline dotted;
    text-underline-offset: 2px;
    // Room for the drill icon on the same line as the figure.
    white-space: nowrap;

    &:hover {
      text-decoration-style: solid;
    }

    &:hover .cal-report-drill-icon,
    &:focus-visible .cal-report-drill-icon {
      opacity: 1;
    }
  }

  // Marks a figure that opens its details (trips, a calculation, a census
  // derivation): the same icon as the trip panel's "Open full table". Muted
  // until the figure is hovered or focused.
  .cal-report-drill-icon {
    margin-left: 2px;
    opacity: 0.45;
    vertical-align: middle;
  }

  .cal-report-frequency-caveat {
    margin-left: 4px;
    color: #946c00;
    vertical-align: middle;
  }
</style>
