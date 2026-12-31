import { describe, expect, it } from 'vitest'
import { CHOROPLETH_INSUFFICIENT_COLOR, choroplethPalette } from './constants'
import {
  CHOROPLETH_DEFAULT_ELEMENT,
  buildChoroplethClassification,
  choroplethDefaultElement,
  choroplethExportFeatures,
  getChoroplethColor,
  pickChoroplethValue,
} from './choropleth'
import type { CensusGeographyData } from './census-columns'
import type { Feature, Geometry } from './geom'

function picked (entries: Array<[string, number | null]>): Map<string, number | null> {
  return new Map(entries)
}

describe('pickChoroplethValue', () => {
  it('returns 0 when the value is 0 (not null)', () => {
    expect(pickChoroplethValue({ x: 0, geoid: '1' }, 'x', false, undefined, 'eu', 'queryArea')).toBe(0)
  })

  it('returns null when the value is missing or non-finite', () => {
    expect(pickChoroplethValue({ geoid: '1' }, 'x', false, undefined, 'eu', 'queryArea')).toBeNull()
    expect(pickChoroplethValue({ x: null, geoid: '1' }, 'x', false, undefined, 'eu', 'queryArea')).toBeNull()
    expect(pickChoroplethValue({ x: 'not a number', geoid: '1' }, 'x', false, undefined, 'eu', 'queryArea')).toBeNull()
    expect(pickChoroplethValue({ x: Number.POSITIVE_INFINITY, geoid: '1' }, 'x', false, undefined, 'eu', 'queryArea')).toBeNull()
  })

  it('density mode scales by 1,000,000 / land area in m² → counts per km² of land', () => {
    // 1000 commuters on 5 km² (= 5,000,000 m²) of land, in a geography half
    // water = 200 per km²
    const geos = new Map<string, CensusGeographyData>([
      ['1', { id: 1, name: '', values: {}, intersectionRatio: 1, geometryArea: 10_000_000, landArea: 5_000_000, intersectionArea: 10_000_000 }],
    ])
    expect(pickChoroplethValue({ x: 1000, geoid: '1' }, 'x', true, geos, 'eu', 'queryArea')).toBe(200)
  })

  it('density mode returns null for a geography with no land, or none recorded', () => {
    for (const landArea of [0, null]) {
      const geos = new Map<string, CensusGeographyData>([
        ['1', { id: 1, name: '', values: {}, intersectionRatio: 1, geometryArea: 5_000_000, landArea, intersectionArea: 5_000_000 }],
      ])
      expect(pickChoroplethValue({ x: 0, geoid: '1' }, 'x', true, geos, 'eu', 'queryArea')).toBeNull()
    }
  })

  it('density mode returns null when the geography is missing', () => {
    expect(pickChoroplethValue({ x: 1000, geoid: '1' }, 'x', true, undefined, 'eu', 'queryArea')).toBeNull()
    const geos = new Map<string, CensusGeographyData>()
    expect(pickChoroplethValue({ x: 1000, geoid: '1' }, 'x', true, geos, 'eu', 'queryArea')).toBeNull()
  })

  describe('apportionment by mode', () => {
    // 1000 people, half the tract inside the query area, a fifth inside the
    // stop buffers and three tenths outside them. The aggregation row carries
    // the full-geography value.
    const geos = new Map<string, CensusGeographyData>([
      ['1', {
        id: 1,
        name: '',
        values: { b01003_001: 1000, b02001_002: 600 },
        geometryArea: 5_000_000,
        landArea: 4_000_000,
        intersectionArea: 2_500_000,
        intersectionRatio: 0.5,
        bufferIntersectionArea: 1_000_000,
        bufferIntersectionRatio: 0.2,
        outsideIntersectionArea: 1_500_000,
        outsideIntersectionRatio: 0.3,
      }],
    ])
    const row = { geoid: '1', total_population: 1000, pct_people_of_color: 0.4, visit_count_total: 42 }

    it('scales census counts by the selected clip', () => {
      expect(pickChoroplethValue(row, 'total_population', false, geos, 'eu', 'unclipped')).toBe(1000)
      expect(pickChoroplethValue(row, 'total_population', false, geos, 'eu', 'queryArea')).toBeCloseTo(500)
      expect(pickChoroplethValue(row, 'total_population', false, geos, 'eu', 'buffer')).toBeCloseTo(200)
      expect(pickChoroplethValue(row, 'total_population', false, geos, 'eu', 'outside')).toBeCloseTo(300)
    })

    it('leaves ratio columns unchanged — apportionment is scale-invariant', () => {
      for (const mode of ['unclipped', 'queryArea', 'buffer', 'outside'] as const) {
        expect(pickChoroplethValue(row, 'pct_people_of_color', false, geos, 'eu', mode)).toBeCloseTo(0.4)
      }
    })

    it('leaves stop-aggregation elements unclipped — they already count what the query returned', () => {
      for (const mode of ['unclipped', 'queryArea', 'buffer', 'outside'] as const) {
        expect(pickChoroplethValue(row, 'visit_count_total', false, geos, 'eu', mode)).toBe(42)
      }
    })

    it('density is clip-invariant — value and area scale together', () => {
      // 1000 people over the full 4 km² of land, in every mode.
      for (const mode of ['unclipped', 'queryArea', 'buffer', 'outside'] as const) {
        expect(pickChoroplethValue(row, 'total_population', true, geos, 'eu', mode)).toBe(250)
      }
    })
  })
})

describe('choroplethDefaultElement', () => {
  it('shades by stop visits, except outside the stop buffers', () => {
    for (const mode of ['unclipped', 'queryArea', 'buffer'] as const) {
      expect(choroplethDefaultElement(mode)).toBe(CHOROPLETH_DEFAULT_ELEMENT)
    }
    expect(choroplethDefaultElement('outside')).toBe('total_population')
  })
})

