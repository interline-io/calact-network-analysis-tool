<template>
  <NuxtLayout name="default">
    <template #breadcrumbs />
    <template #footer />
    <template #menu-items>
      <ul class="menu-list">
        <li v-for="item of menuRailItems" :key="item.tab">
          <button
            type="button"
            class="cal-icon-button"
            :class="[itemHelper(item.tab), { 'is-disabled': !!railItemBlock(item) }]"
            :title="railItemBlock(item) ? `${item.label} (${railItemBlock(item)})` : item.label"
            :aria-label="railItemBlock(item) ? `${item.label} (${railItemBlock(item)})` : item.label"
            :aria-disabled="!!railItemBlock(item) || undefined"
            @click="!railItemBlock(item) && setTab({ tab: item.tab, sub: '' })"
          >
            <cat-icon
              :icon="item.icon"
              class="is-fullwidth"
              size="large"
              :variant="railItemBlock(item) ? 'dark' : 'white'"
            />
          </button>
        </li>
      </ul>
    </template>

    <template #main>
      <div style="position:relative">
        <div v-if="activeTab.tab === 'query'" class="cal-tab-content cal-tab-query">
          <cal-query
            :scenario-params="scenarioParams"
            :census-geography-layer-options="censusGeographyLayerOptions"
            :viewport-geographies="viewportGeographies"
            :viewport-geographies-loading="viewportGeoLoading"
            :viewport-geographies-limit="VIEWPORT_GEO_LIMIT"
            :map-extent-center="mapExtentCenter"
            :census-geographies-selected="censusGeographiesSelected"
            :scenario-loaded="!!scenarioData"
            :query-polygon="queryPolygon"
            :saved-geography-access="savedGeographyAccess"
            :saved-geography-loading="savedGeographyLoading"
            :saved-selection-runnable="savedSelectionRunnable"
            :saved-selection-kind="savedSelectionKind"
            :account-has-saved-boundaries="accountHasSavedBoundaries"
            :saved-geography-messages="queryGeographyMessages"
            @explore="runQuery"
            @switch-to-analysis-tab="setTab({ tab: 'analysis', sub: '' })"
            @reset-scenario="resetScenario"
            @fit-to-geographies="fitToGeographies"
            @clear-geographies="clearGeographies"
            @upload-saved="rememberSavedGeography($event.id, $event.name, $event.polygon)"
          />
        </div>

        <div
          v-if="activeTab.tab === 'filter'"
          :class="['cal-tab-content', 'cal-tab-filter', { 'has-subtab': activeTab.sub }]"
        >
          <cal-filter
            :scenario-params="scenarioParams"
            :scenario-filter-result="scenarioFilterResult"
            :agency-filter-items="agencyFilterItems"
            :census-geographies-selected="censusGeographiesSelected"
            :query-area-name="queryAreaName"
            :census-geography-layer-options="censusGeographyLayerOptions"
            :aggregate-geo-count="aggregateGeoCount"
            :aggregate-layer-label="aggregateLayerLabel"
            :can-save-query="!!savedGeographyAccess?.save"
            :save-query-blocker="saveQueryBlocker"
            :active-tab="activeTab.sub"
            @reset-filters="resetFilters"
            @show-query="activeTab = { tab: 'query', sub: '' }"
            @load-comparison="showComparisonPicker = true"
            @save-query="showSaveQueryModal = true"
          />
        </div>

        <div v-if="activeTab.tab === 'report'" class="cal-tab-content cal-tab-report">
          <cal-report
            v-model:tab="reportTab"
            v-model:table-views="reportTableViews"
            v-model:several-agencies-only="reportSeveralAgenciesOnly"
            :scenario-params="scenarioParams"
            :census-geography-layer-options="censusGeographyLayerOptions"
            :scenario-filter-result="scenarioFilterResult"
            :export-features="exportFeatures"
            :filter-tags="filterTags"
            :flex-display-features="flexFeaturesForReport"
            :highlight="tableHighlight"
            :reveal-key="tableRevealKey"
            @open-buffer-details="openBufferDetails"
            @open-trips="openReportTrips"
            @open-transfers="openTransfers"
            @enable-clusters="enableClusters"
            @see-on-map="seeOnMap"
            @open-census-details="openCensusDetails"
            @revealed="tableRevealKey = undefined"
            @clear-highlight="tableHighlight = null"
          >
            <template #transfers>
              <cal-transfer-report
                v-model:subject="transferSubject"
                v-model:view="transferView"
                v-model:section="transferSection"
                v-model:date="transferDate"
                v-model:start-time="startTime"
                v-model:end-time="endTime"
                v-model:settings="transfers.settings"
                :title="transfers.title"
                :subject-options="transfers.subjectOptions"
                :custom-from="transfers.customFrom"
                :share-url="transferShareUrl"
                :stops="transfers.stopIds"
                :stops-left-out="transfers.stopsLeftOut"
                :map-stops="transferSection === 'stops' ? transfers.mapStops : []"
                :map-routes="transferSection === 'stops' ? transfers.mapRoutes : []"
                :extent="transferExtent"
                :clustering-off="clusterDistance === 0"
                :breakpoints="transfers.breakpoints"
                :midnight-cut="transfers.midnightCut"
                :route-choices="transfers.routeChoices"
                :compass="transfers.compass"
                :rose="transferView === 'compass' ? transfers.rose : EMPTY_ROSE"
                :unknown-pairs="transfers.unknownPairs"
                :summary-grid="transferView === 'summary' ? transfers.summaryGrid : []"
                :csv-rows="transfers.csvRows"
                :overview="transfers.overview"
                :individual-dates="transfers.individualDates"
                :individual-date="transfers.individualDate"
                :individual-grid="transferView === 'individual' ? transfers.individualGrid : []"
                :individual-points="transferView === 'individual' ? transfers.individualPoints : []"
                :missing-details="transfers.missingDetails"
                :details-loading="transfers.detailsLoading"
                :details-error="transfers.detailsError"
                @retry="transfers.retry()"
                @open-trips="openReportTrips({ kind: 'route', routeId: $event })"
                @update:stops="transfers.setStopIds($event)"
                @reset-stops="transferStopEdits = { added: [], removed: [] }"
                @enable-clusters="enableClusters"
              />
            </template>
          </cal-report>
        </div>

        <div v-if="activeTab.tab === 'analysis'" class="cal-tab-content cal-tab-analysis">
          <!-- A report's run records its inputs, as a browse run does, so the
               report's link reruns it with the same area and dates. -->
          <analysis-picker
            v-model:advanced-report="advancedReport"
            :scenario-data="scenarioData"
            :scenario-config="scenarioConfig"
            :fetch-mode="fetchMode"
            :preflight="preflightReport"
            @cancel="setTab({ tab: 'query', sub: '' })"
            @run="pinScenarioInputs"
          />
        </div>

        <!-- The map and its legend; while comparing queries or access
             analyses, a second map beside it, moving in step -->
        <div class="cal-map-panes">
          <div class="cal-map-pane">
            <cal-map
              :scenario-params="scenarioParams"
              :census-geographies-selected="censusGeographiesSelected"
              :query-polygon="queryPolygon"
              :viewport-geographies="viewportGeographies"
              :scenario-filter-result="scenarioFilterResult"
              :display-edit-bbox-mode="displayEditBboxMode"
              :show-bbox="showBboxOnMap"
              :choropleth-features="choroplethFeatures"
              :stop-buffer-features="stopBufferFeatures"
              :choropleth-classification="choroplethClassification"
              :flex-display-features="flexDisplayFeatures"
              :loading-stage="loadingProgress?.currentStage"
              :panel-width="activeTabPanelWidth"
              :fit-overlay-key="fitOverlayKey"
              :sidebar-panel-open="!!tripPanelSubject || !!selectedPanelData?.row || (!!access.params && !accessComparison.comparing)"
              :clear-selection-key="mapSelectionClearKey"
              :focus="mapFocus"
              :selected-geoid="selectedAggregationGeoid"
              :camera="mapsSplit ? linkedCamera : undefined"
              :access="accessMapState"
              :fade-service="accessComparison.comparing"
              :hide-legend="accessComparison.comparing"
              :hide-link="accessComparison.comparing"
              :map-only="accessComparison.comparing"
              @set-map-extent="setMapExtent"
              @set-export-features="exportFeatures = $event"
              @toggle-geography="toggleGeography"
              @select-aggregation="onSelectAggregation"
              @view-census-details="openCensusDetails"
              @show-trips="openTripPanel"
              @open-transfers="openTransfers"
              @see-in-table="seeInTable"
              @selection-cleared="closeTripPanel"
              @update:camera="linkedCamera = $event"
              @access="access.request"
            >
              <template #sidebar-top>
                <cal-access-panel
                  v-if="access.params && !accessComparison.comparing"
                  :params="access.params"
                  :stop-name="access.stopName"
                  :default-mode="access.defaultMode"
                  :unit-system="unitSystem"
                  :bands="access.bands"
                  :loading="access.showLoading"
                  :error="access.error"
                  :empty="access.empty"
                  :cancelled="access.cancelled"
                  :render="access.render"
                  :download="access.download"
                  :can-compare="!mapsSplit"
                  @update="access.update"
                  @compare="compareAccess"
                  @move="(place: Point) => access.request({ kind: 'move', place })"
                  @update:render="Object.assign(access.render, $event)"
                  @zoom="access.zoom()"
                  @cancel="access.cancel()"
                  @retry="access.retry()"
                  @close="access.close()"
                />
                <!-- Keyed by subject, so each feature opens fresh. -->
                <cal-trip-panel
                  v-if="tripPanelSubject && tripPanelTrips"
                  :key="JSON.stringify(tripPanelOpenedSubject)"
                  :subject="tripPanelSubject"
                  :title="tripPanelTitle"
                  :trips="tripPanelTrips"
                  :rows="tripPanelRows"
                  :routes="tripPanelRoutes"
                  :details-loading="tripPanelDetailsLoading"
                  :details-error="tripPanelDetailsError"
                  @close="onTripPanelClose"
                  @load-details="loadTripPanelDetails('preview')"
                  @expand-trips="openTripTable"
                  @open-transfers="tripPanelOpenedSubject && openTransfers(tripPanelOpenedSubject)"
                />
                <cal-census-panel
                  v-model:choropleth-element="choroplethElement"
                  :row="selectedPanelData?.row ?? null"
                  :layer-label="aggregateLayerLabel"
                  :geography="selectedPanelData?.geography ?? null"
                  :analysis-area="analysisAreaPanelData"
                  :unit-system="unitSystem"
                  :stop-buffer-radius="stopBufferRadius"
                  :in-table="fixedRouteEnabled"
                  geoid-link
                  @close="selectedAggregationGeoid = null"
                  @show-on-map="selectedAggregationGeoid && focusOnMap({ kind: 'geography', geoid: selectedAggregationGeoid })"
                  @view-details="openCensusDetails(selectedAggregationGeoid ?? undefined)"
                  @see-in-table="selectedAggregationGeoid && seeInTable({ kind: 'geography', geoid: selectedAggregationGeoid })"
                />
              </template>
            </cal-map>
            <div v-if="comparing" class="cal-map-pane-label">
              Current query
            </div>
            <cal-access-map-status
              v-else-if="accessPair"
              :label="accessPair.a.label"
              :stop-name="accessPair.a.stopName"
              v-bind="accessPair.a.status"
              @cancel="accessPair.a.analysis.cancel()"
              @retry="accessPair.a.analysis.retry()"
            />
            <div v-if="acsDatasetLabel" class="cal-acs-vintage">
              Showing data for {{ acsDatasetLabel }}
            </div>
          </div>

          <div v-if="comparing" class="cal-map-pane">
            <cal-map
              v-model:camera="linkedCamera"
              :scenario-params="comparisonParams"
              :census-geographies-selected="comparison.censusGeographiesSelected"
              :query-polygon="comparison.queryPolygon"
              :scenario-filter-result="comparison.scenarioFilterResult"
              :show-bbox="showBbox"
              :choropleth-features="comparison.choroplethFeatures"
              :stop-buffer-features="comparison.stopBufferFeatures"
              :choropleth-classification="comparison.choroplethClassification"
              :flex-display-features="comparison.flexDisplayFeatures"
              :loading-stage="comparison.loadingProgress?.currentStage"
              :sidebar-panel-open="comparisonPanelOpen"
              :selected-geoid="selectedAggregationGeoid"
              @select-aggregation="onSelectAggregation"
            >
              <template #sidebar-top>
                <cal-census-panel
                  v-model:choropleth-element="choroplethElement"
                  :row="comparisonPanelData?.row ?? null"
                  :layer-label="comparison.aggregateLayerLabel"
                  :geography="comparisonPanelData?.geography ?? null"
                  :analysis-area="comparisonAnalysisArea"
                  :unit-system="unitSystem"
                  :stop-buffer-radius="comparisonStopBufferRadius"
                  :in-table="comparisonFixedRouteEnabled"
                  @close="selectedAggregationGeoid = null"
                  @view-details="openCensusDetails(selectedAggregationGeoid ?? undefined)"
                  @see-in-table="selectedAggregationGeoid && seeInTable({ kind: 'geography', geoid: selectedAggregationGeoid })"
                />
              </template>
            </cal-map>
            <div class="cal-map-pane-label">
              {{ comparisonName }}
            </div>
          </div>

          <!-- The same query again, with the second access analysis -->
          <div v-if="accessComparison.comparing" class="cal-map-pane">
            <cal-map
              v-model:camera="linkedCamera"
              :scenario-params="scenarioParams"
              :census-geographies-selected="censusGeographiesSelected"
              :query-polygon="queryPolygon"
              :scenario-filter-result="scenarioFilterResult"
              :show-bbox="showBbox"
              :choropleth-features="choroplethFeatures"
              :stop-buffer-features="stopBufferFeatures"
              :choropleth-classification="choroplethClassification"
              :flex-display-features="flexDisplayFeatures"
              :selected-geoid="selectedAggregationGeoid"
              :access="accessComparison.second.mapState"
              fade-service
              hide-legend
              hide-link
              map-only
              @select-aggregation="onSelectAggregation"
              @access="accessComparison.request"
            />
            <cal-access-map-status
              v-if="accessPair"
              :label="accessPair.b.label"
              :stop-name="accessPair.b.stopName"
              v-bind="accessPair.b.status"
              @cancel="accessPair.b.analysis.cancel()"
              @retry="accessPair.b.analysis.retry()"
            />
          </div>
        </div>

        <cal-access-compare-drawer
          v-if="accessPair && access.params"
          :params="access.params"
          :can-zoom="canZoomToAccess"
          :unit-system="unitSystem"
          @update="access.update"
          @zoom="access.zoom()"
          @end="accessComparison.stop()"
        >
          <cal-access-compare-row
            v-for="m of [accessPair.a, accessPair.b]"
            :key="m.label"
            :label="m.label"
            :params="m.analysis.params!"
            :dates="accessComparison.dates ?? []"
            :locked="accessComparison.linked"
            @update="m.analysis.update"
            @move="(place: Point) => m.request({ kind: 'move', place })"
            @update:locked="accessComparison.setLinked"
          />
        </cal-access-compare-drawer>

        <cal-compare-drawer
          v-if="comparing"
          :scenario-params="scenarioParams"
          :census-geography-layer-options="censusGeographyLayerOptions"
          :comparison-stop-buffer-radius="comparisonStopBufferRadius"
          @exit="exitComparison"
        />
      </div>

      <!-- Loading Progress Modal - positioned at the end for highest z-index.
           While comparing, an Aggregate by change reloads both scenarios. -->
      <cat-modal
        :model-value="showLoadingModal || comparison.showLoadingModal"
        title="Loading"
        :closable="loadingModalClosable"
        @update:model-value="!$event && closeLoadingModal()"
      >
        <template v-if="showLoadingModal">
          <p v-if="comparing">
            <strong>Current query</strong>
          </p>
          <cal-scenario-loading
            :progress="loadingProgress"
            :error="error"
            :request-errors="requestErrors"
            :stop-departure-count="stopDepartureCount"
            :scenario-data="loadingData"
            :phase-plan="scenarioPhasePlan"
            :phase-fractions="scenarioPhaseFractions"
          />
        </template>
        <template v-if="comparison.showLoadingModal">
          <p>
            <strong>{{ comparisonName }}</strong>
          </p>
          <cal-scenario-loading
            :progress="comparison.loadingProgress"
            :error="comparison.error"
            :request-errors="comparison.requestErrors"
            :stop-departure-count="comparison.stopDepartureCount"
            :scenario-data="comparison.loadingData"
            :phase-plan="comparison.phasePlan"
            :phase-fractions="comparison.phaseFractions"
          />
        </template>
      </cat-modal>

      <cal-compare-picker
        v-model:open="showComparisonPicker"
        @load="compareQuery"
      />

      <!-- Why a query can't run as it is, or a heads-up about an edit -->
      <cat-modal
        :model-value="!!queryNotice"
        :title="queryNotice?.title ?? ''"
        @update:model-value="!$event && (queryNotice = null)"
      >
        <template v-if="queryNotice">
          <p>{{ queryNotice.message }}</p>
          <ul v-if="queryNotice.problems?.length">
            <li v-for="problem of queryNotice.problems" :key="problem">
              {{ problem }}
            </li>
          </ul>
          <p v-if="queryNotice.detail" class="mt-2">
            {{ queryNotice.detail }}
          </p>
        </template>
        <template #footer>
          <div class="buttons">
            <cat-button v-if="queryNotice?.action" variant="primary" @click="runNoticeAction">
              {{ queryNotice.action.label }}
            </cat-button>
            <cat-button @click="queryNotice = null">
              Close
            </cat-button>
          </div>
        </template>
      </cat-modal>

      <!-- Chaining has joined too much into one cluster. -->
      <cat-modal
        :model-value="!!excessiveCluster"
        title="Keep chaining stops?"
        size="small"
        @update:model-value="!$event && keepChaining()"
      >
        <p v-if="excessiveCluster">
          Chaining put {{ excessiveCluster.memberStopIds.length.toLocaleString() }} stops in one cluster, {{ clusterDisplayName(excessiveCluster.name, excessiveCluster.nearName) }}.
          It suits rural areas, where stops are far apart. In a city, it can
          join a whole downtown.
        </p>
        <template #footer>
          <div class="buttons">
            <cat-button variant="primary" @click="clusterMembership = 'distance'">
              Use all stops within the distance
            </cat-button>
            <cat-button @click="keepChaining">
              Keep chaining
            </cat-button>
          </div>
        </template>
      </cat-modal>

      <cal-user-asset-save-modal
        v-model:open="showSaveQueryModal"
        route="queries"
        singular="query"
        :request="saveQueryRequest"
        @saved="onQuerySaved"
      />

      <!-- Every trip behind the trip panel, or behind a Reports row, at full
           size; for a route, with how its report numbers are worked out -->
      <cat-modal
        v-model="showTripTable"
        :title="tripTableTitle"
        full-screen
      >
        <cal-trip-details
          v-if="tripTable.resolvedSubject && tripTable.trips"
          v-model:tab="tripTableTab"
          v-model:include-excluded="tripTableIncludeExcluded"
          :subject-kind="tripTable.resolvedSubject.kind"
          :rows="tripTable.rows"
          :multi-day="tripTable.multiDay"
          :title="tripTable.title"
          :details-loading="tripTable.detailsLoading"
          :details-error="tripTable.detailsError"
          :route="tripTableRoute"
          :scenario-filter-result="scenarioFilterResult"
          :selected-date-range="selectedDateRange"
          :selected-weekdays="selectedWeekdays"
          :selected-weekday-mode="selectedWeekdayMode"
          :start-time="startTime"
          :end-time="endTime"
          @retry="tripTable.loadDetails('all')"
        />
      </cat-modal>

      <cat-modal
        v-model="showCensusDetails"
        title="Census Details"
        full-screen
      >
        <cal-census-details
          v-if="scenarioFilterResult"
          :entries="censusDetailsEntries"
          :layer-label="aggregateLayerLabel"
          :highlighted-geoid="highlightedCensusGeoid ?? undefined"
          geoid-links
          @select-geography="onSelectGeographyFromDetails"
          @clear-filter="highlightedCensusGeoid = null"
        />
      </cat-modal>

      <cat-modal
        v-model="showBufferDetails"
        title="Stop Statistical Radius — Derivation"
        full-screen
      >
        <cal-census-details
          v-if="bufferDetailsPayload"
          :key="bufferDetailsPayload.entityId"
          :entries="bufferEntries"
          :header-props="bufferHeaderProps"
          :apportionment-summary="bufferApportionment"
          :filename-prefix="bufferFilenamePrefix"
          show-map
          :map-loading="bufferGeometryLoading"
          :map-error="bufferGeometryError"
          @load-geometry="loadBufferGeometry"
        />
      </cat-modal>
    </template>
  </NuxtLayout>
