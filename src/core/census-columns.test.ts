import { describe, expect, it } from 'vitest'
import {
  CENSUS_COLUMNS,
  censusApportionArea,
  censusApportionGeometry,
  censusApportionMode,
  censusApportionRatio,
  censusClip,
  deriveApportionedColumn,
  deriveApportionedRow,
  formatAcsDatasetLabel,
  formatArea,
  formatCensusBucketLabel,
  formatCensusValue,
  summarizeApportioned,
  type CensusGeographyData,
  type CensusValues,
} from './census-columns'

function byId (id: string) {
  const col = CENSUS_COLUMNS.find(c => c.id === id)
  if (!col) {
    throw new Error(`unknown column ${id}`)
  }
  return col
}

function geo (over: Partial<CensusGeographyData> = {}): CensusGeographyData {
  return {
    id: 1,
    name: 'Tract 1',
    values: {},
    geometryArea: 1000,
    landArea: 1000,
    intersectionArea: 600,
    intersectionRatio: 0.6,
    ...over,
  }
}

describe('derivations', () => {
  it('pct_people_of_color = (total − white_alone) / total', () => {
    const col = byId('pct_people_of_color')
    expect(col.derive({ b01003_001: 1000, b02001_002: 600 })).toBeCloseTo(0.4)
    expect(col.derive({ b01003_001: 0, b02001_002: 0 })).toBeNull()
    expect(col.derive({ b01003_001: 1000 })).toBeNull()
  })

  it('pct_no_vehicle sums owner + renter no-vehicle counts over total', () => {
    const col = byId('pct_no_vehicle')
    expect(col.derive({ b25044_001: 1000, b25044_003: 50, b25044_010: 150 })).toBeCloseTo(0.2)
    // Missing one of the components still works (treated as 0)
    expect(col.derive({ b25044_001: 1000, b25044_010: 200 })).toBeCloseTo(0.2)
    expect(col.derive({ b25044_001: 1000 })).toBeNull()
  })

  it('pct_below_200_poverty = (total − at-or-above-200%) / total', () => {
    const col = byId('pct_below_200_poverty')
    expect(col.derive({ c17002_001: 1000, c17002_008: 300 })).toBeCloseTo(0.7)
    expect(col.derive({ c17002_001: 0, c17002_008: 0 })).toBeNull()
  })

  it('avg_household_size = total_pop / occupied_units', () => {
    const col = byId('avg_household_size')
    expect(col.derive({ b01003_001: 2500, b25002_002: 1000 })).toBeCloseTo(2.5)
    expect(col.derive({ b01003_001: 2500, b25002_002: 0 })).toBeNull()
  })

  it('pct_rental_households = renter-occupied units / total occupied units', () => {
    const col = byId('pct_rental_households')
    expect(col.derive({ b25003_001: 1000, b25003_003: 400 })).toBeCloseTo(0.4)
    expect(col.derive({ b25003_001: 0, b25003_003: 0 })).toBeNull()
    expect(col.derive({ b25003_001: 1000 })).toBeNull()
  })

  it('youth_under_18 sums the expected B01001 age buckets', () => {
    const col = byId('youth_under_18')
    const values: CensusValues = {
      b01001_003: 10, b01001_004: 20, b01001_005: 30, b01001_006: 40,
      b01001_027: 11, b01001_028: 21, b01001_029: 31, b01001_030: 41,
    }
    expect(col.derive(values)).toBe(204)
  })

  it('adults_65_plus sums the expected B01001 age buckets', () => {
    const col = byId('adults_65_plus')
    const values: CensusValues = {
      b01001_020: 1, b01001_021: 2, b01001_022: 3, b01001_023: 4, b01001_024: 5, b01001_025: 6,
      b01001_044: 1, b01001_045: 2, b01001_046: 3, b01001_047: 4, b01001_048: 5, b01001_049: 6,
    }
    expect(col.derive(values)).toBe(42)
  })

  it('partial age data sums what is present (rather than returning null)', () => {
    const col = byId('adults_65_plus')
    expect(col.derive({ b01001_025: 10 })).toBe(10)
  })
})

describe('formatCensusValue', () => {
  it('renders null as em-dash regardless of format', () => {
    expect(formatCensusValue(null, 'integer')).toBe('—')
    expect(formatCensusValue(null, 'percent')).toBe('—')
    expect(formatCensusValue(null, 'currency')).toBe('—')
    expect(formatCensusValue(null, 'decimal')).toBe('—')
  })

  it('formats percent as 1-decimal %', () => {
    expect(formatCensusValue(0.1234, 'percent')).toBe('12.3%')
  })

  it('formats currency as USD with no decimals', () => {
    expect(formatCensusValue(65432, 'currency')).toBe('$65,432')
  })

  it('formats decimal to 2 places', () => {
    expect(formatCensusValue(2.4567, 'decimal')).toBe('2.46')
  })
})

