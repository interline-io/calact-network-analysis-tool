/**
 * Grouped defaults for scenario and WSDOT configurations.
 * Use this to avoid importing individual constants.
 * Property names match WSDOTReportConfig for easy spreading.
 */
export const SCENARIO_DEFAULTS = {
  tableDatasetName: 'acsdt5y2021',
  geoDatasetName: 'tiger2021',
  tableDatasetTable: 'b01001',
  tableDatasetTableCol: 'b01001_001',
  geoDatasetLayer: 'tract',
  aggregateLayer: 'state',
  routeHourCompatMode: true,
  stopLimit: 100,
  stopBufferRadius: 0,
  stopBufferLayer: 'tract',
} as const

export interface CannedBbox {
  label: string
  bboxString: string
}

export const cannedBboxes: Record<string, CannedBbox> = {
  'downtown-portland': { label: 'Downtown Portland, OR', bboxString: '-122.69075,45.51358,-122.66809,45.53306' },
  'downtown-portland-zoomed': { label: 'Downtown Portland, OR (zoomed)', bboxString: '-122.68308,45.52780,-122.68077,45.52932' },
  'greater-seattle': { label: 'Greater Seattle, WA', bboxString: '-124.876557,46.704561,-120.899506,49.018513' },
  'portland': { label: 'Portland, OR', bboxString: '-122.8,45.4,-122.5,45.7' },
  'greater-portland': { label: 'Greater Portland, OR', bboxString: '-124.545672,43.529645,-120.135723,46.549779' },
  'bend': { label: 'Bend, OR', bboxString: '-121.32895,44.04474,-121.29887,44.06547' },
  'eugene': { label: 'Eugene, OR', bboxString: '-123.11829,44.02712,-123.07870,44.05676' },
  'salem': { label: 'Salem, OR', bboxString: '-123.04563,44.93167,-123.01971,44.94815' },
  'wa': { label: 'Washington', bboxString: '-124.87621,45.17931,-116.41936,49.33295' },
  'wa+or': { label: 'Washington and Oregon', bboxString: '-127.300423,44.772916,-113.320321,47.625345' },
} as const

export enum RouteType {
  LightRail = 0,
  Subway = 1,
  IntercityRail = 2,
  Bus = 3,
  Ferry = 4,
}

export const routeTypeNames = new Map<RouteType, string>([
  [RouteType.LightRail, 'Light rail'],
  [RouteType.Subway, 'Subway'],
  [RouteType.IntercityRail, 'Intercity rail'],
  [RouteType.Bus, 'Bus'],
  [RouteType.Ferry, 'Ferry'],
])

/**
 * Icons for each route type (Material Design Icons)
 */
export const routeTypeIcons = new Map<RouteType, string>([
  [RouteType.LightRail, 'tram'],
  [RouteType.Subway, 'subway-variant'],
  [RouteType.IntercityRail, 'train'],
  [RouteType.Bus, 'bus'],
  [RouteType.Ferry, 'ferry'],
])

/**
 * Agency filter item with metadata about service types
 */
export interface AgencyFilterItem {
  name: string
  hasFixedRoute: boolean
  hasFlex: boolean
}

/**
 * Legacy color array for backward compatibility
 * For new code, prefer using categoricalColors from colors.ts
 * which uses d3-scale-chromatic for better color schemes
 */
export const colors = [
  '#e41a1c', // red - Light Rail
  '#ff7f00', // orange - Subway
  '#4daf4a', // green - Intercity Rail
  '#1f78b4', // blue - Bus
  '#984ea3', // purple - Ferry
  '#333333' // black - Other
] as const

export const dowValues = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday'
] as const

export type Weekday = typeof dowValues[number]

// Weekday keys ordered for JS Date.getDay() (0=Sun..6=Sat), so a date maps to
// its weekday via WEEKDAY_BY_GETDAY[date.getDay()]. Distinct from dowValues
// above, which is monday-first for UI ordering and can't be getDay()-indexed.
export const WEEKDAY_BY_GETDAY: readonly Weekday[] = [
  'sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday',
] as const

export const geomSources = {
  mapExtent: 'Covering extent of map',
  bbox: 'Dragging bounding box',
  adminBoundary: 'Administrative boundaries (US Census)',
  custom: 'Saved or uploaded boundaries',
} as const