</template>

<script lang="ts" setup>
import { computed, defineAsyncComponent, nextTick, reactive, ref, shallowRef, watch } from 'vue'
import type { LocationQuery } from 'vue-router'
import { useLazyQuery } from '@vue/apollo-composable'
import { useBufferDetails } from '~/composables/useBufferDetails'
import { createTripDetailsStore, useTripPanel } from '~/composables/useTripPanel'
import type { TripDetailsTab } from '~/components/cal/trip-details.vue'
import type { TransferReportSection, TransferReportView } from '~/components/cal/transfer/report.vue'
import type { DatagridView } from '~/components/cal/datagrid.vue'
import { transferSubjectFromKey, transferSubjectKey, useSubjectTransfers, type TransferStopEdits } from '~/composables/useSubjectTransfers'
import { useUrlQuery } from '~/composables/useUrlQuery'
import { useUploadedGeography } from '~/composables/useUploadedGeography'
import { memoryQuery, querySource, sharedKeysSource } from '~/composables/pendingQuery'
import { COMPARISON_SHARED_KEYS, createScenarioParams } from '~/composables/scenarioParams'
import { fetchModeBackend, sameInputValues } from '~/composables/scenarioInputs'
import { useScenario } from '~/composables/useScenario'
import { confirmDiscard, useNavGuard } from '~/composables/useNavGuard'
import { useToastNotification } from '~/composables/useToastNotification'
import { useAccessComparison } from '~/composables/useAccessComparison'
import { fvidsForVersions, geographyBboxQuery } from '~~/src/tl'
import type {
  CensusDataset,
  CensusGeography,
  StopGeoAggregateCsv,
} from '~~/src/tl'
import {
  type Bbox,
  type Point,
  type Feature,
  type AgencyFilterItem,
  type MapCamera,
  convertBbox,
  formatAcsDatasetLabel,
  censusPanelAnalysisArea,
  censusPanelGeography,
  censusGeographyMapToEntries,
  type CensusGeographyEntry,
  QUERY_PANEL_WIDTH,
  FILTER_COLLAPSED_WIDTH,
  FILTER_EXPANDED_WIDTH,
  STOP_CLUSTER_CHAINED_MAX_STOPS,
  STOP_CLUSTER_DEFAULT_DISTANCE,
  fmtDate,
  fmtDateRange,
  queryAreaLabel,
  savedQueryDocument,
  type SaveAssetRequest,
  type SavedQuery,
  type SavedQueryDocument,
  type SavedQueryMetadata,
} from '~~/src/core'
import { useApiEndpoint, useRouter } from '#imports'
import { clusterDisplayName, type StopCluster, type TransferRose, type TripSubject, decodeTransferSettings, encodeTransferSettings, crossrefReportTab, displayModeForReportTab, type CrossrefRequest, type CrossrefTarget, type InputCheck, type ReportTab, type ScenarioFilterResult } from '~~/src/scenario'

