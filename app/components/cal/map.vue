<template>
  <div class="cal-map-outer">
    <div class="cal-map-share-button">
      <cat-button icon-left="share" @click="toggleShareMenu()">
        {{ showShareMenu ? 'Close' : 'Share' }}
      </cat-button>
    </div>

    <div v-if="showShareMenu" class="cal-map-share">
      <cal-map-share
        :scenario-filter-result="scenarioFilterResult"
        :census-geographies-selected="censusGeographiesSelected"
        :export-features="exportFeatures"
        :access-download="props.accessDownload"
      />
    </div>

    <!-- While a click sets the isochrone's place, as before a query on the
         Map tab. The button gives the keyboard a way to the same. -->
    <div v-if="showPlaceHint" class="cal-map-place-hint box py-2 px-4 mb-0" role="status">
      <span>Click map to set origin point for access analysis.</span>
      <cat-button size="small" @click="pickMapCenter">
        Access analysis from map center
      </cat-button>
    </div>

    <!-- Slotted panels render above the legend; chrome shared via cat-msg. -->
    <div class="cal-map-sidebar">
      <slot name="sidebar-top" />
      <cal-legend
        :open="legendOpen"
        :style-data="styleData"
        :has-data="hasData"
        :data-display-mode="dataDisplayMode"
        :hide-unmarked="hideUnmarked"
        :is-all-day-mode="isAllDayMode"
        :unit-system="unitSystem"
        :geom-source="geomSource"
        :query-area="props.mode.queryArea"
        :has-boundary="!!props.queryPolygon || props.censusGeographiesSelected.length > 0"
        :flex-enabled="flexServicesEnabled"
        :flex-color-by="flexColorBy"
        :flex-style-data="flexStyleData"
        :has-flex-data="hasFlexData"
        :show-agg-areas="showAggAreas"
        :has-choropleth-data="!!(props.choroplethFeatures && props.choroplethFeatures.length > 0)"
        :choropleth-classification="props.choroplethClassification"
        :has-cluster-data="hasClusterData"
        :isochrone-arrive-by="props.isochroneArriveBy"
        @view-details="emit('viewCensusDetails')"
        @update:open="onLegendToggle"
      />
    </div>

    <cal-map-viewer-ts
      map-class="tall"
      :center="centerPoint"
      :zoom="14"
      :initial-bounds="bbox"
      :overlay-features="overlayFeatures"
      :stop-buffer-features="props.stopBufferFeatures || []"
      :choropleth-features="props.choroplethFeatures || []"
      :isochrone-features="props.isochroneFeatures || []"
      :isochrone-origin="props.isochroneOrigin"
      :isochrone-arrive-by="props.isochroneArriveBy"
      :fit-isochrone-key="props.fitIsochroneKey"
      :selectable-geographies="selectableGeographies"
      :features="displayFeatures"
      :flex-features="flexFeatures"
      :cluster-features="clusterFeatures"
      :cluster-circle-features="clusterCircleFeatures"
      :cluster-line-features="clusterLineFeatures"
      :cluster-markers="clusterMarkers"
      :markers="bboxMarkers"
      :popup-features="popupFeatures"
      :selected-area-features="selectedAreaFeatures"
      :loading-stage="props.loadingStage"
      :panel-width="props.panelWidth"
      :fit-bounds-key="fitBoundsKey"
      :fit-overlay-key="props.fitOverlayKey"
      :fit-target-features="fitTargetFeatures"
      :focus-features="focusFeatures"
      :focus-key="focusKey"
      :unit-system="unitSystem"
      :is-all-day-mode="isAllDayMode"
      :camera="props.camera"
      :interaction="props.mode"
      @update:camera="emit('update:camera', $event)"
      @map-move="mapMove"
      @map-click-features="mapClickFeatures"
      @selectable-geo-click="onSelectableGeoClick"
      @selectable-geo-right-click="onSelectableGeoRightClick"
      @overlay-drag-start="onOverlayDragStart"
      @overlay-drag="onOverlayDrag"
      @overlay-drag-end="onOverlayDragEnd"
      @show-trips="handleShowTrips"
      @isochrone-from-stop="handleIsochroneFromStop"
      @isochrone-from-point="(point: Point, arriveBy: boolean) => emit('openIsochrone', point, { arriveBy })"
      @isochrone-origin-moved="(point: Point) => emit('moveIsochrone', point)"
      @place-picked="(point: Point) => emit('placePicked', point)"
      @open-transfers="handleOpenTransfers"
      @see-in-table="handleSeeInTable"
      @popup-shown="onPopupShown"
      @popup-closed="onPopupClosed"
    />
  </div>
</template>

<script setup lang="ts">
import { ref, shallowRef, computed, toRaw, watch } from 'vue'
import { useToggle } from '@vueuse/core'
import { useToastNotification } from '~/composables/useToastNotification'
import { type CensusGeography, type IsochroneDownload, type Stop, type StopGql, stopToStopCsv, type Route, type RouteGql, routeToRouteCsv, routesById } from '~~/src/tl'
import type { Bbox, Feature, Geometry, MapCamera, Point, PopupFeature, ChoroplethClassification, ClusterMemberInfo, QueryPolygon } from '~~/src/core'
import { bboxString, categoricalColors, censusGeographyStateName, routeTypeNames, flexColors, createCategoryColorScale, isPolygonal, polygonBbox } from '~~/src/core'
import { buildStyleData, clusterDisplayName, crossrefKey, flexTarget, popupFeatureTarget, visibleAgencyIds, type CrossrefRequest, type CrossrefTarget, type Matcher, type ScenarioFilterResult, type StopCluster, type TripSubject } from '~~/src/scenario'
import type { ScenarioParams } from '~/composables/scenarioParams'
import type { MapMode } from '~/composables/mapMode'

const emit = defineEmits<{
  'setMapExtent': [value: Bbox, userInitiated: boolean]
  'setDisplayFeatures': [value: Feature[]]
  'setExportFeatures': [value: Feature[]]
  'toggleGeography': [geographyId: number]
  'showTrips': [subject: TripSubject]
  // A stop's or cluster's transfers, in the Reports tab.
  'openTransfers': [subject: TripSubject]
  // The selection the trip panel describes is gone: replaced by a new map
  // click, dismissed, or dropped by the filters.
  'selectionCleared': []
  'selectAggregation': [row: Record<string, any>]
  'viewCensusDetails': []
  // A popup feature's row, in the Reports tab.
  'seeInTable': [target: CrossrefTarget]
  // The map's view when a move ends, and while linked, during the user's moves.
  'update:camera': [camera: MapCamera]
  // Open an isochrone at a point: a stop's (named), or one picked on the map.
  'openIsochrone': [point: Point, opts: { arriveBy: boolean, stopName?: string }]
  // The open isochrone's marker was dragged here.
  'moveIsochrone': [point: Point]
  // A click, or the hint's button, set the isochrone's place here: the
  // mode's place target.
  'placePicked': [point: Point]
}>()

