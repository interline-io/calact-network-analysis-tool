import type { AggClipMode, CensusValues, CensusGeographyData } from './census-columns'
import {
  CENSUS_COLUMNS,
  NON_ADDITIVE_CENSUS_COLUMNS,
  censusApportionArea,
  censusApportionRatio,
  deriveApportionedRow,
  deriveCensusRow,
} from './census-columns'

// FIPS-prefix-rollup-safe layers, coarse→fine: a finer geoid's FIPS digits start with
// its parent's (block group nests in tract, tract in county, county in state), so
// geoidFips prefix-matching rolls them up safely. Place/cbsa/csa/uac20/rural
// don't nest by FIPS and need server-side geometric containment (see #370).
export const HIERARCHICAL_TIGER_LAYERS = new Set(['state', 'county', 'tract', 'bg'])

// Whether a stop radius rules out aggregating by a layer: the stop buffers
// roll up only through layers that nest by FIPS code.
export function layerNeedsNoRadius (layer: string, stopBufferRadius: number): boolean {
  return stopBufferRadius > 0 && !HIERARCHICAL_TIGER_LAYERS.has(layer)
}

// Shared shape for `CensusGeographyData` (scenario pipeline) and
// `BufferGeographyIntersection` (per-entity buffer fetch) — both pass
// directly into `apportionBuffer` and `<cal-census-details>`.
export interface CensusGeographyEntry {
  geoid: string
  name?: string
  layer?: string
  geometryArea: number
  intersectionArea: number
  intersectionRatio?: number
  values: CensusValues
  // Buffer-fetch only, gated by `includeGeometry: true`.
  geometry?: GeoJSON.MultiPolygon
  intersectionGeometry?: GeoJSON.Geometry
}

// Entries carry the intersection selected by `mode`, so the details tables
// report the same clip the map is shaded by.
export function censusGeographyMapToEntries (
  m: Map<string, CensusGeographyData> | undefined,
  mode: AggClipMode,
): CensusGeographyEntry[] {
  if (!m) {
    return []
  }
  const out: CensusGeographyEntry[] = []
  for (const [geoid, data] of m) {
    out.push({
      geoid,
      name: data.name ?? undefined,
      layer: data.layer,
      geometryArea: data.geometryArea,
      intersectionArea: censusApportionArea(data, mode),
      intersectionRatio: censusApportionRatio(data, mode),
      values: data.values,
    })
  }
  return out
}

// An entry's intersection as a share of its geography.
export function censusEntryRatio (entry: CensusGeographyEntry): number {
  if (entry.intersectionRatio != null) {
    return entry.intersectionRatio
  }
  return entry.geometryArea > 0 ? entry.intersectionArea / entry.geometryArea : 0
}

// One geography's areas and demographics, as the census details table and the
// map's GeoJSON export list them. With `scaled`, counts cover only the
// intersection.
export function censusEntryRow (entry: CensusGeographyEntry, scaled: boolean): Record<string, string | number | null> {
  const ratio = censusEntryRatio(entry)
  return {
    geoid: entry.geoid,
    name: entry.name || '',
    geometry_area_m2: entry.geometryArea,
    intersection_area_m2: entry.intersectionArea,
    intersection_pct: ratio,
    ...(scaled ? deriveApportionedRow(entry.values, ratio) : deriveCensusRow(entry.values)),
  }
}

export function apportionBuffer (intersections: CensusGeographyEntry[]): {
  values: Record<string, number | null>
  pctCoverage: number
} {
  const apportioned: CensusValues = {}
  let totalGeometryArea = 0
  let totalIntersectionArea = 0
  for (const g of intersections) {
    if (!(g.geometryArea > 0)) {
      continue
    }
    const ratio = g.intersectionArea / g.geometryArea
    for (const [k, v] of Object.entries(g.values)) {
      if (typeof v === 'number' && Number.isFinite(v)) {
        apportioned[k] = (apportioned[k] ?? 0) + v * ratio
      }
    }
    totalGeometryArea += g.geometryArea
    totalIntersectionArea += g.intersectionArea
  }
  const values: Record<string, number | null> = {}
  for (const col of CENSUS_COLUMNS) {
    values[col.id] = NON_ADDITIVE_CENSUS_COLUMNS.has(col.id)
      ? null
      : col.derive(apportioned)
  }
  return {
    values,
    pctCoverage: totalGeometryArea > 0 ? totalIntersectionArea / totalGeometryArea : 0,
  }
}

// `"1400000US41051010602"` → `"41051010602"`. Returns input unchanged when no
// `US` marker is present (non-TIGER datasets).
export function geoidFips (geoid: string): string {
  const idx = geoid.indexOf('US')
  return idx < 0 ? geoid : geoid.slice(idx + 2)
}

export function geographiesForAggregationRow<T extends { geoid: string }> (
  rowGeoid: string,
  geographies: T[],
): T[] {
  const prefix = geoidFips(rowGeoid)
  if (!prefix) {
    return []
  }
  return geographies.filter(g => geoidFips(g.geoid).startsWith(prefix))
}