// The URL's query, and the scenario parameters it holds. Components and
// composables below the page take the parameters they use from here.
const urlQuery = useUrlQuery()
const { query, setQuery } = urlQuery
const scenarioParams = createScenarioParams(urlQuery)
// The file being uploaded on the Query tab, which the URL can't hold
const { upload: sessionUpload } = useUploadedGeography()
const {
  choroplethElement,
  showBbox,
  unitSystem,
  dataDisplayMode,
  geomLayer,
  onlyWithStops,
} = scenarioParams.display
const {
  bbox,
  cannedBbox,
  startDate,
  endDate,
  geographyIds,
  geomSource,
  geoDatasetName,
  tableDatasetName,
  savedGeographies,
  inputValues,
  pinScenarioInputs,
} = scenarioParams.inputs
const {
  showAggAreas,
  aggClipMode,
  stopBufferRadius,
  clusterDistance,
  clusterMembership,
} = scenarioParams.fetchSettings
const {
  startTime,
  endTime,
  selectedWeekdays,
  selectedWeekdayMode,
  fixedRouteEnabled,
  flexServicesEnabled,
} = scenarioParams.filters

// Whether runs fetch through the BFF or straight from the browser, and which
// backend answers the browser's GraphQL requests.
const fetchMode = scenarioParams.inputs.fetchMode

// The scenario the parameters describe: its query area, its run, and what the
// map and reports draw from its results.
const {
  scenarioData,
  scenarioFilterResult,
  scenarioConfig,
  inputsMatchRun,
  runInputs,
  selectedDateRange,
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
  loadingData,
  loadingProgress,
  showLoadingModal,
  error,
  requestErrors,
  failed: scenarioFailed,
  phasePlan: scenarioPhasePlan,
  phaseFractions: scenarioPhaseFractions,
  stopDepartureCount,
  refetchInFlight,
  runInFlight,
  preflight: preflightScenario,
  runQuery: runScenarioQuery,
  clear: clearScenarioData,
} = useScenario({ scenarioParams, fetchMode, upload: sessionUpload })