const props = defineProps<{
  scenarioParams: ScenarioParams
  censusGeographiesSelected: CensusGeography[]
  // An uploaded or saved query area, drawn in place of the bbox or boundaries
  queryPolygon?: QueryPolygon
  // Viewport geographies for click-to-select in adminBoundary mode
  viewportGeographies?: CensusGeography[]
  scenarioFilterResult?: ScenarioFilterResult
  // Choropleth aggregation overlay
  choroplethFeatures?: Feature[]
  choroplethClassification?: ChoroplethClassification
  // Stop buffer overlay
  stopBufferFeatures?: Feature[]
  // Flex display features (pre-filtered and styled from useFlexAreas composable)
  flexDisplayFeatures?: Feature[]
  // Loading stage - allow map updates during geometry stages, skip during departures
  loadingStage?: string
  // Left padding in pixels to account for overlay panels covering the map
  panelWidth?: number
  // Increment to fit map to overlay features
  fitOverlayKey?: number
  // A panel (trip information, census) is open in the sidebar above the legend.
  sidebarPanelOpen?: boolean
  // Increment to clear the selection, as when the trip panel is closed.
  clearSelectionKey?: number
  // The open isochrone's bands, longest first, and its place.
  isochroneFeatures?: Feature[]
  isochroneOrigin?: Point
  isochroneArriveBy?: boolean
  // Increment to fit the map to the isochrone bands.
  fitIsochroneKey?: number
  // The open access analysis's bands and place, for the Share panel
  accessDownload?: IsochroneDownload
  // A feature to select and bring into view, as a click on it would select
  // it: a Reports row's, from "See on map". A geography is selected by the
  // page; the map brings it into view once its outline is drawn.
  focus?: CrossrefRequest | null
  // The selected aggregation area, by geoid, highlighted on the map.
  selectedGeoid?: string | null
  // The view this map shares with a linked map
  camera?: MapCamera
  // What the map's clicks go to, and how it draws the query area, decided
  // by the page
  mode: MapMode
}>()

const { dataDisplayMode, hideUnmarked, unitSystem, geomLayer, isAllDayMode } = props.scenarioParams.display
const { bbox, geographyIds, geomSource } = props.scenarioParams.inputs
const { showAggAreas } = props.scenarioParams.fetchSettings
const { fixedRouteEnabled, flexServicesEnabled, flexColorBy } = props.scenarioParams.filters

const showShareMenu = ref(false)
const toggleShareMenu = useToggle(showShareMenu)

//////////////////
// Map geometries

// Compute initial center point; do not update
const centerPoint: Point = {
  lon: (bbox.value.sw.lon + bbox.value.ne.lon) / 2,
  lat: (bbox.value.sw.lat + bbox.value.ne.lat) / 2
}

// Track fitBounds requests — only refit for external bbox changes, not ones
// the map made itself.
const fitBoundsKey = ref(0)

// The map's own latest bbox: a drag of the bbox editor, or the extent after a
// pan or zoom. Kept in URL form, since a write to `bbox` reads back that way.
let mapBbox = ''

watch(bbox, (newBbox, oldBbox) => {
  if (oldBbox
    && newBbox.sw.lon === oldBbox.sw.lon && newBbox.sw.lat === oldBbox.sw.lat
    && newBbox.ne.lon === oldBbox.ne.lon && newBbox.ne.lat === oldBbox.ne.lat) {
    return
  }
  if (bboxString(newBbox) === mapBbox) {
    return
  }
  fitBoundsKey.value++
}, { flush: 'sync' })

// Persist a user-drawn bbox, recorded as the map's own so the external-change
// watch above won't refit.
function commitBbox (box: Bbox) {
  mapBbox = bboxString(box)
  bbox.value = box
}

// The query area, as the map mode says: edited, with the box's corner
// handles or the boundaries to pick from; shown; or not drawn at all.
const editingBbox = computed(() => props.mode.queryArea === 'edit' && geomSource.value === 'bbox')
const showQueryArea = computed(() => props.mode.queryArea !== 'hide')

// Interactive bbox editor: draggable corner markers, body-drag, and the drawn polygon.
const { bboxArea, bboxMarkers, onOverlayDragStart, onOverlayDrag, onOverlayDragEnd } = useBboxEditor({
  bbox,
  displayEditBboxMode: editingBbox,
  showBbox: showQueryArea,
  commitBbox,
})

// Lookup for stop features
// This is necessary because the geojson properties are stringified
const stopFeatureLookup = computed(() => {
  const lookup = new Map<string, Stop>()
  for (const feature of props.scenarioFilterResult?.stops || []) {
    lookup.set(feature.id.toString(), toRaw(feature))
  }
  return lookup
})

// Stop clusters. selectedClusterId drives the radius circle + grey-out.
const stopClusters = computed((): StopCluster[] => props.scenarioFilterResult?.stopClusters || [])
const clusterById = computed(() => {
  const m = new Map<string, StopCluster>()
  for (const c of stopClusters.value) {
    m.set(c.id, c)
  }
  return m
})
const selectedClusterId = ref<string | null>(null)
const selectedCluster = computed((): StopCluster | null =>
  selectedClusterId.value ? clusterById.value.get(selectedClusterId.value) ?? null : null)
const selectedMemberSet = computed(() => new Set<number>(selectedCluster.value?.memberStopIds || []))

// Agencies whose service survived the filters, as Transitland numeric ids.
//
// Read off the routes rather than `agencies`: those rows are collapsed by GTFS
// agency_id, which is not unique across feeds (#469, #479), so two agencies can
// share one row while route_stops and cluster wedges carry both numeric ids.
//
// Undefined while the marks are unknown — the routes phase lands before the
// departures a frequency filter needs — which keeps every agency. An empty set
// is different: the filters matched nothing.
const markedAgencyIds = computed((): Set<number> | undefined => {
  const routes = props.scenarioFilterResult?.routes
  if (!routes?.length) {
    return undefined
  }
  const ids = new Set<number>()
  for (const route of routes) {
    if (route.marked && route.agency?.id != null) {
      ids.add(route.agency.id)
    }
  }
  // A focused cluster draws every member stop regardless of marked state, so
  // the agencies behind those stops need a color and a legend row while it is
  // up. Adding just those keeps the rest of the legend honest, rather than
  // re-listing agencies that still have nothing drawn.
  for (const id of selectedCluster.value?.agencyIds || []) {
    ids.add(id)
  }
  return ids
})