// Uploaded geographies (#477) are cleaned up before use, unless the user turns
// a step off. NAT analyses gain little from survey-grade outlines, and every
// request in a run carries the polygon.
//
// Decimal places kept in each coordinate: 5 is about 1 m.
export const UPLOAD_COORDINATE_PRECISION = 5
// Visvalingam simplifying threshold, as the area in square degrees of the
// triangle a position makes with its neighbors: 1e-7 is about 850 m² at these
// latitudes, such as a 15 m jog in 115 m of border.
export const UPLOAD_SIMPLIFY_MIN_WEIGHT = 1e-7
// Larger files aren't read at all.
export const UPLOAD_MAX_FILE_BYTES = 50 * 1024 * 1024
// The largest content a saved geography or query can have: Interline stores
// user assets as documents of at most 2 MB, less room for the rest of the
// document.
export const USER_ASSET_MAX_BYTES = 1.9 * 1024 * 1024

export const routeColorModes = [
  'Mode',
  'Frequency',
  'Fare',
] as const

export type RouteColorMode = typeof routeColorModes[number]

export const dataDisplayModes = [
  'Agency',
  'Transit mode',
  'Route frequency',
  'Stop visits',
] as const

// 'Service area' is not in the selectable array (it's a report-only mode for flex data)
export type DataDisplayMode = typeof dataDisplayModes[number] | 'Service area'

export const weekdayModes = [
  'All',
  'Any',
] as const

export type WeekdayMode = typeof weekdayModes[number]

export const timeOfDayModes = [
  'All',
  'Partial',
] as const

export type TimeOfDayMode = typeof timeOfDayModes[number]

// Default start/end times populated when the user toggles "All Day" off
// under Filter > Time of Day. Chosen to cover a typical AM-peak window so
// the unchecked state produces an immediately visible filter.
// Headways shorter than this are treated as scheduling noise (e.g. bunched
// buses, capacity extras) and excluded from average/fastest/slowest frequency.
export const MIN_HEADWAY_SECONDS = 2 * 60

// Issue #368 frequency-caveat thresholds (kept generic so they catch a class of
// routes, not one example; tune if they fire too often/rarely in practice).
//
// Service is "irregular" when the longest contributing gap is at least this
// multiple of the median gap — i.e. headways are not stable across the day
// (commuter peaks, school trippers, midday gaps, etc.), so a single average
// frequency is not representative.
export const IRREGULAR_HEADWAY_RATIO = 3
// ...and the longest gap must also be a real multi-hour service break, not just
// a stretched gap on an otherwise-frequent route. Without this floor, a
// frequent all-day route with one larger early/late gap (e.g. a 13-min route
// with a 31-min late-night gap) trips the ratio test even though it runs
// consistently all day.
export const IRREGULAR_MIN_LARGEST_GAP_SECONDS = 2 * 60 * 60
// Require at least this many contributing gaps before judging variability, so a
// route with only one or two departures isn't called "irregular" on noise.
export const MIN_GAPS_FOR_IRREGULAR = 3
// Directions "differ materially" when their average headways diverge by more
// than this ratio (1.5 = one direction's average gap is at least 50% longer).
export const FREQUENCY_DIRECTION_DIVERGENCE_RATIO = 1.5

// The default transfer grade breakpoints, in seconds of wait after walking:
// missed from -5 to 0 minutes, close to 6, acceptable to 10, unacceptable to
// 20. A connection outside -5 to 20 minutes is not a transfer.
export const TRANSFER_GRADE_BREAKPOINTS = [-5 * 60, 0, 6 * 60, 10 * 60, 20 * 60] as const
// The default walking time per meter between two different stops: 1 second,
// about 3.6 km/h (2.2 mph).
export const TRANSFER_WALK_SECONDS_PER_METER = 1
// How far a stop may lie from the middle of the subject's own stops, in
// meters, and still be picked for the Transfer Analyst.
export const TRANSFER_STOP_REACH_METERS = 800
// The most of a cluster's stops the Transfer Analyst starts with: it asks for
// the distance between every pair, and a chained cluster can hold hundreds.
export const TRANSFER_MAX_CLUSTER_STOPS = 40

export const DEFAULT_TIME_WINDOW = {
  start: '06:00:00',
  end: '10:00:00',
} as const

export const baseMapStyles = [
  { name: 'Streets', icon: 'map-search', available: true },
  { name: 'Satellite', icon: 'satellite', available: false },
] as const

// Flex Services (DRT/Demand-Responsive Transit) constants
// Maps to GTFS-Flex extension fields from booking_rules.txt, stop_times.txt, and locations.geojson
// See: https://github.com/google/transit/blob/master/gtfs/spec/en/reference.md
// TODO: Connect to transitland-server GraphQL resolvers when implemented
// Related PR: https://github.com/interline-io/transitland-lib/pull/527

/**
 * Advance notice categories for flex/DRT services.
 * Maps to booking_rules.booking_type field in GTFS-Flex:
 *   0 = Real time booking (On-Demand)
 *   1 = Up to same-day booking with advance notice (Same Day)
 *   2 = Up to prior day(s) booking (More than 24 hours)
 */