// Another query, loaded beside the URL's to compare. Its parameters are held
// in memory, and it takes the settings in COMPARISON_SHARED_KEYS from the URL,
// so both maps display alike. Its scenario sits idle until a comparison loads.
const { store: comparisonStore, pending: comparisonQuery } = memoryQuery()
const comparisonParams = createScenarioParams(sharedKeysSource(querySource(comparisonQuery), urlQuery, COMPARISON_SHARED_KEYS))
const { stopBufferRadius: comparisonStopBufferRadius } = comparisonParams.fetchSettings
const { fixedRouteEnabled: comparisonFixedRouteEnabled } = comparisonParams.filters
const comparison = reactive(useScenario({ scenarioParams: comparisonParams, fetchMode }))

definePageMeta({
  layout: false
})

const router = useRouter()

// Clears all loaded scenario state
function clearScenario () {
  clearScenarioData()
  exitComparison()
  exportFeatures.value = []
  resetCrossref()
  querySubmitted.value = false
  closeTripPanel()
  selectedAggregationGeoid.value = null
  showTripTable.value = false
  // Shared with the trip table, so this forgets both views' details.
  clearTripPanelDetails()
}

// Loaded results, and trip details kept across runs, come from one backend, so
// a switch to or from the hybrid backend clears them.
watch(() => fetchModeBackend(fetchMode.value), () => { clearScenario() })

// Resets the query and the Transfer Analyst for a new query
function resetScenario () {
  clearScenario()
  // Its access analysis ran against this query: a new one starts without it.
  access.close()
  setQuery({ transferAt: undefined, transferStops: undefined, transferDate: undefined })
  transfers.settings = decodeTransferSettings(undefined)
  transferView.value = 'summary'
}

// Loaded results, and runs in progress, ask before the user discards them.
// Each analysis guards its own.
useNavGuard({
  kind: 'query',
  running: () => runInFlight.value > 0 || comparison.runInFlight > 0,
  hasResults: () => !!scenarioData.value,
})

/////////////////
// Query and filter panels
/////////////////

// Track whether a query has been submitted — stops map extent from updating bbox
const querySubmitted = ref(false)

// Reset querySubmitted when the user picks a different canned bbox so the
// new bbox value takes effect rather than the stale explicit bbox.
watch(cannedBbox, () => { querySubmitted.value = false })

// Runs on explore event from query (when user clicks "Run Query"). The
// modal/toast lifecycle is the shared one in useScenarioStream. A query that
// can't run stays on the Query tab, with a notice that says why.
const runQuery = async () => {
  reportCheck(await runScenarioQuery('Browsing query data loaded successfully!', () => {
    querySubmitted.value = true
    resetCrossref()
    activeTab.value = { tab: 'map', sub: '' }
  }))
}

// Preflights the page's query for a report run. Resolves to whether the
// report may run.
async function preflightReport (): Promise<boolean> {
  return reportCheck(await preflightScenario())
}

// Shows a failed check's error or problems. Returns whether the check passed.
function reportCheck (check: InputCheck): boolean {
  if ('error' in check) {
    showToast(check.error, 'danger')
    return false
  }
  if (check.problems.length > 0) {
    queryNotice.value = {
      title: 'This query can\'t run as it is',
      message: 'Change these on the Query tab before you run the query:',
      problems: check.problems,
    }
    return false
  }
  return true
}

// Why a query can't run as it is, or a heads-up about an edit to the page's
// query
interface QueryNotice {
  title: string
  message: string
  problems?: string[]
  detail?: string
  action?: { label: string, run: () => void }
}
const queryNotice = shallowRef<QueryNotice | null>(null)

function runNoticeAction () {
  const action = queryNotice.value?.action
  queryNotice.value = null
  action?.run()
}

// A frozen query's feed versions match its area and dates as saved, so the
// first edit to those or another input gets a heads-up. A change to the
// versions themselves, as when another query opens, isn't such an edit.
let headsUpShownFor: string | null = null
watch(inputValues, (now, before) => {
  const frozenSet = now.fvids ?? ''
  if (now.fvidsOnly !== 'true' || before.fvidsOnly !== 'true' || now.fvids !== before.fvids
    || frozenSet === headsUpShownFor || sameInputValues(now, before)) {
    return
  }
  headsUpShownFor = frozenSet
  queryNotice.value = {
    title: 'Feed versions stay frozen',
    message: 'This query runs only the feed versions frozen when it was saved, which match the area and dates it had then. After this change, the query may need other versions. To choose them, use Unfreeze… on the Query tab, then the Feed Archive.',
  }
})

// Agency filter items with metadata about service types
// Uses raw scenarioData (not filtered scenarioFilterResult) so ALL agencies appear
// in the filter list, even if their routes are currently filtered out
const agencyFilterItems = computed((): AgencyFilterItem[] => {
  const agencyMap = new Map<string, AgencyFilterItem>()

  // Collect from fixed-route data (raw, unfiltered)
  for (const route of scenarioData.value?.routes || []) {
    const name = route.agency?.agency_name
    if (!name) { continue }
    const item = agencyMap.get(name) || { name, hasFixedRoute: false, hasFlex: false }
    item.hasFixedRoute = true
    agencyMap.set(name, item)
  }

  // Collect from flex data (raw, unfiltered)
  for (const feature of scenarioData.value?.flexAreas || []) {
    for (const agency of feature.properties.agencies || []) {
      const name = agency.agency_name
      if (!name) { continue }
      const item = agencyMap.get(name) || { name, hasFixedRoute: false, hasFlex: false }
      item.hasFlex = true
      agencyMap.set(name, item)
    }
  }

  return Array.from(agencyMap.values()).sort((a, b) => a.name.localeCompare(b.name))
})

/////////////////
// Census panel
/////////////////

const acsDatasetLabel = computed(() => formatAcsDatasetLabel(tableDatasetName.value))

// The aggregation area selected on the map, which the census panel describes.
const selectedAggregationGeoid = ref<string | null>(null)
function onSelectAggregation (row: Record<string, any>) {
  const geoid = row?.geoid
  selectedAggregationGeoid.value = typeof geoid === 'string' ? geoid : null
}

// A census panel's inputs for the selected geoid, in one scenario's results.
// Null when no polygon is selected or the row hasn't streamed in yet.
function censusPanelData (geoid: string | null, rows: StopGeoAggregateCsv[], result: ScenarioFilterResult | undefined) {
  if (!geoid) { return null }
  const row = rows.find(r => r.geoid === geoid)
  if (!row) { return null }
  const geo = result?.censusGeographies?.get(geoid)
  return { row, geography: geo ? censusPanelGeography(geo) : null }
}

// A panel's Analysis area tab, summed only while the panel is open: a
// statewide run makes the sums slow enough to feel on every filter change.
// Keyed on a boolean, so clicking between geographies doesn't redo them.
function analysisAreaData (open: boolean, result: ScenarioFilterResult | undefined) {
  const geos = result?.censusGeographies
  if (!open || !geos || geos.size === 0) {
    return null
  }
  return censusPanelAnalysisArea(geos)
}

const selectedPanelData = computed(() => censusPanelData(selectedAggregationGeoid.value, aggregateRows.value, scenarioFilterResult.value))
const censusPanelOpen = computed(() => selectedPanelData.value !== null)
const analysisAreaPanelData = computed(() => analysisAreaData(censusPanelOpen.value, scenarioFilterResult.value))

// The comparison map's panel: the same selection, in the comparison's results
const comparisonPanelData = computed(() => censusPanelData(selectedAggregationGeoid.value, comparison.aggregateRows, comparison.scenarioFilterResult))
const comparisonPanelOpen = computed(() => comparisonPanelData.value !== null)
const comparisonAnalysisArea = computed(() => analysisAreaData(comparisonPanelOpen.value, comparison.scenarioFilterResult))

/////////////////////////
// Event passing
/////////////////////////

// Tab handling
const activeTab = ref({ tab: 'query', sub: '' })

// CSS binding for filter expanded width (used via v-bind in <style>)
const filterExpandedWidthPx = `${FILTER_EXPANDED_WIDTH}px`

// Active panel width for map padding — tells the map how much of its left side is obscured
const activeTabPanelWidth = computed(() => {
  switch (activeTab.value.tab) {
    case 'query': return QUERY_PANEL_WIDTH
    case 'filter': return activeTab.value.sub ? FILTER_EXPANDED_WIDTH : FILTER_COLLAPSED_WIDTH
    default: return 0 // 'map', 'report', 'analysis'
  }
})

