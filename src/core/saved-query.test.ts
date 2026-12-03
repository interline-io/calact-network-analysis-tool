import { describe, expect, it } from 'vitest'
import { fmtDateRange } from './datetime'
import {
  describeSavedQuery,
  isSavedQueryDocument,
  savedQueryDocument,
  savedQueryMetadata,
} from './saved-query'

describe('isSavedQueryDocument', () => {
  it('accepts a saved query document', () => {
    expect(isSavedQueryDocument(savedQueryDocument({ startDate: '2026-12-07', geomSource: 'bbox' }))).toBe(true)
    expect(isSavedQueryDocument(savedQueryDocument({}))).toBe(true)
  })

  it('rejects another type or version', () => {
    expect(isSavedQueryDocument({ type: 'admin_boundaries', version: 1, query: {} })).toBe(false)
    expect(isSavedQueryDocument({ type: 'calact_query', version: 2, query: {} })).toBe(false)
    expect(isSavedQueryDocument(undefined)).toBe(false)
  })

  it('rejects a query that isn\'t a flat map of strings', () => {
    expect(isSavedQueryDocument({ type: 'calact_query', version: 1 })).toBe(false)
    expect(isSavedQueryDocument({ type: 'calact_query', version: 1, query: ['bbox'] })).toBe(false)
    expect(isSavedQueryDocument({ type: 'calact_query', version: 1, query: { stopBufferRadius: 400 } })).toBe(false)
    expect(isSavedQueryDocument({ type: 'calact_query', version: 1, query: { selectedAgencies: ['A', 'B'] } })).toBe(false)
    expect(isSavedQueryDocument({ type: 'calact_query', version: 1, query: { bbox: { sw: [0, 0] } } })).toBe(false)
  })
})

describe('savedQueryMetadata', () => {
  it('lists a query by its dates, area and extent', () => {
    const query = { startDate: '2026-12-07', endDate: '2026-12-13', geomSource: 'adminBoundary', geographyIds: '1,2' }
    const metadata = savedQueryMetadata(query, 'Multnomah, Oregon', [-123, 45, -122, 46])
    expect(metadata).toEqual({
      start_date: '2026-12-07',
      end_date: '2026-12-13',
      geom_source: 'adminBoundary',
      area_label: 'Multnomah, Oregon',
      bbox: [-123, 45, -122, 46],
    })
    expect(describeSavedQuery({ metadata })).toBe('Multnomah, Oregon · 2026-12-07 to 2026-12-13')
  })

  it('leaves out an unknown extent', () => {
    const metadata = savedQueryMetadata({ startDate: '2026-12-07', endDate: '2026-12-07' }, 'Selected bounding box')
    expect(metadata).not.toHaveProperty('bbox')
    expect(describeSavedQuery({ metadata })).toBe('Selected bounding box · 2026-12-07')
  })
})

describe('fmtDateRange', () => {
  it('names a range, or one day', () => {
    expect(fmtDateRange('2026-12-07', '2026-12-13')).toBe('2026-12-07 to 2026-12-13')
    expect(fmtDateRange(new Date(2026, 11, 7), new Date(2026, 11, 7))).toBe('2026-12-07')
    expect(fmtDateRange(undefined, '2026-12-13')).toBe('2026-12-13')
  })
})