export const flexAdvanceNoticeTypes = [
  'On-demand', // booking_type = 0: Real time booking
  'Same day', // booking_type = 1: Up to same-day booking with advance notice
  'More than 24 hours', // booking_type = 2: Up to prior day(s) booking
] as const

export type FlexAdvanceNoticeType = typeof flexAdvanceNoticeTypes[number]

/**
 * Maps advance notice UI labels to GTFS-Flex booking_type values
 */
export const flexAdvanceNoticeToBookingType: Record<FlexAdvanceNoticeType, number> = {
  'On-demand': 0,
  'Same day': 1,
  'More than 24 hours': 2,
}

/**
 * Pickup/Dropoff area types for flex services.
 * Based on pickup_type and drop_off_type fields in stop_times.txt:
 *
 * pickup_type/drop_off_type values in GTFS-Flex:
 *   0 = Regularly scheduled (not flex)
 *   1 = Not available
 *   2 = Must coordinate with driver/operator (flex service)
 *   3 = Must coordinate with driver (rare)
 *
 * Filter logic:
 *   - PU only: pickup_type = 2, drop_off_type = 1 (for all instances of location_id)
 *   - DO only: pickup_type = 1, drop_off_type = 2
 *   - PU and DO: Areas where both pickup and dropoff are available within the area.
 *     This includes entries where pickup_type = 2 AND drop_off_type = 2,
 *     or multiple entries for the same location_id with mixed types.
 */
export const flexAreaTypes = [
  'PU only', // Only pickups available (pickup_type=2, drop_off_type=1)
  'DO only', // Only dropoffs available (pickup_type=1, drop_off_type=2)
  'PU and DO', // Both pickup and dropoff available within area
] as const

export type FlexAreaType = typeof flexAreaTypes[number]

/**
 * Rider eligibility categories for flex services, from the feed's
 * `rider_eligibility_restrictions` tag in Transitland Atlas. A restricted
 * service carries only riders enrolled in or eligible for a specific program,
 * such as ADA paratransit or Medicaid transportation.
 */
export const flexRiderEligibilityTypes = [
  'No known restriction',
  'Eligibility restricted',
] as const

export type FlexRiderEligibilityType = typeof flexRiderEligibilityTypes[number]

// Shared by the Flex Services filter and the Flex Areas report column.
export const flexRiderEligibilityDescription = 'Eligibility restricted services carry only riders enrolled in or eligible for a specific program, such as ADA paratransit or Medicaid transportation. This comes from a feed tag in Transitland Atlas; areas from untagged feeds show No known restriction, which includes feeds not yet reviewed.'

/**
 * Color/styling modes for flex service areas on the map
 */
export const flexColorByModes = [
  'Agency', // Color areas by operating agency
  'Advance notice', // Color areas by booking_type category
  // TODO: Future feature - add 'Service Quality' option using
  // safe_duration_factor and safe_duration_offset for heatmap styling
] as const

export type FlexColorByMode = typeof flexColorByModes[number]

export interface FilterTag {
  label: string
  value: string
  active: boolean
}

/**
 * 5-class sequential blue palette for choropleth map shading.
 * Used in both feature generation (tne.vue) and legend CSS (legend.vue).
 */
export const choroplethPalette = ['#eff3ff', '#bdd7e7', '#6baed6', '#3182bd', '#08519c'] as const

/**
 * Fill color used for choropleth aggregation areas where the shaded element
 * has no value (raw ACS column missing, derivation hit a null guard, or the
 * geometry has no area). 0 is a meaningful count and gets a real bucket
 * color — only `null` reads as insufficient. Kept in sync with the
 * `.cal-choropleth-insufficient` swatch in legend.vue.
 */
export const CHOROPLETH_INSUFFICIENT_COLOR = '#e0e0e0'

/**
 * Human-readable labels for census geography aggregation layers.
 * Singular form for headings (e.g. "Aggregated by County"),
 * plural form for counts (e.g. "42 counties").
 */
// Side-panel layout sizes (px). Shared between tne.vue and the panel
// components so widths and the map's left padding stay in sync.
export const PANEL_PADDING = 20
export const QUERY_PANEL_WIDTH = 620
export const FILTER_MAIN_WIDTH = 300
export const FILTER_SUB_WIDTH = 400
export const FILTER_COLLAPSED_WIDTH = FILTER_MAIN_WIDTH + PANEL_PADDING
export const FILTER_EXPANDED_WIDTH = FILTER_MAIN_WIDTH + FILTER_SUB_WIDTH + PANEL_PADDING

// Default: 402 m ≈ 1/4 mile (Tom). 0 disables the feature.
export const STOP_BUFFER_DEFAULT_RADIUS = 402