// Advanced report query parameter support
const advancedReport = computed({
  get () {
    return query.value.advancedReport?.toString() || ''
  },
  set (v: string) {
    setQuery({ advancedReport: v || undefined })
  }
})

// showBboxOnMap controls the bbox outline — visible when the filter toggle is on or on the query tab
const showBboxOnMap = computed(() => showBbox.value || activeTab.value.tab === 'query')

// displayEditBboxMode controls drag handles — only on query tab before query submission
watch([activeTab, geomSource, querySubmitted], () => {
  displayEditBboxMode.value = activeTab.value.tab === 'query' && geomSource.value === 'bbox' && !querySubmitted.value
})

const displayEditBboxMode = ref(activeTab.value.tab === 'query' && (query.value.geomSource?.toString() || 'bbox') === 'bbox')

// Initialize active tab based on advancedReport query parameter
onMounted(() => {
  if (advancedReport.value) {
    activeTab.value = { tab: 'analysis', sub: '' }
  }
})

// Watch for changes in advancedReport to sync tab state
watch(advancedReport, (newValue) => {
  if (newValue) {
    activeTab.value = { tab: 'analysis', sub: '' }
  }
})

interface Tab {
  tab: string
  sub: string
}

function setTab (tab: Tab) {
  // Choosing the open tab closes it
  const v = activeTab.value.tab === tab.tab ? { tab: 'map', sub: '' } : tab

  // An analysis goes with its tab
  if (activeTab.value.tab === 'analysis' && !confirmDiscard('analysis')) {
    return
  }

  activeTab.value = v

  // Clear advancedReport when switching away from analysis tab
  if (v.tab !== 'analysis' && advancedReport.value) {
    advancedReport.value = ''
  }
}

/////////////////////////////
// Other setters
/////////////////////////////

// We need to keep reference to the map extent
const mapExtent = ref<Bbox>()

const mapExtentCenter = computed((): Point | undefined => {
  const bbox = mapExtent.value
  if (bbox?.valid) {
    return {
      lon: (bbox.ne.lon + bbox.sw.lon) / 2,
      lat: (bbox.ne.lat + bbox.sw.lat) / 2
    }
  }
  return undefined
})

// A map-extent link's bbox is the area it was run on. The map fits to it on
// load, and that fit's padded viewport, like any resize before the user moves
// the map, depends on the window and mustn't replace it. Once the user moves
// the map, or switches to map-extent mode, the visible extent is the area.
let holdLinkedExtent = geomSource.value === 'mapExtent' && !!query.value.bbox

watch(geomSource, () => {
  holdLinkedExtent = false
  if (geomSource.value === 'mapExtent' && mapExtent.value) {
    bbox.value = mapExtent.value
  }
})

async function setMapExtent (v: Bbox, userInitiated: boolean) {
  mapExtent.value = v
  if (userInitiated) {
    holdLinkedExtent = false
  }
  // Only update bbox from map extent before a query has been submitted
  if (geomSource.value === 'mapExtent' && !querySubmitted.value && !holdLinkedExtent) {
    bbox.value = mapExtent.value
  }
}

/////////////////////////
// Viewport geography selection
/////////////////////////

// Fetch census geographies visible in the current map viewport
// Active only when in adminBoundary mode and before query submission
const VIEWPORT_GEO_LIMIT = 1000
const viewportGeoVars = computed(() => {
  const extent = mapExtent.value
  if (!extent?.valid || geomSource.value !== 'adminBoundary' || querySubmitted.value) {
    return null
  }
  // Pad the bbox by 30% so geographies at the edges are included
  const lonPad = (extent.ne.lon - extent.sw.lon) * 0.15
  const latPad = (extent.ne.lat - extent.sw.lat) * 0.15
  const paddedExtent: Bbox = {
    valid: true,
    sw: { lon: extent.sw.lon - lonPad, lat: extent.sw.lat - latPad },
    ne: { lon: extent.ne.lon + lonPad, lat: extent.ne.lat + latPad },
  }
  return {
    dataset_name: geoDatasetName.value,
    layer: geomLayer.value,
    bbox: convertBbox(paddedExtent),
    limit: VIEWPORT_GEO_LIMIT,
  }
})

const {
  result: viewportGeoResult,
  loading: viewportGeoLoading,
  load: viewportGeoLoad,
  refetch: viewportGeoRefetch,
} = useLazyQuery<{ census_datasets: CensusDataset[] }>(
  geographyBboxQuery,
  () => viewportGeoVars.value ?? {},
  {
    debounce: 300,
    keepPreviousResult: true,
  }
)

// load() returns true only on first invocation; after that we need refetch()
let viewportGeoLoaded = false
watch(viewportGeoVars, (vars) => {
  if (vars) {
    if (!viewportGeoLoaded) {
      viewportGeoLoad(geographyBboxQuery)
      viewportGeoLoaded = true
    } else {
      viewportGeoRefetch()
    }
  }
})

// All geographies visible in the viewport
const viewportGeographies = computed((): CensusGeography[] => {
  if (geomSource.value !== 'adminBoundary' || querySubmitted.value) {
    return []
  }
  const ret: CensusGeography[] = []
  for (const ds of viewportGeoResult.value?.census_datasets || []) {
    for (const geo of ds.geographies || []) {
      ret.push(geo)
    }
  }
  return ret
})

// Toggle a geography's selection state (called when user clicks a geography on the map)
function toggleGeography (geographyId: number) {
  const ids = [...geographyIds.value]
  const idx = ids.indexOf(geographyId)
  if (idx >= 0) {
    ids.splice(idx, 1)
  } else {
    ids.push(geographyId)
  }
  geographyIds.value = ids
}

function clearGeographies () {
  geographyIds.value = []
}

// Fit map to selected geographies: once when the page opens on a link that
// names some, and then only on explicit user request, by the "Show on map"
// button or picking a geography from the search.
const fitOverlayKey = ref(0)
const geographyFitPending = ref(false)
function fitToGeographies () {
  geographyFitPending.value = true
}

// A newly picked geography's geometry arrives after geographyIds changes, so
// a fit request waits until censusGeographiesSelected matches the selection.
// An uploaded or saved polygon is ready once it's there.
const selectedGeographiesLoaded = computed(() => {
  if (queryPolygon.value) {
    return true
  }
  const loaded = new Set(censusGeographiesSelected.value.map(g => g.id))
  return loaded.size === queryGeographyIds.value.length && queryGeographyIds.value.every(id => loaded.has(id))
})
// Loading a saved geography, or a changed upload, shows it, as picking a
// boundary from the search does
watch([savedGeographyLoads, queryPolygon], ([loads, polygon], [prevLoads, prevPolygon]) => {
  if (loads !== prevLoads || (polygon && polygon !== prevPolygon)) {
    fitToGeographies()
  }
})
watch([geographyFitPending, selectedGeographiesLoaded], ([pending, loaded]) => {
  if (pending && loaded) {
    geographyFitPending.value = false
    fitOverlayKey.value++
  }
})
// Once mounted, when there is a map to fit
onMounted(() => {
  if (geomSource.value === 'adminBoundary' && queryGeographyIds.value.length > 0) {
    fitToGeographies()
  }
})

////////////////////////////
// Result views
////////////////////////////

const showCensusDetails = ref(false)
const highlightedCensusGeoid = ref<string | null>(null)
function openCensusDetails (geoid?: string) {
  highlightedCensusGeoid.value = geoid ?? null
  showCensusDetails.value = true
}
// Clear the geoid filter whenever the modal closes so the next open from
// the legend starts unfiltered.
watch(showCensusDetails, (open) => {
  if (!open) { highlightedCensusGeoid.value = null }
})

const censusDetailsEntries = computed<CensusGeographyEntry[]>(() => {
  const result = scenarioFilterResult.value
  if (!result?.censusGeographies) {
    return []
  }
  return censusGeographyMapToEntries(result.censusGeographies, aggClipMode.value)
})

const {
  show: showBufferDetails,
  payload: bufferDetailsPayload,
  open: openBufferDetails,
  entries: bufferEntries,
  headerProps: bufferHeaderProps,
  apportionment: bufferApportionment,
  filenamePrefix: bufferFilenamePrefix,
  geometryLoading: bufferGeometryLoading,
  geometryError: bufferGeometryError,
  loadGeometry: loadBufferGeometry,
} = useBufferDetails()

// A geography picked in the census details, shown on the map. The Reports tab
// covers the map, so it gives way; the Query and Filter panels stay open.
function onSelectGeographyFromDetails (geoid: string) {
  showCensusDetails.value = false
  if (activeTab.value.tab === 'report') {
    activeTab.value = { tab: 'map', sub: '' }
  }
  focusOnMap({ kind: 'geography', geoid })
}