// Clusters still worth drawing, with the agencies each one still shows. A hub
// none of whose agencies survived has no stops left on the map either, so it
// drops with them — from the beach-ball overlay, from the invisible circle that
// catches clicks, and from the legend's cluster section. Turning on "Show
// filtered routes/stops" brings them all back.
const visibleClusters = computed((): { cluster: StopCluster, agencyIds: number[] }[] => {
  const out: { cluster: StopCluster, agencyIds: number[] }[] = []
  for (const cluster of stopClusters.value) {
    const agencyIds = visibleAgencyIds(cluster.agencyIds, markedAgencyIds.value, hideUnmarked.value)
    if (agencyIds.length === 0) {
      continue
    }
    out.push({ cluster, agencyIds })
  }
  return out
})
const hasClusterData = computed(() => visibleClusters.value.length > 0)

// One selection at a time: the feature the popup shows, kept after "Show trip
// information" for the panel to describe. A new map click replaces it, and the
// popup's or the panel's close button clears it; selectionCleared tells the
// page to close the panel, since it describes what was selected.

// Clear the selection: the cluster, and the popup and highlight (an empty
// popup list dismisses both in the viewer).
function clearSelection () {
  selectedClusterId.value = null
  pendingFocus.value = null
  popupFeatures.value = []
}

// Clear the selection if a refetch/refilter drops the selected cluster, or
// hides it along with its agencies' stops, popup included.
watch(visibleClusters, (visible) => {
  if (selectedClusterId.value && !visible.some(v => v.cluster.id === selectedClusterId.value)) {
    clearSelection()
    emit('selectionCleared')
  }
})

watch(() => props.clearSelectionKey, clearSelection)

// Paging through a popup's features moves the selection with it.
function onPopupShown (featureType: string, featureId: string | number) {
  selectedClusterId.value = featureType === 'cluster' ? String(featureId) : null
}

function onPopupClosed () {
  selectedClusterId.value = null
  pendingFocus.value = null
  emit('selectionCleared')
}

// Each cluster's anchor stop coordinates — the point its radius circle centers
// on. Marker, spokes, and click target all hub here to stay concentric with it.
const clusterAnchorPoints = computed(() => {
  const m = new Map<string, [number, number]>()
  for (const c of stopClusters.value) {
    const anchor = stopFeatureLookup.value.get(c.anchorStopId.toString())
    if (!anchor) {
      continue
    }
    const lonCoord = anchor.geometry.coordinates[0]
    const latCoord = anchor.geometry.coordinates[1]
    if (lonCoord == null || latCoord == null) {
      continue
    }
    m.set(c.id, [lonCoord, latCoord])
  }
  return m
})

// Invisible click target at each cluster's anchor stop: the visible "beach ball"
// is a DOM overlay, so this circle is what queryRenderedFeatures clicks land on.
const clusterFeatures = computed((): Feature[] => {
  const out: Feature[] = []
  for (const { cluster: c } of visibleClusters.value) {
    const anchor = clusterAnchorPoints.value.get(c.id)
    if (!anchor) {
      continue
    }
    out.push({
      type: 'Feature',
      id: c.id,
      geometry: { type: 'Point', coordinates: anchor },
      properties: {
        cluster_id: c.id,
      },
    })
  }
  return out
})

// One "beach ball" marker per cluster (a wedge per agency), a DOM overlay at the
// anchor stop. Wedge colors share agencyColorScale, so they match the stop dots
// in dataDisplayMode === 'Agency'.
const clusterMarkers = computed((): { id: string, point: Point, colors: string[] }[] => {
  const scale = agencyColorScale.value
  const out: { id: string, point: Point, colors: string[] }[] = []
  for (const { cluster: c, agencyIds } of visibleClusters.value) {
    const anchor = clusterAnchorPoints.value.get(c.id)
    if (!anchor) {
      continue
    }
    out.push({
      id: c.id,
      point: { lon: anchor[0], lat: anchor[1] },
      colors: agencyIds.map(a => scale(String(a))),
    })
  }
  return out
})

// Web Mercator m/px at zoom 0 (512px tiles); sizes the radius circle via native
// circle paint — a rendering primitive, not a client-side geometry op.
const WEB_MERCATOR_Z0_M_PER_PX = 78271.51696
const clusterCircleFeatures = computed((): Feature[] => {
  const c = selectedCluster.value
  if (!c) {
    return []
  }
  const anchor = clusterAnchorPoints.value.get(c.id)
  if (!anchor) {
    return []
  }
  const lat = anchor[1]
  const cosLat = Math.cos((lat * Math.PI) / 180)
  const radiusPxZ0 = cosLat > 0.001 ? c.maxDistanceMeters / (WEB_MERCATOR_Z0_M_PER_PX * cosLat) : 0
  return [{
    type: 'Feature',
    id: `cluster-circle:${c.id}`,
    geometry: { type: 'Point', coordinates: anchor },
    properties: {
      cluster_id: c.id,
      radius_px_z0: radiusPxZ0,
    },
  }]
})

// Connector lines from the anchor stop to each member, while the cluster is
// selected. Straight segments between known points, not a geometry op.
const clusterLineFeatures = computed((): Feature[] => {
  const c = selectedCluster.value
  if (!c) {
    return []
  }
  const anchor = clusterAnchorPoints.value.get(c.id)
  if (!anchor) {
    return []
  }
  const out: Feature[] = []
  for (const memberId of c.memberStopIds) {
    const member = stopFeatureLookup.value.get(memberId.toString())
    if (!member) {
      continue
    }
    out.push({
      type: 'Feature',
      id: `cluster-line:${c.id}:${memberId}`,
      geometry: {
        type: 'LineString',
        coordinates: [anchor, member.geometry.coordinates],
      },
      properties: {
        cluster_id: c.id,
      },
    })
  }
  return out
})

// Calculate top agencies in result set
// (we will order them by the most to least stops)
interface AgencyData {
  id: string // GTFS agency_id — used to match stops/routes
  numericId: number // Transitland numeric agency id — used for color keying + clusters
  name: string
  stops: Set<string>
}
const routeLookup = computed(() => routesById(props.scenarioFilterResult?.routes || []))

// Distinct names for a popup, skipping routes the routes phase has not delivered.
function stopPopupNames (stop: Stop, name: (route: Route) => string | undefined): string[] {
  const lookup = routeLookup.value
  const names = new Set<string>()
  for (const rs of stop.route_stops || []) {
    const route = lookup.get(rs.route_id)
    const n = route && name(route)
    if (n) {
      names.add(n)
    }
  }
  return [...names]
}

const routeName = (route: Route): string | undefined => route.route_short_name || route.route_long_name
const agencyName = (route: Route): string | undefined => route.agency.agency_name