describe('buildChoroplethClassification', () => {
  it('marks hasInsufficient when any picked value is null', () => {
    const c = buildChoroplethClassification({
      pickedByGeoid: picked([['1', 10], ['2', null], ['3', 20]]),
      element: 'x', label: 'X', format: 'integer', isDensity: false,
    })
    expect(c.hasInsufficient).toBe(true)
    // null is excluded from values; 10 and 20 are present.
    expect(c.values).toEqual([10, 20])
  })

  it('does NOT mark hasInsufficient when 0 is the lowest value', () => {
    const c = buildChoroplethClassification({
      pickedByGeoid: picked([['1', 0], ['2', 5], ['3', 10]]),
      element: 'x', label: 'X', format: 'integer', isDensity: false,
    })
    expect(c.hasInsufficient).toBe(false)
    expect(c.values).toEqual([0, 5, 10])
  })

  it('palette is truncated to breaks.length + 1', () => {
    // 5 distinct values → up to 4 breaks → palette length ≤ 5.
    const c = buildChoroplethClassification({
      pickedByGeoid: picked([['1', 1], ['2', 2], ['3', 3], ['4', 4], ['5', 5]]),
      element: 'x', label: 'X', format: 'integer', isDensity: false,
    })
    expect(c.palette.length).toBe(c.breaks.length + 1)
    expect(c.palette.length).toBeLessThanOrEqual(choroplethPalette.length)
  })

  it('collapses palette when all values are identical', () => {
    const c = buildChoroplethClassification({
      pickedByGeoid: picked([['1', 7], ['2', 7], ['3', 7]]),
      element: 'x', label: 'X', format: 'integer', isDensity: false,
    })
    expect(c.breaks).toEqual([7])
    expect(c.palette.length).toBe(2)
  })

  it('handles all-null input without throwing', () => {
    const c = buildChoroplethClassification({
      pickedByGeoid: picked([['1', null], ['2', null]]),
      element: 'x', label: 'X', format: 'integer', isDensity: false,
    })
    expect(c.values).toEqual([])
    expect(c.hasInsufficient).toBe(true)
  })
})

describe('getChoroplethColor', () => {
  const palette = choroplethPalette
  const breaks = [100, 500, 1000, 5000]

  it('returns the insufficient color for null', () => {
    expect(getChoroplethColor(null, palette, breaks)).toBe(CHOROPLETH_INSUFFICIENT_COLOR)
  })

  it('routes 0 into the lowest bucket (not insufficient)', () => {
    expect(getChoroplethColor(0, palette, breaks)).toBe(palette[0])
  })

  it('routes mid-range values into mid buckets', () => {
    expect(getChoroplethColor(250, palette, breaks)).toBe(palette[1])
    expect(getChoroplethColor(750, palette, breaks)).toBe(palette[2])
    expect(getChoroplethColor(2500, palette, breaks)).toBe(palette[3])
  })

  it('routes >= last break into the highest bucket', () => {
    expect(getChoroplethColor(10_000, palette, breaks)).toBe(palette[palette.length - 1])
  })

  it('is inclusive on break boundaries (value <= break) so labels match', () => {
    // legend label "100 or less" must include exactly 100
    expect(getChoroplethColor(100, palette, breaks)).toBe(palette[0])
    expect(getChoroplethColor(500, palette, breaks)).toBe(palette[1])
  })
})

describe('choroplethExportFeatures', () => {
  const square = (size: number): Geometry => ({ type: 'Polygon', coordinates: [[[0, 0], [size, 0], [size, size], [0, 0]]] })
  const full = square(10)
  const tract: CensusGeographyData = {
    id: 1,
    name: 'Tract 1',
    values: { b01003_001: 1000 },
    geometryArea: 1000,
    landArea: 1000,
    intersectionArea: 800,
    intersectionRatio: 0.8,
    intersectionGeometry: square(8),
    bufferIntersectionArea: 300,
    bufferIntersectionRatio: 0.3,
    bufferIntersectionGeometry: square(3),
  }
  const drawn = (geometry: Geometry): Feature => ({ type: 'Feature', id: '1', geometry, properties: { geoid: 'g1', stops_count: 4 } })
  const exported = (geometry: Geometry, geography: CensusGeographyData, mode: 'unclipped' | 'buffer') =>
    choroplethExportFeatures([drawn(geometry)], new Map([['g1', geography]]), mode)

  it('exports an area as drawn, with its values scaled to the clip', () => {
    const [area] = exported(square(3), tract, 'buffer')
    expect(area!.geometry).toEqual(square(3))
    expect(area!.properties).toMatchObject({
      clipping_mode: 'Query area + stop buffers',
      intersection_area_m2: 300,
      total_population: 300,
      stops_count: 4,
    })
  })

  it('labels an area with the query area when the run has no stop buffers', () => {
    const noBuffers = { ...tract, bufferIntersectionArea: undefined, bufferIntersectionRatio: undefined, bufferIntersectionGeometry: undefined }
    const [area] = exported(square(8), noBuffers, 'buffer')
    expect(area!.properties).toMatchObject({ clipping_mode: 'Query area', intersection_area_m2: 800, total_population: 800 })
  })

  it('leaves out an area whose clipped outline has not loaded, unless unclipped', () => {
    const noOutlines = { ...tract, intersectionGeometry: undefined, bufferIntersectionGeometry: undefined }
    expect(exported(full, noOutlines, 'buffer')).toEqual([])
    const [area] = exported(full, noOutlines, 'unclipped')
    expect(area!.geometry).toEqual(full)
    expect(area!.properties.total_population).toBe(1000)
  })
})