// The map's marked features, which the Reports tab exports.
const exportFeatures = shallowRef<Feature[]>([])

// Fetched trip details, shared by the trip panel and the full trip table so a
// trip is fetched once whichever view asks first.
const tripDetailsStore = createTripDetailsStore()

// Trip information panel (#476), opened from a stop, route, or cluster popup.
const {
  subject: tripPanelOpenedSubject,
  resolvedSubject: tripPanelSubject,
  open: openTripPanel,
  close: closeTripPanel,
  trips: tripPanelTrips,
  rows: tripPanelRows,
  routes: tripPanelRoutes,
  title: tripPanelTitle,
  detailsLoading: tripPanelDetailsLoading,
  detailsError: tripPanelDetailsError,
  loadDetails: loadTripPanelDetails,
  clearDetails: clearTripPanelDetails,
} = useTripPanel({
  scenarioFilterResult,
  selectedDateRange,
  selectedWeekdays,
  selectedWeekdayMode,
  startTime,
  endTime,
}, tripDetailsStore)

// The panel describes the map's selection, so closing it clears that
// selection; the map in turn closes the panel when its selection goes.
const mapSelectionClearKey = ref(0)

// The full trip table, opened with the panel's subject or a Reports row's.
// Its own instance, not the panel's: a Reports row selects nothing on the map,
// and the panel describes the map's selection.
// A route's trips its report leaves out, listed too; off for each new subject.
const tripTableIncludeExcluded = ref(false)
const tripTable = reactive(useTripPanel({
  scenarioFilterResult,
  selectedDateRange,
  selectedWeekdays,
  selectedWeekdayMode,
  startTime,
  endTime,
  includeExcluded: () => tripTableIncludeExcluded.value,
}, tripDetailsStore))
const showTripTable = ref(false)
// Opened from the panel, the table goes with the panel's selection.
let tripTableFromPanel = false
const tripTableTab = ref<TripDetailsTab>('trips')
// A route subject's route, for its calculation and stop tabs.
const tripTableRoute = computed(() => {
  const s = tripTable.resolvedSubject
  return s?.kind === 'route' ? tripTable.routes.get(s.routeId) : undefined
})
// A route's title names its agency too, as routes from different agencies can
// share a name.
const tripTableTitle = computed(() => {
  const agency = tripTableRoute.value?.agency?.agency_name
  return `Trips for: ${tripTable.title}${agency ? ` · ${agency}` : ''}`
})
watch(tripPanelOpenedSubject, () => {
  if (tripTableFromPanel) {
    showTripTable.value = false
  }
})
// Every trip's details while the Trips tab is shown, as the filters change its
// trips; a route opened on its calculations or stops fetches none until then.
watch([() => tripTable.trips, showTripTable, tripTableTab], () => {
  if (showTripTable.value && tripTableTab.value === 'trips') {
    tripTable.loadDetails('all')
  }
})

// Transfers at a stop or cluster, in the Reports tab's Transfer Analyst:
// picked there, or opened from a map popup, the trip panel, or a Stop
// Clusters row.
const reportTab = ref<ReportTab>('routes')
// Loaded when first shown, as it brings Observable Plot, which no other view
// uses.
const CalTransferReport = defineAsyncComponent(() => import('~/components/cal/transfer/report.vue'))
// The subject ("transferAt") and its stop edits ("transferStops": "+id",
// "-id") live in the URL, so a link shares the analysis. A new subject starts
// from its own stops and clears the trip filters, which could also hide its
// trips.
const transferSubject = computed({
  get: () => query.value.transferAt?.toString() ?? '',
  set: (v: string) => {
    if (v !== transferSubject.value) {
      transfers.settings = { ...transfers.settings, excludedFrom: [], excludedTo: [] }
    }
    setQuery({ transferAt: v || undefined, transferStops: undefined })
  },
})
// The date shown ("transferDate"), in the URL too.
const transferDate = computed({
  get: () => query.value.transferDate?.toString() || undefined,
  set: (v: string | undefined) => { setQuery({ transferDate: v || undefined }) },
})
const transferStopEdits = computed<TransferStopEdits>({
  get: () => {
    const parts = (query.value.transferStops?.toString() ?? '').split(',').filter(Boolean)
    const ids = (sign: string) => parts.filter(p => p.startsWith(sign)).map(p => Number(p.slice(1))).filter(Number.isFinite)
    return { added: ids('+'), removed: ids('-') }
  },
  set: ({ added, removed }) => {
    const value = [...added.map(id => `+${id}`), ...removed.map(id => `-${id}`)].join(',')
    setQuery({ transferStops: value || undefined })
  },
})
const transfers = reactive(useSubjectTransfers({
  subject: () => transferSubjectFromKey(transferSubject.value),
  scenarioFilterResult,
  selectedDateRange,
  selectedWeekdays,
  selectedWeekdayMode,
  startTime,
  endTime,
  active: () => activeTab.value.tab === 'report' && reportTab.value === 'transfers',
  stopEdits: transferStopEdits,
  selectedDate: transferDate,
}, tripDetailsStore))
// The query's area: the chosen boundaries, or the bounding box.
const transferExtent = computed((): GeoJSON.Feature[] => {
  if (geographyIds.value.length > 0) {
    return (censusGeographiesSelected.value || [])
      .filter(g => g.geometry)
      .map(g => ({ type: 'Feature' as const, geometry: g.geometry as GeoJSON.Geometry, properties: {} }))
  }
  const b = bbox.value
  if (!b?.valid) {
    return []
  }
  const ring = [[b.sw.lon, b.sw.lat], [b.ne.lon, b.sw.lat], [b.ne.lon, b.ne.lat], [b.sw.lon, b.ne.lat], [b.sw.lon, b.sw.lat]]
  return [{ type: 'Feature', geometry: { type: 'Polygon', coordinates: [ring] }, properties: {} }]
})
const transferView = ref<TransferReportView>('summary')
// The Compass view's flows, worked out only while it shows.
const EMPTY_ROSE: TransferRose = { places: [], flows: [], from: new Map(), to: new Map() }
const transferSection = ref<TransferReportSection>()
// A link to the analysis as shown: the current URL, which holds the subject,
// its stops, the date, and the times, plus the view and any settings that
// differ from the defaults, read once when the link opens.
function transferShareUrl (): string {
  const url = new URL(window.location.href)
  const settings = encodeTransferSettings(transfers.settings)
  for (const [key, value] of [['transferView', transferView.value === 'summary' ? undefined : transferView.value], ['transferSettings', settings]] as const) {
    if (value) {
      url.searchParams.set(key, value)
    } else {
      url.searchParams.delete(key)
    }
  }
  return url.href
}
if (query.value.transferView || query.value.transferSettings) {
  const shared = query.value.transferView?.toString()
  if (shared === 'individual' || shared === 'compass') {
    transferView.value = shared
  }
  if (query.value.transferSettings) {
    transfers.settings = decodeTransferSettings(query.value.transferSettings.toString())
  }
  setQuery({ transferView: undefined, transferSettings: undefined })
}
if (query.value.transferAt) {
  reportTab.value = 'transfers'
}
// Turns stop clustering on at its default distance, which refetches only the
// clusters and keeps the rest of the scenario.
function enableClusters () {
  clusterDistance.value = STOP_CLUSTER_DEFAULT_DISTANCE
}
// The largest cluster, when chaining has made it too large and the user hasn't
// kept chaining at this distance or a longer one. Shown once nothing is
// loading, so it never covers the loading modal.
const chainingKeptAt = ref(0)
const excessiveCluster = computed((): StopCluster | undefined => {
  if (clusterMembership.value !== 'chained' || clusterDistance.value <= chainingKeptAt.value || runInFlight.value > 0 || refetchInFlight.value > 0) {
    return undefined
  }
  const largest = (scenarioData.value?.stopClusters ?? []).reduce<StopCluster | undefined>((max, c) => (max && max.memberStopIds.length >= c.memberStopIds.length ? max : c), undefined)
  return largest && largest.memberStopIds.length > STOP_CLUSTER_CHAINED_MAX_STOPS ? largest : undefined
})
function keepChaining () {
  if (excessiveCluster.value) {
    chainingKeptAt.value = clusterDistance.value
  }
}
// Opens the Transfer Analyst at a subject, with the settings closed so the
// results show first; the Stops & platforms button counts a cluster's stops.
function openTransfers (subject: TripSubject) {
  // The same subject again keeps its stop edits.
  const key = transferSubjectKey(subject)
  if (key !== transferSubject.value) {
    transferSubject.value = key
  }
  transferSection.value = undefined
  reportTab.value = 'transfers'
  activeTab.value = { tab: 'report', sub: '' }
}
function showTrips (subject: TripSubject, fromPanel: boolean, tab: TripDetailsTab = 'trips') {
  tripTable.open(subject)
  tripTableFromPanel = fromPanel
  tripTableTab.value = tab
  tripTableIncludeExcluded.value = false
  showTripTable.value = true
  // Also asked for here: reopening on the same subject changes nothing the
  // watch below sees. Details already asked for are not fetched again.
  if (tab === 'trips') {
    tripTable.loadDetails('all')
  }
}
function openTripTable (tab: TripDetailsTab = 'trips') {
  if (tripPanelOpenedSubject.value) {
    showTrips(tripPanelOpenedSubject.value, true, tab)
  }
}
function openReportTrips (subject: TripSubject, tab: TripDetailsTab = 'trips') {
  showTrips(subject, false, tab)
}
function onTripPanelClose () {
  closeTripPanel()
  mapSelectionClearKey.value++
}