// Tract is the default buffer layer. Block group ('bg') is also
// available wherever it's loaded; tract is kept as the default for stability.
export const STOP_BUFFER_DEFAULT_LAYER = 'tract'

// Seeded when the user enables a stop-clustering control: distance (meters, the
// PostGIS nearby_stops radius) on enabling clustering, transfer time (minutes) on
// enabling its optional filter, which is off (0) by default.
export const STOP_CLUSTER_DEFAULT_DISTANCE = 100
// A chained cluster of more stops than this makes the page ask whether to keep
// chaining. Chaining suits rural areas: across Oregon outside Portland, Salem
// and Eugene, the largest cluster has 12 stops at 100 m and 31 at 200 m, while
// at 200 m downtown Portland is one cluster of 141.
export const STOP_CLUSTER_CHAINED_MAX_STOPS = 100
export const STOP_CLUSTER_DEFAULT_MAX_TRANSFER_MINUTES = 60
// Seeded when the user filters clusters by agencies: TNExT's key hubs have 3.
export const STOP_CLUSTER_DEFAULT_MIN_AGENCIES = 3
// How far around a cluster's center to look for a better-known place to say it
// is near ("Portland Curbside Bus Stop, near Portland Union Station"), as a
// multiple of the cluster distance the user chose: the place is next door, not
// in the cluster. 250 m at the default 100 m.
export const STOP_CLUSTER_NEAR_RADIUS_FACTOR = 2.5
// The lookup's radius stops growing here however wide the cluster distance: in
// a dense downtown a wider circle holds more stops than one request returns.
export const STOP_CLUSTER_NEAR_MAX_RADIUS = 1000
// Feeds that must use the same name for a nearby place before a cluster is
// said to be near it.
export const CLUSTER_NEAR_MIN_FEEDS = 2

// Comparing a route with its duplicates in other feeds (src/scenario/route-match.ts),
// which decides the duplicate routes the result filter hides. Two trip runs match when they start
// within SIMILAR_ROUTE_START_TOLERANCE_SECONDS of each other and their first
// stops are within SIMILAR_ROUTE_FIRST_STOP_MAX_METERS, which keeps a trip from
// matching one that leaves the far end of the line at the same time. A route's
// trips run in another's when at least SIMILAR_ROUTE_RUN_IN_FRACTION of them
// are matched.
export const SIMILAR_ROUTE_START_TOLERANCE_SECONDS = 60
export const SIMILAR_ROUTE_FIRST_STOP_MAX_METERS = 500
export const SIMILAR_ROUTE_RUN_IN_FRACTION = 0.9

// Seeded when the user ticks a Fixed-Route Services threshold: route frequency
// (minutes between trips) and stop visits (total visits during the filtered
// period). Starting points only; the user edits the number in place.
export const ROUTE_FREQUENCY_DEFAULT_MINUTES = 15
export const STOP_VISITS_DEFAULT_TOTAL = 10
// Dollar amounts seeded when the fare amount checkboxes are ticked (#454).
export const FARE_MAX_DEFAULT = 2.5
export const FARE_MIN_DEFAULT = 1

// Accent color for cluster markers and the selected-cluster radius circle, kept
// distinct from the agency/mode palette. Single source of truth: map layers read
// it directly; legend.vue / map-popup.vue bind it into CSS via v-bind (no manual sync).
export const STOP_CLUSTER_COLOR = '#d6336c'

// The Transfer Analyst's two colors: one for what is picked, included or
// highlighted, and one for the rest.
export const TRANSFER_PICKED_COLOR = '#7a4dda'
export const TRANSFER_UNPICKED_COLOR = '#5b6470'

// Kilometers per degree of latitude.
export const KM_PER_DEGREE = 111.32

export const censusLayerLabels: Record<string, { singular: string, plural: string }> = {
  state: { singular: 'State', plural: 'states' },
  county: { singular: 'County', plural: 'counties' },
  tract: { singular: 'Census Tract', plural: 'census tracts' },
  bg: { singular: 'Block Group', plural: 'block groups' },
  place: { singular: 'City/Place', plural: 'cities/places' },
  cbsa: { singular: 'Metropolitan Area', plural: 'metropolitan areas' },
  csa: { singular: 'Combined Statistical Area', plural: 'combined statistical areas' },
  uac20: { singular: 'Urban Area', plural: 'urban areas' },
  rural: { singular: 'Rural Area', plural: 'rural areas' },
}

// Census layers from smallest to largest, the order the layer dropdowns list
// them in (#468). Layers not named here follow, alphabetically by label.
export const CENSUS_LAYER_SIZE_ORDER = [
  'bg',
  'tract',
  'place',
  'county',
  'uac20',
  'cbsa',
  'csa',
  'rural',
  'state',
]