describe('censusApportionRatio / censusApportionArea', () => {
  const clipped = geo({
    geometryArea: 1000,
    intersectionArea: 600,
    intersectionRatio: 0.6,
    bufferIntersectionArea: 250,
    bufferIntersectionRatio: 0.25,
    outsideIntersectionArea: 350,
    outsideIntersectionRatio: 0.35,
  })

  it('picks the clip named by the mode', () => {
    expect(censusApportionRatio(clipped, 'unclipped')).toBe(1)
    expect(censusApportionRatio(clipped, 'queryArea')).toBe(0.6)
    expect(censusApportionRatio(clipped, 'buffer')).toBe(0.25)
    expect(censusApportionRatio(clipped, 'outside')).toBe(0.35)

    expect(censusApportionArea(clipped, 'unclipped')).toBe(1000)
    expect(censusApportionArea(clipped, 'queryArea')).toBe(600)
    expect(censusApportionArea(clipped, 'buffer')).toBe(250)
    expect(censusApportionArea(clipped, 'outside')).toBe(350)
  })

  it('falls back to the query area when no stop-buffer clip was fetched', () => {
    const noBuffer = geo({ intersectionRatio: 0.6, intersectionArea: 600 })
    for (const mode of ['buffer', 'outside'] as const) {
      expect(censusApportionRatio(noBuffer, mode)).toBe(0.6)
      expect(censusApportionArea(noBuffer, mode)).toBe(600)
      expect(censusApportionMode(noBuffer, mode)).toBe('queryArea')
    }
  })

  it('keeps a zero stop-buffer clip rather than falling back to the query area', () => {
    const outsideBuffers = geo({ bufferIntersectionArea: 0, bufferIntersectionRatio: 0 })
    expect(censusApportionRatio(outsideBuffers, 'buffer')).toBe(0)
    expect(censusApportionArea(outsideBuffers, 'buffer')).toBe(0)
    expect(censusApportionMode(outsideBuffers, 'buffer')).toBe('buffer')

    const insideBuffers = geo({ outsideIntersectionArea: 0, outsideIntersectionRatio: 0 })
    expect(censusApportionRatio(insideBuffers, 'outside')).toBe(0)
    expect(censusApportionArea(insideBuffers, 'outside')).toBe(0)
    expect(censusApportionMode(insideBuffers, 'outside')).toBe('outside')
  })

  // The census panel reports each clip separately, so a missing one has to
  // stay missing rather than become the query area.
  it('has no clip in place of one the scenario never fetched', () => {
    const noBuffer = geo({ intersectionRatio: 0.6, intersectionArea: 600 })
    expect(censusClip(noBuffer, 'buffer')).toBeNull()
    expect(censusClip(noBuffer, 'outside')).toBeNull()
    expect(censusClip(noBuffer, 'queryArea')).toEqual({ ratio: 0.6, area: 600, geometry: undefined })
    expect(censusClip(clipped, 'outside')).toEqual({ ratio: 0.35, area: 350, geometry: undefined })
  })
})

describe('censusApportionGeometry', () => {
  const queryAreaGeom = { type: 'Polygon', coordinates: [[[0, 0]]] }
  const bufferGeom = { type: 'Polygon', coordinates: [[[1, 1]]] }
  const outsideGeom = { type: 'Polygon', coordinates: [[[2, 2]]] }

  it('picks the outline matching the mode', () => {
    const g = geo({
      intersectionGeometry: queryAreaGeom,
      bufferIntersectionArea: 250,
      bufferIntersectionRatio: 0.25,
      bufferIntersectionGeometry: bufferGeom,
      outsideIntersectionArea: 350,
      outsideIntersectionRatio: 0.35,
      outsideIntersectionGeometry: outsideGeom,
    })
    expect(censusApportionGeometry(g, 'queryArea')).toBe(queryAreaGeom)
    expect(censusApportionGeometry(g, 'buffer')).toBe(bufferGeom)
    expect(censusApportionGeometry(g, 'outside')).toBe(outsideGeom)
  })

  it('has no outline for unclipped — the caller draws the full geography', () => {
    const g = geo({ intersectionGeometry: queryAreaGeom })
    expect(censusApportionGeometry(g, 'unclipped')).toBeUndefined()
  })

  it('falls back with the ratio when the scenario fetched no stop-buffer clip', () => {
    const g = geo({ intersectionGeometry: queryAreaGeom })
    expect(censusApportionGeometry(g, 'buffer')).toBe(queryAreaGeom)
    expect(censusApportionGeometry(g, 'outside')).toBe(queryAreaGeom)
  })

  it('is undefined when the outlines were never fetched', () => {
    expect(censusApportionGeometry(geo(), 'queryArea')).toBeUndefined()
  })
})