// Agencies by the stops they serve, most stops first.
function collectAgencies (stops: StopGql[], lookup: Map<number, RouteGql>): AgencyData[] {
  const data = new Map()
  for (const stop of stops) {
    const props = stop
    const route_stops = props.route_stops || []

    for (const rstop of route_stops) {
      const agency = lookup.get(rstop.route_id)?.agency
      const aid = agency?.agency_id
      const anumeric = agency?.id
      const aname = agency?.agency_name
      if (!aid || !aname || anumeric == null) {
        continue // no valid agency listed for this stop?
      }

      let adata = data.get(aid)
      if (!adata) { // first time seeing this agency
        adata = {
          id: aid,
          numericId: anumeric,
          name: aname,
          stops: new Set()
        }
        data.set(aid, adata)
      }
      adata.stops.add(props.stop_id)
    }
  }

  return [...data.values()]
    .sort((a, b) => b.stops.size - a.stops.size) // # stops descending
}

// The agencies of the stops in the result, for the legend.
const agencyData = computed((): AgencyData[] => collectAgencies(props.scenarioFilterResult?.stops || [], routeLookup.value))

// Single source of truth for per-agency colors, shared by Agency-mode stop dots
// (getAgencyMatchers) and the cluster beach-ball wedges so an agency renders the
// same color in both. Keyed by the numeric agency id clusters carry. Ordered
// from the stops and routes as loaded, before hidden duplicate routes leave the
// result, so hiding or showing them moves no other agency's color.
const agencyColorScale = computed(() => {
  const result = props.scenarioFilterResult
  const agencies = collectAgencies(result?.loadedStops ?? [], routesById(result?.loadedRoutes ?? []))
  return createCategoryColorScale(agencies.map(a => String(a.numericId)), categoricalColors)
})

// Matcher rules color stops/routes by the active data-display mode. The pure
// builder (and the Matcher type) live in src/scenario/map-style.ts.
const styleData = computed((): Matcher[] => buildStyleData({
  scenarioFilterResult: props.scenarioFilterResult,
  dataDisplayMode: dataDisplayMode.value,
  agencies: agencyData.value,
  agencyColorScale: agencyColorScale.value,
  markedAgencyIds: markedAgencyIds.value,
  hideUnmarked: hideUnmarked.value,
}))

// Exports carry only marked features, so they color by the agencies that
// survived, whatever the display toggle says. Sharing the map's rules would let
// a pure-display setting change the colors baked into a download. Only Agency
// mode reads the marks, and only when the map is not already filtering, so
// every other case reuses the rules above rather than rebuilding the indexes.
const exportStyleData = computed((): Matcher[] => {
  if (dataDisplayMode.value !== 'Agency' || hideUnmarked.value) {
    return styleData.value
  }
  return buildStyleData({
    scenarioFilterResult: props.scenarioFilterResult,
    dataDisplayMode: dataDisplayMode.value,
    agencies: agencyData.value,
    agencyColorScale: agencyColorScale.value,
    markedAgencyIds: markedAgencyIds.value,
    hideUnmarked: true,
  })
})

// Selectable geography features for click-to-select in adminBoundary mode.
// Three visual states:
//   1. Current layer, unselected — light gray fill, clickable
//   2. Current layer, selected — red highlight, clickable
//   3. Other layer, selected — light red fill/dashed outline, not clickable
const selectableGeographies = computed((): Feature[] => {
  // Picked from only while the query area is edited
  if (props.mode.queryArea !== 'edit' || geomSource.value !== 'adminBoundary' || !props.viewportGeographies?.length) {
    return []
  }
  const selectedIds = new Set(geographyIds.value || [])
  const viewportIds = new Set<number>()
  const features: Feature[] = []

  // Current layer: viewport geographies (clickable)
  for (const geo of props.viewportGeographies || []) {
    viewportIds.add(geo.id)
    const isSelected = selectedIds.has(geo.id)
    features.push({
      type: 'Feature',
      id: geo.id.toString(),
      geometry: geo.geometry,
      properties: {
        'geography-id': geo.id,
        'geography-name': censusGeographyStateName(geo),
        'selected': isSelected,
        'clickable': true,
        'fill': isSelected ? '#dc3545' : '#cccccc',
        'fill-opacity': isSelected ? 0.45 : 0.2,
        'stroke': isSelected ? '#dc3545' : '#666666',
        'stroke-width': isSelected ? 2.5 : 1,
        'stroke-opacity': isSelected ? 0.9 : 0.6,
      }
    } as Feature)
  }

  // Other layers: selected geographies not in the current viewport layer
  for (const geo of props.censusGeographiesSelected || []) {
    if (viewportIds.has(geo.id)) {
      continue
    }
    // Only show if it's from a different layer than the current one
    if (geo.layer?.name === geomLayer.value) {
      continue
    }
    const layerDesc = geo.layer?.description || geo.layer?.name || ''
    features.push({
      type: 'Feature',
      id: geo.id.toString(),
      geometry: geo.geometry,
      properties: {
        'geography-id': geo.id,
        'geography-name': `${censusGeographyStateName(geo)} (${layerDesc})`,
        'selected': true,
        'clickable': false,
        'fill': '#e88e96',
        'fill-opacity': 0.25,
        'stroke': '#e88e96',
        'stroke-width': 1.5,
        'stroke-opacity': 0.6,
      }
    } as Feature)
  }

  return features
})

// Set of geography IDs that are clickable (current layer only)
const clickableGeoIds = computed(() => {
  const ids = new Set<number>()
  for (const f of selectableGeographies.value) {
    if (f.properties?.clickable) {
      ids.add(f.properties['geography-id'])
    }
  }
  return ids
})

// Left-click toggles selection — only for clickable (current layer) features
function onSelectableGeoClick (featureId: string) {
  const geoId = Number.parseInt(featureId)
  if (Number.isNaN(geoId)) {
    return
  }
  if (clickableGeoIds.value.has(geoId)) {
    emit('toggleGeography', geoId)
  }
}

// Right-click also deselects — works for any layer (lets users remove cross-layer selections)
function onSelectableGeoRightClick (featureId: string) {
  const geoId = Number.parseInt(featureId)
  if (Number.isNaN(geoId)) {
    return
  }
  const ids = geographyIds.value || []
  if (ids.includes(geoId)) {
    emit('toggleGeography', geoId)
  }
}

function queryPolygonFeature (polygon: QueryPolygon): Feature {
  return { type: 'Feature', id: 'query-polygon', geometry: polygon, properties: {} }
}

// Features to fit map to when fitOverlayKey is triggered (button or initial load).
// Uses censusGeographiesSelected which is always populated for selected geography IDs.
const fitTargetFeatures = computed((): Feature[] => {
  if (props.queryPolygon) {
    return [queryPolygonFeature(props.queryPolygon)]
  }
  return props.censusGeographiesSelected.map(geo => ({
    type: 'Feature',
    id: geo.id.toString(),
    geometry: geo.geometry,
    properties: {}
  } as Feature))
})

