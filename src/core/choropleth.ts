import { CHOROPLETH_INSUFFICIENT_COLOR, choroplethPalette } from './constants'
import { AGG_CLIP_MODE_OPTIONS, CENSUS_COLUMNS, censusApportionGeometry, censusApportionMode, censusApportionRatio, deriveApportionedColumn, sqMetersPerLargeUnit, toFiniteNumber, type AggClipMode, type CensusFormat, type UnitSystem, type CensusGeographyData } from './census-columns'
import { censusEntryRow, censusGeographyMapToEntries } from './census-buffer'
import type { Feature } from './geom'

// Pure choropleth math. Convention: `null` means insufficient data (excluded
// from breaks, painted with CHOROPLETH_INSUFFICIENT_COLOR); `0` is a real
// count and lands in the lowest bucket.

export const CHOROPLETH_DEFAULT_ELEMENT = 'visit_count_total'

// The default shading element, used until the user picks one. Outside the stop
// buffers there are no stops to count, so that clip defaults to population.
export function choroplethDefaultElement (mode: AggClipMode): string {
  return mode === 'outside' ? 'total_population' : CHOROPLETH_DEFAULT_ELEMENT
}

// Stop-aggregation choropleth elements (not census). Listed alongside
// CENSUS_COLUMNS in the "Shade map by" dropdown. None are density-eligible:
// the numerator is the bbox slice while the divisor would be the full
// land area, so partial-coverage geographies under-report.
export interface StopAggChoroplethOption {
  value: string
  label: string
  densityEligible: boolean
}

export const STOP_AGG_CHOROPLETH_OPTIONS: StopAggChoroplethOption[] = [
  { value: CHOROPLETH_DEFAULT_ELEMENT, label: 'Total stop visits', densityEligible: false },
  { value: 'stops_count', label: 'Number of stops', densityEligible: false },
]

// Element IDs from STOP_AGG_CHOROPLETH_OPTIONS, set form. The hover tooltip
// skips the "shaded" line for these to avoid duplicating already-shown counts.
export const STOP_AGG_ELEMENT_IDS = new Set<string>(
  STOP_AGG_CHOROPLETH_OPTIONS.map(o => o.value),
)

// Full set of "Shade map by" dropdown options (stop-aggregation + census).
export const CHOROPLETH_ELEMENT_OPTIONS: { label: string, value: string }[] = [
  ...STOP_AGG_CHOROPLETH_OPTIONS.map(o => ({ label: o.label, value: o.value })),
  ...CENSUS_COLUMNS.map(c => ({ label: c.label, value: c.id })),
]

const DENSITY_ELIGIBLE_BY_ELEMENT: Record<string, boolean> = {
  ...Object.fromEntries(STOP_AGG_CHOROPLETH_OPTIONS.map(o => [o.value, o.densityEligible])),
  ...Object.fromEntries(CENSUS_COLUMNS.map(c => [c.id, c.densityEligible])),
}

// Whether the "Shade as density" toggle applies to the given element id.
export function isElementDensityEligible (elementId: string): boolean {
  return DENSITY_ELIGIBLE_BY_ELEMENT[elementId] === true
}

export interface ChoroplethClassification {
  element: string
  label: string
  format: CensusFormat
  palette: readonly string[]
  values: number[]
  breaks: number[]
  hasInsufficient: boolean
  // values/breaks are per km² when true.
  isDensity: boolean
}

// The number a geography is shaded by: the aggregation row's value for
// `element`, apportioned to the clip `mode` selects.
export function pickChoroplethValue (
  agg: Record<string, unknown>,
  element: string,
  isDensity: boolean,
  geographies: Map<string, CensusGeographyData> | undefined,
  unitSystem: UnitSystem,
  mode: AggClipMode,
): number | null {
  const n = toFiniteNumber(agg[element])
  if (n === null) { return null }
  const geo = geographies?.get(agg.geoid as string)
  // Density is clip-invariant — a clip scales the value and the area it covers
  // by the same ratio — so it always reports over the full geography.
  if (isDensity) { return densityPerArea(n, geo?.landArea, unitSystem) }
  if (!geo) { return n }
  const ratio = censusApportionRatio(geo, mode)
  // Stop-aggregation elements count what the query actually returned, so
  // there's nothing to apportion.
  if (ratio === 1 || !CENSUS_COLUMNS.some(c => c.id === element)) { return n }
  return deriveApportionedColumn(geo.values, ratio, element)
}

