import { geoidFips } from './census-buffer'
import { CENSUS_LAYER_SIZE_ORDER } from './constants'
import { summarizeNames } from './strings'

// Sorts layer options in place by CENSUS_LAYER_SIZE_ORDER.
export function sortCensusLayerOptions<T extends { value: string, label: string }> (options: T[]): T[] {
  const rank = (value: string) => {
    const i = CENSUS_LAYER_SIZE_ORDER.indexOf(value)
    return i < 0 ? CENSUS_LAYER_SIZE_ORDER.length : i
  }
  return options.sort((a, b) => rank(a.value) - rank(b.value) || a.label.localeCompare(b.label))
}

// A tract code as the Census writes it: `005102` is 51.02, `010100` is 101.
function tractNumber (code: string): string {
  const base = String(Number(code.slice(0, 4)))
  const suffix = code.slice(4)
  return suffix === '00' ? base : `${base}.${suffix}`
}

// A geography's name, as the Census gives it. Some TIGER datasets name a tract
// by its bare number ("51.02") and leave block groups unnamed, so those two
// are built from the GEOID ("Block Group 2, Census Tract 51.02"), whatever
// the dataset holds. The county isn't part of it: tract numbers repeat across
// counties.
export function censusGeographyName (layer: string | undefined, geoid: string, name?: string | null): string {
  const fips = geoidFips(geoid)
  if (layer === 'tract' && /^\d{11}$/.test(fips)) {
    return `Census Tract ${tractNumber(fips.slice(5))}`
  }
  if (layer === 'bg' && /^\d{12}$/.test(fips)) {
    return `Block Group ${fips.slice(11)}, Census Tract ${tractNumber(fips.slice(5, 11))}`
  }
  return name || geoid
}

// A geography's name with its state, as the boundary pickers show it:
// "Multnomah, Oregon". A name that already ends with its state, as a state's own
// ("Oregon") or a rural area's ("Rural Oregon") does, doesn't repeat it.
export function censusGeographyStateName (geo: {
  geoid: string
  name?: string | null
  layer?: { name: string } | null
  adm1_name?: string | null
}): string {
  const name = censusGeographyName(geo.layer?.name, geo.geoid, geo.name)
  const state = geo.adm1_name
  if (!state || name === state || name.endsWith(` ${state}`)) {
    return name
  }
  return `${name}, ${state}`
}

// A query's area, in a few words: an uploaded or saved boundary's name, the
// selected administrative boundaries (the first two past three), or the kind
// of box
export function queryAreaLabel (area: {
  geomSource: string
  // The name of an uploaded or saved query area
  queryAreaName?: string
  censusGeographies?: Parameters<typeof censusGeographyStateName>[0][]
}): string {
  if (area.geomSource === 'custom' && area.queryAreaName) {
    return area.queryAreaName
  }
  if (area.geomSource === 'adminBoundary' && area.censusGeographies?.length) {
    return summarizeNames(area.censusGeographies.map(censusGeographyStateName))
  }
  if (area.geomSource === 'mapExtent') {
    return 'Selected map extent'
  }
  return 'Selected bounding box'
}