// Features for display include the all route and stop features.
// Match all features to styling rules and apply as GeoJSON simplestyle
const overlayFeatures = computed((): Feature[] => {
  const forDisplay: Feature[] = []
  if (!showQueryArea.value) {
    return forDisplay
  }
  const hasGeographies = props.censusGeographiesSelected.length > 0

  // While boundaries are picked, the selectable geography layer draws them
  // with selected/unselected styling. Skip adding them to the overlay layer
  // to avoid triggering fitBounds on every click or viewport change. Once a
  // query has run, the overlay draws them.
  const inAdminBoundaryMode = selectableGeographies.value.length > 0

  // Show the polygon, admin geographies OR bbox, never more than one (mirrors
  // server-side priority)
  if (props.queryPolygon) {
    forDisplay.push(queryPolygonFeature(props.queryPolygon))
  } else if (hasGeographies && !inAdminBoundaryMode) {
    for (const feature of props.censusGeographiesSelected) {
      forDisplay.push({
        type: 'Feature',
        id: feature.id.toString(),
        geometry: feature.geometry,
        properties: {}
      })
    }
  } else if (!hasGeographies && !inAdminBoundaryMode && geomSource.value !== 'custom') {
    // A saved or uploaded boundary not yet chosen leaves nothing to draw
    for (const feature of bboxArea.value) {
      forDisplay.push(toRaw(feature))
    }
  }
  return forDisplay
})

const displayFeatures = computed((): Feature[] => {
  // Return empty array if fixed-route transit is disabled
  // (allows user to focus on flex services only)
  if (fixedRouteEnabled.value === false) {
    return []
  }

  const bgColor = '#aaa'
  const bgOpacity = 0.1
  const styleRules = styleData.value || []
  const forDisplay: Feature[] = []

  // Gather routes
  for (const rp of props.scenarioFilterResult?.routes || []) {
    if (hideUnmarked.value && !rp.marked) {
      continue
    }
    // Absent when the scenario ran with includeRouteGeometry off, which the
    // mapless analysis reports do. There is no shape to draw.
    if (!rp.geometry) {
      continue
    }

    const style = styleRules.find(rule => rule.match(rp))
    const feature = {
      type: 'Feature',
      id: rp.id.toString(),
      geometry: rp.geometry,
      properties: {
        'id': rp.id,
        'stroke': style?.color || bgColor,
        'stroke-width': rp.marked ? 2 : 1.0,
        'stroke-opacity': rp.marked ? 1 : bgOpacity,
        'route_id': rp.route_id,
        'route_type': rp.route_type,
        'route_short_name': rp.route_short_name,
        'route_long_name': rp.route_long_name,
        'agency_name': rp.agency?.agency_name,
        'agency_id': rp.agency?.agency_id,
        'marked': rp.marked,
        'average_frequency': rp.average_frequency ?? null,
        'frequency_irregular': rp.frequency_irregular ?? false,
        'frequency_directions_differ': rp.frequency_directions_differ ?? false
      }
    }
    forDisplay.push(feature)
  }

  // A selected cluster focuses the map: show only its member stops.
  const memberSet = selectedMemberSet.value
  const clusterActive = memberSet.size > 0

  // Gather stops
  for (const sp of props.scenarioFilterResult?.stops || []) {
    if (clusterActive) {
      // focused on a cluster: show only its members, regardless of marked state
      if (!memberSet.has(sp.id)) {
        continue
      }
    } else if (hideUnmarked.value && !sp.marked) {
      continue
    }

    const style = styleRules.find(rule => rule.match(sp))
    const feature = {
      type: 'Feature',
      id: sp.id.toString(),
      geometry: sp.geometry,
      properties: {
        'id': sp.id,
        'marker-radius': sp.marked ? 8 : 3,
        'marker-color': style?.color || bgColor,
        'marker-opacity': sp.marked ? 1 : bgOpacity,
        'marked': sp.marked
      }
    }
    forDisplay.push(feature)
  }

  return forDisplay
})

// Features for export: the marked features from the layers currently
// displayed on the map (fixedRouteEnabled / flexServicesEnabled), with the
// csv column data merged in.
const exportFeatures = computed((): Feature[] => {
  const bgColor = '#aaa'
  const bgOpacity = 0.4
  const styleRules = exportStyleData.value || []
  const forExport: Feature[] = []
  const routeBufferGeographies = props.scenarioFilterResult?.routeBufferGeographies
  const stopBufferGeographies = props.scenarioFilterResult?.stopBufferGeographies

  if (fixedRouteEnabled.value !== false) {
    // Gather routes
    for (const rp of props.scenarioFilterResult?.routes || []) {
      if (!rp.marked) {
        continue
      }

      const style = styleRules.find(rule => rule.match(rp))
      const feature = {
        type: 'Feature',
        id: rp.id.toString(),
        // Null for a feed with no shapes.txt. The routes table and CSV list
        // the route either way, so skipping it here would make the GeoJSON
        // disagree with them; RFC 7946 allows a null geometry.
        geometry: (rp.geometry ?? null) as Geometry,
        properties: {
          'id': rp.id,
          'stroke': style?.color || bgColor,
          'stroke-width': rp.marked ? 3 : 0.75,
          'stroke-opacity': rp.marked ? 1 : bgOpacity,
          'agency_name': rp.agency?.agency_name,
          'agency_id': rp.agency?.agency_id
        }
      }
      Object.assign(feature.properties, routeToRouteCsv(rp, routeBufferGeographies?.get(rp.id)))
      forExport.push(feature)
    }

    // Gather stops
    for (const sp of props.scenarioFilterResult?.stops || []) {
      if (!sp.marked) {
        continue
      }

      const style = styleRules.find(rule => rule.match(sp))
      const feature = {
        type: 'Feature',
        id: sp.id.toString(),
        geometry: sp.geometry,
        properties: {
          'id': sp.id,
          'marker-radius': sp.marked ? 8 : 4,
          'marker-color': style?.color || bgColor,
          'marker-opacity': sp.marked ? 1 : bgOpacity
        }
      }
      Object.assign(feature.properties, stopToStopCsv(sp, routeLookup.value, stopBufferGeographies?.get(sp.id)))
      forExport.push(feature)
    }
  }

  // Flex areas: marked only — flexDisplayFeatures includes unmarked (dashed)
  // areas when hideUnmarked is off. buildFlexAreaProperties carries the csv fields.
  if (flexServicesEnabled.value) {
    for (const f of props.flexDisplayFeatures || []) {
      if (f.properties?.marked) {
        forExport.push(f)
      }
    }
  }

  return forExport
})

watch(displayFeatures, () => {
  emit('setDisplayFeatures', displayFeatures.value)
})

watch(exportFeatures, () => {
  emit('setExportFeatures', exportFeatures.value)
})

/**
 * Flex service area features for the map layer
 * Returns empty array if flex is disabled (similar to how displayFeatures handles fixedRouteEnabled)
 */
const flexFeatures = computed((): Feature[] => {
  if (!flexServicesEnabled.value) { return [] }
  return props.flexDisplayFeatures || []
})