describe('summarizeApportioned', () => {
  it('sums raw values apportioned by intersection ratio and runs derivations', () => {
    const geos = new Map([
      ['1', geo({ values: { b01003_001: 1000, b02001_002: 600 }, intersectionRatio: 1.0 })],
      ['2', geo({ values: { b01003_001: 500, b02001_002: 400 }, intersectionRatio: 0.5 })],
    ])
    const { raw, derived } = summarizeApportioned(['1', '2'], geos, 'queryArea')
    // 1000*1.0 + 500*0.5 = 1250
    expect(raw.b01003_001).toBe(1250)
    // 600*1.0 + 400*0.5 = 800
    expect(raw.b02001_002).toBe(800)
    // POC% = (1250 − 800) / 1250 = 0.36
    expect(derived.pct_people_of_color).toBeCloseTo(0.36)
    expect(derived.total_population).toBe(1250)
  })

  it('totals follow the selected clip', () => {
    const geos = new Map([
      ['1', geo({
        values: { b01003_001: 1000 },
        intersectionRatio: 0.5,
        bufferIntersectionRatio: 0.2,
        outsideIntersectionRatio: 0.3,
      })],
    ])
    expect(summarizeApportioned(['1'], geos, 'unclipped').derived.total_population).toBe(1000)
    expect(summarizeApportioned(['1'], geos, 'queryArea').derived.total_population).toBe(500)
    expect(summarizeApportioned(['1'], geos, 'buffer').derived.total_population).toBe(200)
    expect(summarizeApportioned(['1'], geos, 'outside').derived.total_population).toBe(300)
  })
})

describe('deriveApportionedRow', () => {
  it('scales additive count columns by the intersection ratio', () => {
    const values: CensusValues = { b01003_001: 1000 }
    const out = deriveApportionedRow(values, 0.6)
    expect(out.total_population).toBeCloseTo(600)
  })

  it('leaves ratio columns unchanged (scale-invariant)', () => {
    const values: CensusValues = { b01003_001: 1000, b02001_002: 600 }
    // Full geography: (1000 − 600) / 1000 = 0.4
    // Apportioned: (600 − 360) / 600 = 0.4
    const out = deriveApportionedRow(values, 0.6)
    expect(out.pct_people_of_color).toBeCloseTo(0.4)
  })

  it('reads through the full value for non-additive columns', () => {
    const values: CensusValues = { b19013_001: 65000 }
    const out = deriveApportionedRow(values, 0.5)
    expect(out.median_household_income).toBe(65000)
  })

  it('has no median when the clip holds none of the geography', () => {
    const values: CensusValues = { b01003_001: 1000, b02001_002: 600, b19013_001: 65000 }
    const out = deriveApportionedRow(values, 0)
    expect(out.total_population).toBe(0)
    // Ratio columns come out 0/0, and the median goes with them.
    expect(out.pct_people_of_color).toBeNull()
    expect(out.median_household_income).toBeNull()
    expect(deriveApportionedColumn(values, 0, 'median_household_income')).toBeNull()
  })
})

describe('formatArea', () => {
  it('switches m² to km² at 1,000,000', () => {
    expect(formatArea(1500, 'eu')).toBe('1,500 m²')
    expect(formatArea(1_000_000, 'eu')).toBe('1.00 km²')
    expect(formatArea(2_500_000, 'eu')).toBe('2.50 km²')
  })

  it('takes the unit from a whole when given one', () => {
    // 0.08 mi² alone reads in ft², but beside its 0.13 mi² whole it reads in mi².
    expect(formatArea(207_200, 'us')).toBe('2,230,282 ft²')
    expect(formatArea(207_200, 'us', 336_700)).toBe('0.08 mi²')
    expect(formatArea(500_000, 'eu', 2_000_000)).toBe('0.50 km²')
  })
})

describe('formatCensusBucketLabel', () => {
  const breaks = [100, 500, 1000, 5000]
  const paletteLength = 5

  it('first bucket reads "X or less"', () => {
    expect(formatCensusBucketLabel(0, breaks, paletteLength, 'integer')).toBe('100 or less')
  })

  it('middle buckets read "X to Y"', () => {
    expect(formatCensusBucketLabel(1, breaks, paletteLength, 'integer')).toBe('100 to 500')
    expect(formatCensusBucketLabel(2, breaks, paletteLength, 'integer')).toBe('500 to 1,000')
  })

  it('last bucket reads "X or greater"', () => {
    expect(formatCensusBucketLabel(4, breaks, paletteLength, 'integer')).toBe('5,000 or greater')
  })

  it('uses the declared format for each column', () => {
    expect(formatCensusBucketLabel(0, [50000], 2, 'currency')).toBe('$50,000 or less')
    expect(formatCensusBucketLabel(0, [0.2], 2, 'percent')).toBe('20.0% or less')
  })
})

describe('formatAcsDatasetLabel', () => {
  it('parses standard Transitland dataset names', () => {
    expect(formatAcsDatasetLabel('acsdt5y2021')).toBe('ACS 5-year 2021')
    expect(formatAcsDatasetLabel('acsdt1y2022')).toBe('ACS 1-year 2022')
  })

  it('falls back to raw string on unknown format', () => {
    expect(formatAcsDatasetLabel('something-else')).toBe('something-else')
  })
})
