// Isochrones (#486): the area a rider can reach from a point, or that can
// reach a point, within a set of travel times, from tlrouter's GET /isochrone
// (reached through the default Transitland backend at /routing/isochrone).
//
// Pure helpers: building the request, reading the response, and styling the
// bands, and the URL's forms of an access analysis's settings. The fetch
// itself lives in app/composables/useTransitlandIsochroneApi.ts.

import { interpolateGreens } from 'd3-scale-chromatic'
import { RouteType, type Feature, type Point } from '../core'

// Cutoffs offered in the panel, in minutes; more can be typed in, within the
// router's limits: at most 8, each 1 minute to 4 hours.
export const ISOCHRONE_CUTOFF_CHOICES = [10, 15, 30, 45, 60, 90]
export const ISOCHRONE_DEFAULT_CUTOFFS = [15, 30, 45]
export const ISOCHRONE_MAX_CUTOFFS = 8
export const ISOCHRONE_MAX_CUTOFF_MINUTES = 240

// Meters from the origin to the first stop (or the last stop to the
// destination). The router's own default.
export const ISOCHRONE_DEFAULT_MAX_WALK = 800
export const ISOCHRONE_MAX_WALK_CHOICES = [400, 800, 1200, 1600, 2400]

export const ISOCHRONE_DEFAULT_TIME = '08:00'

// The router's transit subtypes for the GTFS route types the scenario
// filters by. See ROUTETYPES in transitland-router's raptor/query.go.
const ROUTER_SUBTYPES = new Map<RouteType, string>([
  [RouteType.LightRail, 'tram'],
  [RouteType.Subway, 'subway'],
  [RouteType.IntercityRail, 'rail'],
  [RouteType.Bus, 'bus'],
  [RouteType.Ferry, 'ferry'],
])

export const ISOCHRONE_ROUTE_TYPES = [...ROUTER_SUBTYPES.keys()]

// What a rider may use: walking alone, or transit (with walking to, from and
// between stops) limited to some route types, or of every type.
export type IsochroneMode
  = | { walkOnly: true }
    | { walkOnly: false, routeTypes?: RouteType[] }

export interface IsochroneParams {
  place: Point
  // The area that can reach `place` by `time`, rather than the area reachable
  // from it.
  arriveBy: boolean
  date: string // yyyy-MM-dd
  time: string // HH:mm, wall clock at `place`
  cutoffs: number[] // minutes
  mode: IsochroneMode
  maxWalk: number // meters
}

// Contouring knobs, left at the router's defaults unless set from the debug
// menu. Blank (undefined) leaves the router default.
export interface IsochroneRenderOptions {
  expansion?: 'network' | 'disk'
  buffer?: number
  cellSize?: number
  generalize?: number
  denoise?: number
  smooth?: number
}

// The router's `mode` for a rider's options. Every route type the scenario
// filters by, or none named, is all of transit.
export function isochroneModeParam (mode: IsochroneMode): string {
  if (mode.walkOnly) {
    return 'WALK'
  }
  const types = mode.routeTypes
  if (!types || ISOCHRONE_ROUTE_TYPES.every(t => types.includes(t))) {
    return 'TRANSIT'
  }
  const subtypes = ISOCHRONE_ROUTE_TYPES.filter(t => types.includes(t)).map(t => ROUTER_SUBTYPES.get(t)!)
  // No route type left is no transit to ride.
  if (subtypes.length === 0) {
    return 'WALK'
  }
  return ['TRANSIT', ...subtypes].join(',')
}

// The route types a mode rides: none for walking alone, and every one for
// transit that names none
export function isochroneModeRouteTypes (mode: IsochroneMode): RouteType[] {
  return mode.walkOnly ? [] : [...(mode.routeTypes ?? ISOCHRONE_ROUTE_TYPES)]
}

// A mode in one form for each choice: route types the router knows, in
// order; none is walking alone, and all is every type (none named), as the
// router reads them.
export function normalizeIsochroneMode (mode: IsochroneMode): IsochroneMode {
  if (mode.walkOnly || !mode.routeTypes) {
    return mode.walkOnly ? { walkOnly: true } : { walkOnly: false }
  }
  const types = mode.routeTypes
  const routeTypes = ISOCHRONE_ROUTE_TYPES.filter(t => types.includes(t))
  if (routeTypes.length === 0) {
    return { walkOnly: true }
  }
  return routeTypes.length === ISOCHRONE_ROUTE_TYPES.length ? { walkOnly: false } : { walkOnly: false, routeTypes }
}

// The rider's options as the scenario's route type filter sets them: unset
// is every type, and a selection with none the router knows leaves only
// walking.
export function isochroneModeFromRouteTypes (routeTypes: RouteType[] | undefined): IsochroneMode {
  return normalizeIsochroneMode({ walkOnly: false, routeTypes })
}