// Is there fixed-route data to display?
const hasData = computed((): boolean => {
  if (fixedRouteEnabled.value === false) {
    return false
  }
  return !!(props.scenarioFilterResult?.stops.length || props.scenarioFilterResult?.routes.length)
})

// Does flex have data to display?
const hasFlexData = computed((): boolean => {
  return !!(flexServicesEnabled.value && props.flexDisplayFeatures?.length)
})

/**
 * Style data for flex service areas in the legend
 * - Agency mode: No color swatches (too many agencies, user clicks/hovers for details)
 * - Advance notice mode: Three swatches for booking categories
 */
const flexStyleData = computed(() => {
  if (!flexServicesEnabled.value || !props.flexDisplayFeatures?.length) {
    return []
  }

  const colorBy = flexColorBy.value || 'Agency'

  if (colorBy === 'Advance notice') {
    // Show advance notice categories with their semantic colors
    return [
      { label: 'On-demand', color: flexColors.advanceNotice['On-demand'] },
      { label: 'Same day', color: flexColors.advanceNotice['Same day'] },
      { label: 'More than 24 hours', color: flexColors.advanceNotice['More than 24 hours'] },
    ]
  } else {
    // Agency mode: No color swatches - users click/hover on polygons to see agency names
    return []
  }
})

/////////////////
// Map events

const extentBbox = ref(bbox.value)
// Whether any move since the last extent sent came from the user; kept until
// sent, so a programmatic move in the same tick doesn't clear it.
let extentFromUser = false

function mapMove (v: any) {
  extentFromUser ||= !!v.userInitiated
  // The user has taken over the view from a focused feature.
  if (v.userInitiated) {
    pendingFocus.value = null
  }
  const b = v.bbox
  extentBbox.value = {
    valid: true,
    sw: { lon: b[0][0], lat: b[0][1] },
    ne: { lon: b[1][0], lat: b[1][1] }
  }
}

watch(extentBbox, () => {
  mapBbox = bboxString(extentBbox.value)
  emit('setMapExtent', extentBbox.value, extentFromUser)
  extentFromUser = false
})

const popupFeatures = ref<PopupFeature[]>([])

function mapClickFeatures (pt: any, features: Feature[]) {
  const entries: Array<{ popupFeature: PopupFeature, sortKey: [number, number] }> = []
  const seenIds = new Set<string>() // same feature can come from multiple layers
  let clickedClusterId: string | null = null

  console.log(`[MapClick] ${features.length} raw features at point`)

  // Whatever was selected before is replaced by this click.
  emit('selectionCleared')
  pendingFocus.value = null

  for (const feature of features) {
    const featureId = feature.id?.toString() || ''

    const ft = feature.geometry.type
    const fp = feature.properties

    // cluster markers are Points with a cluster_id property — properties survive
    // queryRenderedFeatures even on the invisible hit circle.
    if (ft === 'Point' && fp.cluster_id) {
      const clusterId = fp.cluster_id.toString()
      if (seenIds.has(`cluster:${clusterId}`)) {
        continue
      }
      seenIds.add(`cluster:${clusterId}`)
      const cluster = clusterById.value.get(clusterId)
      if (cluster) {
        clickedClusterId = clusterId
        entries.push({ popupFeature: buildClusterPopup(cluster, pt), sortKey: [-1, 0] })
      }
      continue
    }

    // Dedupe by a stable key. MapLibre coerces non-numeric GeoJSON string ids to
    // NaN in queryRenderedFeatures, so flex polygons all report the same id and
    // every overlapping zone but the first would be dropped (#421); key flex on
    // its feed+location id instead. Other layers keep feature.id. Empty keys skip
    // dedupe.
    const isFlexPolygon = (ft === 'Polygon' || ft === 'MultiPolygon') && fp.location_id
    const dedupeKey = isFlexPolygon ? `flex:${fp.feed_onestop_id}:${fp.location_id}` : featureId
    if (dedupeKey && seenIds.has(dedupeKey)) {
      continue // Skip duplicate
    }
    if (dedupeKey) {
      seenIds.add(dedupeKey)
    }

    let popupFeature: PopupFeature | undefined = undefined
    let sortKey: [number, number] = [0, 0]

    if (ft === 'Point') {
      popupFeature = stopPopupFeature(featureId, pt)
      if (!popupFeature) {
        continue
      }
      sortKey = [0, 0]
    } else if (ft === 'LineString' || ft === 'MultiLineString') {
      popupFeature = routePopupFeature(featureId, fp, pt)
      sortKey = [1, 0]
    } else if ((ft === 'Polygon' || ft === 'MultiPolygon') && fp.location_id) {
      popupFeature = flexPopupFeature(featureId, fp, pt)
      // Matched flex areas (marked=true) sort before unmatched; within each group sort smallest first.
      // Use POSITIVE_INFINITY for missing area so unknown-size areas sort last within their group.
      const matchOrder = fp.marked ? 2 : 3
      sortKey = [matchOrder, fp.area_m2 ?? Number.POSITIVE_INFINITY]
    } else if ((ft === 'Polygon' || ft === 'MultiPolygon') && fp.geoid) {
      // Aggregation-area click: skip the popup, surface the row via event.
      emit('selectAggregation', { ...fp })
      continue
    }

    if (popupFeature) {
      console.log(`[MapClick] Adding popup feature: featureId=${popupFeature.featureId}, sourceLayer=${popupFeature.sourceLayer}`)
      entries.push({ popupFeature, sortKey })
    }
  }

  // clicking a cluster marker selects it; any other click collapses the
  // selection. Not gated on features.length, so passive overlays under the
  // pointer (e.g. choropleth fill) can't block the collapse.
  if (clickedClusterId) {
    selectedClusterId.value = clickedClusterId
  } else {
    selectedClusterId.value = null
  }

  // Sort: cluster (-1) → stops (0) → routes (1) → matched flex by area (2,asc) → unmatched flex by area (3,asc)
  entries.sort((x, y) => x.sortKey[0] - y.sortKey[0] || x.sortKey[1] - y.sortKey[1])

  const a = entries.map(e => e.popupFeature)
  console.log(`[MapClick] ${a.length} unique features after processing`)
  popupFeatures.value = a
}

// The popups a click or a focus opens, one per kind of feature. pt is where
// the popup points: the click, or the feature's own anchor.
type PopupPoint = { lng: number, lat: number }

function stopPopupFeature (featureId: string, pt: PopupPoint): PopupFeature | undefined {
  const sp = stopFeatureLookup.value.get(featureId)
  if (!sp) {
    return undefined
  }
  return {
    point: { lon: pt.lng, lat: pt.lat },
    featureId: featureId,
    sourceLayer: 'points',
    featureType: 'stop',
    inTable: !!sp.marked,
    data: {
      stop_id: sp.stop_id,
      stop_name: sp.stop_name,
      routes: stopPopupNames(sp, routeName),
      agencies: stopPopupNames(sp, agencyName),
    }
  }
}