// Access analysis (#486): what a rider reaches from a place, or what reaches
// it, run against the loaded browse query's start date, and opened from a
// stop's popup or the map's right-click menu (useAccessAnalysis.ts). It
// shares the sidebar with the trip panel: opening one closes the other.
// Two can be compared on a split map (useAccessComparison.ts).
const { access, accessMapState, accessComparison } = useAccessComparison({
  source: urlQuery,
  date: computed(() => runInputs.value?.startDate),
  endDate: computed(() => runInputs.value?.endDate),
  startTime,
  selectedRouteTypes: scenarioParams.filters.selectedRouteTypes,
  endpoint: useApiEndpoint('/routing/isochrone', 'default'),
  beforeOpen: () => {
    if (tripPanelOpenedSubject.value) {
      onTripPanelClose()
    }
  },
})
// Kept, not only shown: one hidden while a run loads, or after one fails,
// would come back beside the trip panel with the next run.
watch(tripPanelOpenedSubject, (subject) => {
  if (subject && access.kept) {
    access.close()
  }
})

// Cross-referencing the map and the Reports tables (#44). Each table's filter,
// sort and page, kept here because the Reports tab unmounts while the map is
// shown, so a trip to the map and back finds the table as it was.
const reportTableViews = ref<Partial<Record<ReportTab, DatagridView>>>({})
const reportSeveralAgenciesOnly = ref(false)
// The row last shown from either side, highlighted in its table; and, set
// from the map, a request to bring it into view, cleared once done.
const tableHighlight = shallowRef<CrossrefTarget | null>(null)
const tableRevealKey = ref<number>()
// A feature for the map to select and bring into view.
const mapFocus = shallowRef<CrossrefRequest | null>(null)
let crossrefCount = 0
const { showToast } = useToastNotification()

// "See in data table": its table, with the map showing the same kind of
// feature as the report's tabs do, and its row brought into view.
function seeInTable (target: CrossrefTarget) {
  const tab = crossrefReportTab(target)
  const mode = displayModeForReportTab(tab, dataDisplayMode.value)
  if (mode) {
    dataDisplayMode.value = mode
  }
  reportTab.value = tab
  tableHighlight.value = target
  tableRevealKey.value = ++crossrefCount
  activeTab.value = { tab: 'report', sub: '' }
}

// "See on map": the feature selected and in view, its row kept highlighted
// for the way back.
function seeOnMap (target: CrossrefTarget) {
  tableHighlight.value = target
  tableRevealKey.value = undefined
  activeTab.value = { tab: 'map', sub: '' }
  focusOnMap(target)
}

// Selects a feature on the map and brings it into view. A geography shows on
// the aggregation overlay, turned on for it, and opens its census panel; a
// flex area turns on flex services, without which the map draws no flex areas.
function focusOnMap (target: CrossrefTarget) {
  if (target.kind === 'geography') {
    showAggAreas.value = true
    // While the overlay shows only geographies with stops, one without has
    // no row, so no census panel either; the selection stays as it was.
    if (onlyWithStops.value && !aggregateRows.value.some(r => r.geoid === target.geoid)) {
      mapFocus.value = null
      showToast('Not drawn on the map while it shows only geographies with stops', 'warning')
      return
    }
    selectedAggregationGeoid.value = target.geoid
    // The overlay leaves out an area its clip doesn't reach; its census
    // panel still opens.
    if (!choroplethAggregateData.value.some(r => r.geoid === target.geoid)) {
      mapFocus.value = null
      showToast('Not drawn on the map with the current clipping mode', 'warning')
      return
    }
  } else {
    // One selection at a time on the map.
    selectedAggregationGeoid.value = null
    if (target.kind === 'flex') {
      flexServicesEnabled.value = true
    }
  }
  mapFocus.value = { target, key: ++crossrefCount }
}

// A row is brought into view on the visit that asked for it, not a later one.
watch(() => activeTab.value.tab, (tab) => {
  if (tab !== 'report') {
    tableRevealKey.value = undefined
  }
})

// A new run's tables start fresh.
function resetCrossref () {
  reportTableViews.value = {}
  reportSeveralAgenciesOnly.value = false
  tableHighlight.value = null
  tableRevealKey.value = undefined
  mapFocus.value = null
}

// Once the scenario finishes loading, drop a Transfer Analyst subject it
// lacks (from a link for another area or older data, say), with its stop
// edits. Check the stops and clusters as loaded, not as filtered, so a
// subject that a filter leaves without service stays. So does a stop that
// leaves with a hidden duplicate route: the analyst shows it with no stops
// picked, and it comes back with its stop edits once that route shows again.
watch(() => [scenarioData.value, scenarioData.value?.stops.length, scenarioData.value?.stopClusters?.length, runInFlight.value, refetchInFlight.value] as const, ([data, _stops, _clusters, running, refetching]) => {
  const subject = transferSubjectFromKey(transferSubject.value)
  if (!subject || !data || running > 0 || refetching > 0) {
    return
  }
  const known = subject.kind === 'stop'
    ? data.stops.some(s => s.id === subject.stopId)
    : subject.kind === 'cluster' && (data.stopClusters ?? []).some(c => c.id === subject.clusterId)
  if (!known) {
    transferSubject.value = ''
  }
})

//////////////////////
// Comparison
//////////////////////

// The query on the right-hand map, while comparing
const comparisonName = ref<string>()
const comparing = computed(() => comparisonName.value !== undefined)
// Two maps side by side: another query's, or this query's with a second
// access analysis
const mapsSplit = computed(() => comparing.value || accessComparison.comparing)

// An access comparison's two analyses, while there is one
const accessPair = computed(() => {
  const second = accessComparison.second
  return access.params && second.params
    ? {
        a: { label: 'A', analysis: access, status: accessStatus(access), stopName: access.stopName, request: access.request },
        b: { label: 'B', analysis: second, status: accessStatus(second), stopName: second.stopName, request: accessComparison.request },
      }
    : undefined
})

function accessStatus ({ showLoading: loading, error, empty, cancelled }: typeof access) {
  return { loading, error, empty, cancelled }
}

// Once neither area is still on its way, and there's one to zoom to
const canZoomToAccess = computed(() => {
  const analyses = [access, accessComparison.second]
  return analyses.every(a => a.bands.length > 0 || a.empty || a.error || a.cancelled) && analyses.some(a => a.download)
})

// Splits the map to compare access analyses, with the open one's area in view
async function compareAccess () {
  activeTab.value = { tab: 'map', sub: '' }
  // An open popup would offer what leads away from the maps
  mapSelectionClearKey.value++
  accessComparison.start()
  await nextTick()
  access.zoom()
}
const showComparisonPicker = ref(false)

// The view both maps share while comparing: the current map's last view
// until then, so the comparison's map opens on the current view.
const linkedCamera = shallowRef<MapCamera>()

// Loads a query beside the URL's, and runs the comparison. A query that
// can't run gets a notice that offers to open the query in a new tab.
async function compareQuery (name: string, query: LocationQuery) {
  showComparisonPicker.value = false
  accessComparison.stop()
  // The previous comparison goes, rather than stay on the map while this
  // one's area loads
  comparison.clear()
  comparisonStore.value = query
  comparisonName.value = name
  activeTab.value = { tab: 'map', sub: '' }
  const check = await comparison.runQuery(`Loaded "${name}" to compare`)
  if ('error' in check) {
    showToast(`Couldn't compare "${name}". ${check.error}`, 'danger')
    exitComparison()
  } else if (check.problems.length > 0) {
    exitComparison()
    queryNotice.value = {
      title: `"${name}" can't run as it is`,
      message: `These keep "${name}" from running:`,
      problems: check.problems,
      detail: 'To change them, open it in a new tab. Your query and its results stay on this page.',
      action: { label: 'Open it in a new tab', run: () => openQuery(query) },
    }
  }
}