// The query string for GET /isochrone.
export function isochroneQuery (p: IsochroneParams, render: IsochroneRenderOptions = {}): URLSearchParams {
  const q = new URLSearchParams()
  // The router searches backwards from toPlace for arrive-by, so the one
  // point goes in whichever place the direction names.
  q.set(p.arriveBy ? 'toPlace' : 'fromPlace', formatIsochronePlace(p.place))
  if (p.arriveBy) {
    q.set('arriveBy', 'true')
  }
  q.set('date', p.date)
  q.set('time', p.time.length === 5 ? `${p.time}:00` : p.time)
  for (const m of [...p.cutoffs].sort((a, b) => a - b)) {
    q.append('cutoff', `${m}m`)
  }
  q.set('mode', isochroneModeParam(p.mode))
  q.set('maxWalkingDistance', String(p.maxWalk))
  // The schedule alone: realtime would make "today" differ from every other
  // date, and the NAT plans from schedules.
  q.set('ignoreRealtimeUpdates', 'true')
  // The date asked for, as the scenario counts service: a date outside a
  // feed's service period has none, rather than a stand-in week's.
  q.set('useFallbackDates', 'false')
  // walkingSpeed is not sent: the walk providers ignore it (router #189).
  for (const [k, v] of Object.entries(render)) {
    if (v !== undefined && v !== '') {
      q.set(k, String(v))
    }
  }
  return q
}

// One band: the area within `minutes` of the place.
export interface IsochroneBand {
  minutes: number
  color: string
  feature: Feature
}

type IsochroneResult
  = | { bands: IsochroneBand[], error?: undefined }
    | { bands?: undefined, error: string }

// Sequential single hue, darkest for the shortest time, so nearer reads as
// more intense while the outer band stays visible on a light basemap: d3's
// Greens with its light half trimmed. Green, so access reads apart from the
// census choropleth's blues. A continuous scale, so every band of up to
// ISOCHRONE_MAX_CUTOFFS has its own shade.
const BAND_DARKEST = 1
const BAND_LIGHTEST = 0.5

// The darkest green: the access analysis's place marker.
export const ISOCHRONE_INK = '#00441b'