function routePopupFeature (featureId: string, fp: Record<string, any>, pt: PopupPoint): PopupFeature {
  return {
    point: { lon: pt.lng, lat: pt.lat },
    featureId: featureId,
    sourceLayer: 'lines',
    featureType: 'route',
    inTable: !!routeLookup.value.get(Number(featureId))?.marked,
    data: {
      route_id: fp.route_id,
      route_short_name: fp.route_short_name || '',
      route_long_name: fp.route_long_name || '',
      route_type_name: routeTypeNames.get(fp.route_type) || 'Unknown',
      agency_name: fp.agency_name,
      average_frequency: fp.average_frequency ?? undefined,
      frequency_irregular: fp.frequency_irregular,
      frequency_directions_differ: fp.frequency_directions_differ,
    }
  }
}

// Use location_id from properties as the feature ID (more reliable than
// feature.id from MapLibre query). The Flex Areas table lists the matched
// areas.
function flexPopupFeature (featureId: string, fp: Record<string, any>, pt: PopupPoint): PopupFeature {
  return {
    point: { lon: pt.lng, lat: pt.lat },
    featureId: fp.location_id?.toString() || featureId,
    sourceLayer: 'flexPolygons',
    featureType: 'flex',
    inTable: !!fp.marked && !!fp.feed_onestop_id,
    data: {
      location_id: fp.location_id,
      feed_onestop_id: fp.feed_onestop_id,
      location_name: fp.location_name,
      agency_name: fp.agency_name || fp.agency_names || 'Unknown',
      route_names: fp.route_names || 'Unknown',
      area_type: fp.area_type || 'Unknown',
      advance_notice: fp.advance_notice || 'Unknown',
      rider_eligibility: fp.rider_eligibility || 'Unknown',
      phone_number: fp.phone_number,
      marked: fp.marked,
    }
  }
}

// Build the "Stop Cluster" popup. Member agency/route detail is derived client-
// side from loaded route_stops — it's not on the lean cluster wire format.
function buildClusterPopup (cluster: StopCluster, pt: any): PopupFeature {
  const members: ClusterMemberInfo[] = []
  const allAgencies = new Set<string>()
  for (const sid of cluster.memberStopIds) {
    const stop = stopFeatureLookup.value.get(sid.toString())
    if (!stop) {
      continue
    }
    const agencies = stopPopupNames(stop, agencyName)
    const routes = stopPopupNames(stop, routeName)
    for (const an of agencies) {
      allAgencies.add(an)
    }
    members.push({
      stop_id: stop.stop_id,
      stop_name: stop.stop_name,
      agency_names: agencies,
      route_names: routes,
    })
  }
  return {
    point: { lon: pt.lng, lat: pt.lat },
    featureId: cluster.id,
    sourceLayer: 'clusters',
    featureType: 'cluster',
    // The Stop Clusters table lists every cluster, while fixed-route service
    // is shown.
    inTable: fixedRouteEnabled.value !== false,
    data: {
      cluster_id: cluster.id,
      cluster_name: clusterDisplayName(cluster.name, cluster.nearName),
      agency_names: [...allAgencies],
      cluster_members: members,
    },
  }
}

// The legend steps aside while a sidebar panel is open, so the panel gets the
// height rather than a sliver above an expanded legend. It comes back when the
// panel closes, unless the user has toggled it in the meantime.
const legendOpen = ref(true)
let legendAutoCollapsed = false
watch(() => props.sidebarPanelOpen, (panelOpen) => {
  if (panelOpen && legendOpen.value) {
    legendOpen.value = false
    legendAutoCollapsed = true
  } else if (!panelOpen && legendAutoCollapsed) {
    legendOpen.value = true
    legendAutoCollapsed = false
  }
})

function onLegendToggle (value: boolean) {
  legendOpen.value = value
  legendAutoCollapsed = false
}

// Until there's a place, a hint says a click sets one.
const showPlaceHint = computed(() => props.mode.click.includes('place') && !props.isochroneOrigin)

// The center of the view, by its bounding box (arithmetic, not a geometry op)
function pickMapCenter () {
  const b = extentBbox.value
  emit('placePicked', { lon: (b.sw.lon + b.ne.lon) / 2, lat: (b.sw.lat + b.ne.lat) / 2 })
}

function handleIsochroneFromStop (featureId: string | number) {
  const stop = stopFeatureLookup.value.get(String(featureId))
  const [lon, lat] = stop?.geometry.coordinates || []
  if (stop && lon !== undefined && lat !== undefined) {
    emit('openIsochrone', { lon, lat }, { arriveBy: false, stopName: stop.stop_name || stop.stop_id })
  }
}

// The trip subject a popup's feature names, if any.
function featureSubject (featureType: string, featureId: string | number): TripSubject | undefined {
  const id = Number(featureId)
  if (featureType === 'stop' && Number.isFinite(id)) {
    return { kind: 'stop', stopId: id }
  }
  if (featureType === 'route' && Number.isFinite(id)) {
    return { kind: 'route', routeId: id }
  }
  return featureType === 'cluster' && clusterById.value.has(String(featureId)) ? { kind: 'cluster', clusterId: String(featureId) } : undefined
}

function handleShowTrips (featureType: string, featureId: string | number) {
  const subject = featureSubject(featureType, featureId)
  if (subject) {
    emit('showTrips', subject)
  }
}

// A route has no transfers of its own.
function handleOpenTransfers (featureType: string, featureId: string | number) {
  const subject = featureSubject(featureType, featureId)
  if (subject && subject.kind !== 'route') {
    emit('openTransfers', subject)
  }
}

function handleSeeInTable (feature: PopupFeature) {
  const target = popupFeatureTarget(feature)
  if (target) {
    emit('seeInTable', target)
  }
}

/////////////////
// Focus: "See on map" from a Reports row

// What the viewer brings into view, and the count that tells it to.
const focusFeatures = shallowRef<Feature[]>([])
const focusKey = ref(0)

// A focus waiting on the map: a flex area until it is drawn (flex services
// were just turned on for it), and an aggregation area for as long as its
// outline changes (the full outline, then the clipped one once the
// aggregation refetch lands) while it stays selected. Anything else is shown
// at once or not at all. Dropped when the user moves or clicks the map, or
// something else is focused.
const pendingFocus = shallowRef<CrossrefTarget | null>(null)
// The coordinates last shown, which stay the same object while the shape does.
let focusedShape: unknown

function pointFeature (coordinates: number[]): Feature {
  return { type: 'Feature', geometry: { type: 'Point', coordinates }, properties: {} } as Feature
}