// Opens a query in a new tab, which starts from a fresh state. The tab keeps
// the session's fetch mode.
function openQuery (opened: LocationQuery) {
  window.open(router.resolve({ path: '/tne', query: { ...opened, fetchMode: query.value.fetchMode } }).href, '_blank', 'noopener')
}

function exitComparison () {
  comparison.clear()
  comparisonQuery.discard()
  comparisonStore.value = {}
  comparisonName.value = undefined
}

// Closable once a scenario reports a failure, which stays on screen
const loadingModalClosable = computed(() =>
  (showLoadingModal.value && scenarioFailed.value)
  || (comparison.showLoadingModal && comparison.failed))

// Closes the failure reports. A scenario still loading stays on screen, so a
// failure it reports later is seen.
function closeLoadingModal () {
  if (scenarioFailed.value) {
    showLoadingModal.value = false
  }
  if (comparison.failed) {
    comparison.showLoadingModal = false
    // A comparison whose run loaded nothing closes with its failure report,
    // rather than stay open on an empty map
    if (!comparison.scenarioData && comparison.runInFlight === 0) {
      exitComparison()
    }
  }
}

//////////////////////
// Saved queries
//////////////////////

const showSaveQueryModal = ref(false)

// Why Save query can't save the query, or empty if it can. A custom area must
// be saved boundaries: the URL can't hold a file being uploaded.
const saveQueryBlocker = computed((): string => {
  if (geomSource.value === 'custom' && sessionUpload.value?.result) {
    return 'save its uploaded boundary first'
  }
  if (geomSource.value === 'custom' && savedGeographies.value.length === 0) {
    return 'choose its area first'
  }
  return inputsMatchRun.value ? '' : 'run the query again'
})

// What Save query saves: the page's URL query, listed with its area and dates.
// Built only while the modal is open.
const saveQueryRequest = computed((): SaveAssetRequest<SavedQueryMetadata, SavedQueryDocument> | null => {
  if (!showSaveQueryModal.value) {
    return null
  }
  const areaLabel = queryAreaLabel({
    geomSource: geomSource.value,
    queryAreaName: queryAreaName.value,
    censusGeographies: censusGeographiesSelected.value,
  })
  const dates = fmtDateRange(startDate.value, endDate.value)
  // The filters that are on, each with its values
  const filters = new Map<string, string[]>()
  for (const tag of filterTags.value) {
    if (tag.active && tag.label !== 'Dates') {
      filters.set(tag.label, [...(filters.get(tag.label) || []), tag.value])
    }
  }
  // A name from what sets the query apart: its area, unless it's only a box,
  // and its first filter
  const namedArea = geomSource.value === 'custom' || geomSource.value === 'adminBoundary' ? areaLabel : ''
  const firstFilter = [...filters.values()][0]?.join(', ') ?? ''
  const runVersions = scenarioData.value?.feedVersions ?? []
  return {
    defaultName: [namedArea, firstFilter, dates].filter(Boolean).join(', '),
    summary: [
      `Area: ${areaLabel}`,
      `Dates: ${dates}`,
      `Feed versions: frozen to the ${runVersions.length} this run used`,
      ...[...filters].map(([label, values]) => `${label}: ${values.join(', ')}`),
    ],
    metadata: {
      start_date: fmtDate(startDate.value) || undefined,
      end_date: fmtDate(endDate.value) || undefined,
      area_label: areaLabel,
    },
    content: savedQueryDocument(query.value, fvidsForVersions(runVersions)),
  }
})

function onQuerySaved (saved: SavedQuery) {
  showToast(`Saved "${saved.name}" to your profile`, 'success')
}

//////////////////////
// Helpers
//////////////////////

async function resetFilters () {
  await setQuery({
    selectedAgencies: undefined,
    startTime: undefined,
    endTime: undefined,
    selectedWeekdays: undefined,
    selectedWeekdayMode: undefined,
    selectedRouteTypes: undefined,
    frequencyUnder: undefined,
    frequencyOver: undefined,
    stopVisitsUnder: undefined,
    stopVisitsOver: undefined,
    hideDuplicateRoutes: undefined,
    // Retired with the "single routes" toggle; cleared so it does not linger
    // in bookmarked or shared URLs.
    calculateFrequencyMode: undefined,
    fareCategories: undefined,
    fareMax: undefined,
    fareMin: undefined,
    // Retired with the disabled fare threshold stubs (#454).
    maxFareEnabled: undefined,
    maxFare: undefined,
    minFareEnabled: undefined,
    minFare: undefined,
    unitSystem: undefined,
    hideUnmarked: undefined,
    baseMap: undefined,
    fixedRouteEnabled: undefined,
    flexServicesEnabled: undefined,
    flexAdvanceNotice: undefined,
    flexAreaTypesSelected: undefined,
    flexRiderEligibility: undefined,
    flexColorBy: undefined,
    stopBufferRadius: undefined,
    stopBufferLayer: undefined,
    // The Map Display panel, so a cleared scenario doesn't inherit an overlay
    // configured for the last one.
    showAggAreas: undefined,
    aggClip: undefined,
    aggregateLayer: undefined,
    choroplethElement: undefined,
    shadeByDensity: undefined,
    onlyWithStops: undefined,
    showStopBuffer: undefined,
    showBbox: undefined,
    dataDisplayMode: undefined,
  })
}

// Left-rail navigation. Filter, Map and Report require a loaded scenario, and
// a comparison leaves only Map available. The disabled styling and labels
// derive from railItemBlock, so the buttons render from one template.
interface RailItem { tab: string, icon: string, label: string, requiresScenario: boolean }
const menuRailItems: RailItem[] = [
  { tab: 'query', icon: 'magnify', label: 'Query', requiresScenario: false },
  { tab: 'filter', icon: 'filter', label: 'Filter', requiresScenario: true },
  { tab: 'map', icon: 'map', label: 'Map', requiresScenario: true },
  { tab: 'report', icon: 'file-chart', label: 'Report', requiresScenario: true },
  { tab: 'analysis', icon: 'chart-scatter-plot', label: 'Analysis', requiresScenario: false },
]

// Why a rail tab is unavailable, or '' when it's available. A comparison
// shows only the maps.
function railItemBlock (item: RailItem): string {
  if (mapsSplit.value && item.tab !== 'map') {
    return 'Exit the comparison first'
  }
  if (item.requiresScenario && !scenarioFilterResult.value) {
    return 'Run a query first'
  }
  return ''
}

function itemHelper (p: string): string {
  if (activeTab.value.tab === p) {
    return 'is-active'
  }
  return 'is-secondary'
}
</script>

<style scoped lang="scss">
// Base tab content styling - shared by all tabs
.cal-tab-content {
  position: absolute;
  top: 0;
  left: 0;
  // cal-build-banner publishes its height; 0px when it is not shown.
  height: calc(100vh - var(--cal-build-banner-height, 0px));
  z-index: 1000;
  background: white;
}

// Individual tab width classes

.cal-tab-filter {

  &.has-subtab {
    width: v-bind(filterExpandedWidthPx);
    min-width: v-bind(filterExpandedWidthPx);
  }
}

.cal-tab-report {
  width: 100vw; // Report tab - full width, no map
}

.cal-tab-analysis {
  width: 100vw; // Analysis tab - full width, no map
}

// Disabled tab styling
.is-disabled {
  opacity: 0.5;
  cursor: not-allowed !important;

  // Allow hover events for tooltips but prevent clicks
  pointer-events: auto;

  // Prevent clicks by making the click handler return early
  &:active {
    transform: none !important;
  }

  .o-icon {
    color: #999 !important;
  }
}

// The map, or while comparing, the two maps side by side
.cal-map-panes {
  display: flex;
}

.cal-map-pane {
  position: relative;
  flex: 1 1 0;
  min-width: 0;

  & + & {
    border-left: 2px solid var(--bulma-border);
  }
}

// Labels over a map pane's corner
.cal-map-pane-label,
.cal-acs-vintage {
  position: absolute;
  left: 12px;
  z-index: 9;
  padding: 4px 10px;
  background: rgba(255, 255, 255, 0.92);
  border: 1px solid var(--bulma-border);
  border-radius: 4px;
  pointer-events: none;
}

// Which query each map of a query comparison shows
.cal-map-pane-label {
  top: 12px;
}

.cal-acs-vintage {
  bottom: 12px;
  font-size: 12px;
  color: var(--bulma-text);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
}
</style>