// WCAG's relative luminance of an "rgb(r, g, b)" color, as d3 writes them
function relativeLuminance (rgb: string): number {
  const [r = 0, g = 0, b = 0] = (rgb.match(/\d+/g) ?? []).map((c) => {
    const s = Number(c) / 255
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

// White or black text on a fill, whichever contrasts more. The better of
// the two is never under about 4.58:1, above WCAG's 4.5:1 for small text.
function textOn (fill: string): string {
  const l = relativeLuminance(fill)
  return 1.05 / (l + 0.05) >= (l + 0.05) / 0.05 ? '#fff' : '#000'
}

// Band `rank` of `total`'s colors, rank 0 being the shortest time.
export function isochroneBandColors (rank: number, total: number): { fill: string, text: string } {
  const t = total <= 1 ? BAND_DARKEST : BAND_DARKEST - (BAND_DARKEST - BAND_LIGHTEST) * (rank / (total - 1))
  const fill = interpolateGreens(t)
  return { fill, text: textOn(fill) }
}

// The colors of the band for `minutes` among the travel times asked for, so
// a travel time's button and its band on the map always match. A band the
// router timed a little differently takes the nearest one asked for.
export function isochroneCutoffColors (minutes: number, cutoffs: number[]): { fill: string, text: string } {
  const asked = [...new Set(cutoffs)].sort((a, b) => a - b)
  let rank = 0
  asked.forEach((c, i) => {
    if (Math.abs(c - minutes) < Math.abs(asked[rank]! - minutes)) {
      rank = i
    }
  })
  return isochroneBandColors(rank, asked.length)
}

function isPolygonal (f: any): boolean {
  return f?.geometry?.type === 'MultiPolygon' || f?.geometry?.type === 'Polygon'
}

// A band's travel time in seconds; undefined for a feature that has none.
function bandSeconds (f: any): number | undefined {
  const t = f?.properties?.time
  if (typeof t === 'number') {
    return t
  }
  const c = f?.properties?.contour
  return typeof c === 'number' ? c * 60 : undefined
}

// Read a response for the travel times asked for (minutes): its bands
// shortest first, colored, or the router's error. A body that isn't JSON
// (a proxy's HTML error page) is reported by status.
export function parseIsochroneResponse (status: number, body: string, cutoffs: number[]): IsochroneResult {
  let json: any
  try {
    json = JSON.parse(body)
  } catch {
    return { error: `Routing request failed (HTTP ${status})` }
  }
  if (json && typeof json.error === 'string') {
    return { error: json.error }
  }
  if (status < 200 || status >= 300) {
    return { error: `Routing request failed (HTTP ${status})` }
  }
  if (json?.type !== 'FeatureCollection' || !Array.isArray(json.features)) {
    return { error: 'Routing response was not a FeatureCollection' }
  }
  const polys = (json.features as any[])
    .filter(f => isPolygonal(f) && bandSeconds(f) !== undefined)
    .sort((a, b) => bandSeconds(a)! - bandSeconds(b)!)
  const bands = polys.map((f): IsochroneBand => {
    const seconds = bandSeconds(f)!
    const minutes = Math.round(seconds / 60)
    const color = isochroneCutoffColors(minutes, cutoffs).fill
    return {
      minutes,
      color,
      feature: {
        type: 'Feature',
        id: `isochrone-${seconds}`,
        geometry: f.geometry,
        properties: { ...f.properties, fill: color },
      },
    }
  })
  return { bands }
}

// Nothing reachable: no band has any area.
export function isochroneIsEmpty (bands: IsochroneBand[]): boolean {
  return bands.every(b => (b.feature.geometry.coordinates?.length ?? 0) === 0)
}

// Features for the map: longest first, so the shorter, darker bands they
// contain draw over them.
export function isochroneMapFeatures (bands: IsochroneBand[]): Feature[] {
  return [...bands].reverse().map(b => b.feature)
}

// "lat,lon" as the URL holds a place, its longitude wrapped into -180 to
// 180: a map panned to another copy of the world reports one past them.
export function formatIsochronePlace (p: Point): string {
  const lon = (((p.lon + 180) % 360) + 360) % 360 - 180
  return `${p.lat.toFixed(6)},${lon.toFixed(6)}`
}

// A download of an access analysis: its bands, and its place with the
// settings they were asked for, so the file says what it shows.
export interface IsochroneDownload {
  // Without the extension
  filename: string
  features: Feature[]
}

// name: the place's, such as the stop it was opened from; its coordinates
// otherwise.
export function isochroneDownload (p: IsochroneParams, bands: IsochroneBand[], name?: string): IsochroneDownload {
  return {
    filename: `access-analysis-${p.date}-${p.time.replace(':', '')}`,
    features: [
      ...bands.map(b => b.feature),
      {
        type: 'Feature',
        id: 'isochrone-place',
        geometry: { type: 'Point', coordinates: [p.place.lon, p.place.lat] },
        properties: {
          name: name ?? formatIsochronePlace(p.place),
          arrive_by: p.arriveBy,
          date: p.date,
          time: p.time,
          mode: isochroneModeParam(p.mode),
          max_walk_meters: p.maxWalk,
        },
      },
    ],
  }
}

export function parseIsochronePlace (s: string | undefined): Point | undefined {
  if (!s) {
    return undefined
  }
  // Exactly two numbers: Number('') is 0, so an empty part would read as
  // the equator or the prime meridian.
  const parts = s.split(',')
  if (parts.length !== 2 || parts.some(p => p.trim() === '')) {
    return undefined
  }
  const [lat, lon] = parts.map(Number) as [number, number]
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    return undefined
  }
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    return undefined
  }
  return { lat, lon }
}

// A travel time as typed: minutes ("90"), or hours and minutes ("1h30m",
// "1h 30m", "2h", "45m"). Undefined unless it's within the router's range.
export function parseIsochroneCutoff (text: string): number | undefined {
  const m = /^\s*(?:(\d+)\s*h)?\s*(?:(\d+)\s*m?)?\s*$/i.exec(text)
  if (!m || (m[1] === undefined && m[2] === undefined)) {
    return undefined
  }
  const minutes = Number(m[1] ?? 0) * 60 + Number(m[2] ?? 0)
  return minutes >= 1 && minutes <= ISOCHRONE_MAX_CUTOFF_MINUTES ? minutes : undefined
}

// A clock time a time field can show, as the URL holds one: 00:00 to 23:59.
export function isClockTime (s: string | undefined): s is string {
  return !!s && /^([01]\d|2[0-3]):[0-5]\d$/.test(s)
}

// Travel times as the URL lists them ("15,30,45"): whole minutes within the
// router's range, each once, shortest first, as many as the router takes.
// Undefined for none.
export function parseIsochroneUrlCutoffs (s: string | undefined): number[] | undefined {
  if (!s) {
    return undefined
  }
  const cutoffs = [...new Set(s.split(',').map(Number))]
    .filter(n => Number.isInteger(n) && n >= 1 && n <= ISOCHRONE_MAX_CUTOFF_MINUTES)
    .sort((a, b) => a - b)
    .slice(0, ISOCHRONE_MAX_CUTOFFS)
  return cutoffs.length ? cutoffs : undefined
}

export function formatIsochroneUrlCutoffs (cutoffs: number[]): string {
  return [...cutoffs].sort((a, b) => a - b).join(',')
}

// A ride as the URL holds it: "walk", "transit" (every route type), or a
// comma list of route types. Undefined for anything else.
export function parseIsochroneUrlMode (s: string | undefined): IsochroneMode | undefined {
  if (s === 'walk') {
    return { walkOnly: true }
  }
  if (s === 'transit') {
    return { walkOnly: false }
  }
  if (!s) {
    return undefined
  }
  const types = s.split(',').map(Number).filter(n => ISOCHRONE_ROUTE_TYPES.includes(n as RouteType)) as RouteType[]
  return types.length ? normalizeIsochroneMode({ walkOnly: false, routeTypes: types }) : undefined
}

export function formatIsochroneUrlMode (mode: IsochroneMode): string {
  const m = normalizeIsochroneMode(mode)
  if (m.walkOnly) {
    return 'walk'
  }
  return m.routeTypes ? m.routeTypes.join(',') : 'transit'
}