// The drawn feature a target names, if the map draws it.
function featureFor (target: CrossrefTarget): Feature | undefined {
  switch (target.kind) {
    case 'stop':
    case 'route': {
      const id = String(target.id)
      const isStop = target.kind === 'stop'
      return displayFeatures.value.find(f => String(f.id) === id && (f.geometry.type === 'Point') === isStop)
    }
    case 'cluster': {
      // Every cluster, as the Stop Clusters table lists them: selecting one
      // the filters hide brings back its agencies and member stops.
      const anchor = clusterAnchorPoints.value.get(target.id)
      return anchor && pointFeature(anchor)
    }
    case 'flex': {
      const key = crossrefKey(target)
      return flexFeatures.value.find((f) => {
        const t = flexTarget(f.properties?.feed_onestop_id, f.properties?.location_id)
        return t && crossrefKey(t) === key
      })
    }
    case 'geography':
      return props.choroplethFeatures?.find(f => f.properties?.geoid === target.geoid)
  }
}

// Where a popup points on a line or an area: a line's middle vertex, an
// area's bounding-box center (arithmetic, not a geometry op).
function anchorOf (geometry: Geometry): PopupPoint | undefined {
  const g = geometry as { type: string, coordinates: any }
  if (g.type === 'Point') {
    return { lng: g.coordinates[0], lat: g.coordinates[1] }
  }
  if (g.type === 'LineString' || g.type === 'MultiLineString') {
    const lines: number[][][] = g.type === 'LineString' ? [g.coordinates] : g.coordinates
    const longest = lines.reduce((a, b) => (b.length > a.length ? b : a), [])
    const mid = longest[Math.floor(longest.length / 2)]
    return mid ? { lng: mid[0]!, lat: mid[1]! } : undefined
  }
  const box = isPolygonal(geometry) ? polygonBbox(geometry) : undefined
  return box ? { lng: (box.sw.lon + box.ne.lon) / 2, lat: (box.sw.lat + box.ne.lat) / 2 } : undefined
}

// Selects a drawn feature as a click on it would, with its popup (an
// aggregation area has none; the page opens its census panel), and asks the
// viewer to bring it into view.
function showFocus (target: CrossrefTarget, feature: Feature) {
  const at = anchorOf(feature.geometry)
  let fit = [feature]
  let popup: PopupFeature | undefined
  if (at) {
    switch (target.kind) {
      case 'stop':
        popup = stopPopupFeature(String(target.id), at)
        break
      case 'route':
        popup = routePopupFeature(String(target.id), feature.properties || {}, at)
        break
      case 'flex':
        popup = flexPopupFeature(String(feature.id ?? ''), feature.properties || {}, at)
        break
      case 'cluster': {
        const cluster = clusterById.value.get(target.id)
        if (cluster) {
          selectedClusterId.value = target.id
          popup = buildClusterPopup(cluster, at)
          // The anchor and every member stop, the far ends of its spokes,
          // as points, so the view leaves room for its tall popup below.
          fit = [feature, ...clusterLineFeatures.value.map(line => pointFeature((line.geometry as { coordinates: number[][] }).coordinates[1]!))]
        }
        break
      }
    }
  }
  popupFeatures.value = popup ? [popup] : []
  focusFeatures.value = fit
  focusKey.value++
}

function showPendingFocus () {
  const target = pendingFocus.value
  const feature = target ? featureFor(target) : undefined
  const shape = (feature?.geometry as { coordinates?: unknown } | undefined)?.coordinates
  if (!target || !feature || shape === focusedShape) {
    return
  }
  focusedShape = shape
  showFocus(target, feature)
  if (target.kind !== 'geography') {
    pendingFocus.value = null
  }
}

const { showToast } = useToastNotification()

function focusTarget (target: CrossrefTarget) {
  emit('selectionCleared')
  // Clears a focused cluster, which would hide every other stop.
  selectedClusterId.value = null
  popupFeatures.value = []
  focusedShape = undefined
  pendingFocus.value = target
  showPendingFocus()
  // Flex and aggregation areas are drawn later (the page asks only for ones
  // that will be); anything else the map isn't drawing is hidden by the
  // filters.
  const drawnLater = target.kind === 'flex' || target.kind === 'geography'
  if (pendingFocus.value && !drawnLater) {
    pendingFocus.value = null
    showToast('Not shown on the map with the current filters', 'warning')
  }
}

// A cleared request, as for a new run, drops a focus still waiting.
watch(() => props.focus?.key, () => {
  if (props.focus) {
    focusTarget(props.focus.target)
  } else {
    pendingFocus.value = null
  }
})
watch(() => (pendingFocus.value ? featureFor(pendingFocus.value) : undefined), showPendingFocus)
// An aggregation area is followed only while it is the one selected.
watch(() => props.selectedGeoid, (geoid) => {
  const target = pendingFocus.value
  if (target?.kind === 'geography' && target.geoid !== geoid) {
    pendingFocus.value = null
  }
})

// The selected aggregation area, drawn over everything in the highlight color.
const NO_FEATURES: Feature[] = []
const selectedAreaFeatures = computed((): Feature[] => {
  const geoid = props.selectedGeoid
  const feature = geoid ? featureFor({ kind: 'geography', geoid }) : undefined
  return feature ? [feature] : NO_FEATURES
})
</script>

<style scoped lang="scss">
.cal-map-outer {
  position:relative;
}
// Centered across the top of the map, which no panel covers while it shows.
.cal-map-place-hint {
  position: absolute;
  top: 6px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 10;
  display: flex;
  align-items: center;
  gap: 0.75rem;
}
.cal-map-share-button {
  position:absolute;
  right:50px;
  top:6px;
  z-index:10;
}
.cal-map-share {
  position:absolute;
  right:50px;
  top:50px;
  // As wide as its longest button
  min-width:300px;
  width:max-content;
  color:black;
  padding:5px;
  height:150px;
  // Over the sidebar's panels while it's open: it opens on request, and
  // downloads what they show.
  z-index:11;
}

// Right-side stack hosting the legend and any slotted panels (census etc.).
// It does not scroll itself: the legend keeps its height, and the panels above
// it shrink to the space left and scroll inside, so there is one scrollbar per
// panel rather than one for the whole stack as well.
.cal-map-sidebar {
  position: absolute;
  right: 50px;
  bottom: 30px;
  width: 400px;
  max-height: calc(100% - 60px);
  overflow: hidden;
  display: flex;
  flex-direction: column;
  gap: 8px;
  z-index: 10;
  pointer-events: none;

  > * {
    pointer-events: auto;
    flex: 0 1 auto;
    min-height: 0;
  }
}

/* Custom marker styles */
:deep(.custom-marker) {
  width: 24px;
  height: 24px;
  cursor: pointer;
  background-color: white;
  border: 2px solid grey;
  border-radius: 50%;
  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.3);
  display: flex;
  justify-content: center;
  align-items: center;

  i {
    font-size: 16px;
  }
}
</style>