// Counts per km² (eu) or per mi² (us). Returns null when the value or area is
// missing, or the area is 0, as the land area of an all-water tract is.
export function densityPerArea (
  value: number | null,
  areaM2: number | null | undefined,
  unitSystem: UnitSystem,
): number | null {
  if (value === null || !Number.isFinite(value) || !areaM2 || areaM2 <= 0) {
    return null
  }
  return (value * sqMetersPerLargeUnit(unitSystem)) / areaM2
}

// Quantile breaks are deduped (so the legend doesn't show empty buckets when
// many geographies share a value); the palette is truncated to match.
export function buildChoroplethClassification (args: {
  pickedByGeoid: Map<string, number | null>
  element: string
  label: string
  format: CensusFormat
  isDensity: boolean
}): ChoroplethClassification {
  const values: number[] = []
  let hasInsufficient = false
  for (const v of args.pickedByGeoid.values()) {
    if (v === null) {
      hasInsufficient = true
    } else {
      values.push(v)
    }
  }
  values.sort((a, b) => a - b)

  const fullPalette = choroplethPalette
  const numClasses = fullPalette.length

  // TODO: equal-interval fallback when dedup collapses breaks.
  const rawBreaks: number[] = []
  for (let i = 1; i < numClasses; i++) {
    const idx = Math.floor((i / numClasses) * values.length)
    rawBreaks.push(values[idx] ?? 0)
  }
  const breaks = Array.from(new Set(rawBreaks))
  const palette = fullPalette.slice(0, breaks.length + 1)

  return {
    element: args.element,
    label: args.label,
    format: args.format,
    palette,
    values,
    breaks,
    hasInsufficient,
    isDensity: args.isDensity,
  }
}

export function getChoroplethColor (
  value: number | null,
  palette: readonly string[],
  breaks: number[],
): string {
  if (value === null) {
    return CHOROPLETH_INSUFFICIENT_COLOR
  }
  for (let i = 0; i < breaks.length; i++) {
    if (value <= breaks[i]!) {
      return palette[i]!
    }
  }
  return palette[palette.length - 1]!
}

// The choropleth's features for a GeoJSON download, each with its geography's
// demographics scaled to the clip.
//
// Leaves out a geography whose clipped outline hasn't loaded. The feature holds
// its full outline until then, which would contradict the clipped area and
// demographics beside it.
export function choroplethExportFeatures (
  features: Feature[],
  geographies: Map<string, CensusGeographyData> | undefined,
  mode: AggClipMode,
): Feature[] {
  const entries = new Map(censusGeographyMapToEntries(geographies, mode).map(e => [e.geoid, e]))
  const out: Feature[] = []
  for (const f of features) {
    const p = f.properties
    const geography = geographies?.get(p.geoid)
    const entry = entries.get(p.geoid)
    if (!geography || !entry) { continue }
    // The clip the values use, which isn't `mode` in a run with no stop buffers.
    const clip = censusApportionMode(geography, mode)
    if (clip !== 'unclipped' && !censusApportionGeometry(geography, mode)) { continue }
    out.push({
      type: 'Feature',
      id: f.id,
      geometry: f.geometry,
      properties: {
        'fill': p.fill,
        'fill-opacity': p['fill-opacity'],
        'clipping_mode': AGG_CLIP_MODE_OPTIONS.find(o => o.value === clip)?.label,
        ...censusEntryRow(entry, true),
        'stops_count': p.stops_count,
        'routes_count': p.routes_count,
        'agencies_count': p.agencies_count,
        'visit_count_total': p.visit_count_total,
      },
    })
  }
  return out
}
