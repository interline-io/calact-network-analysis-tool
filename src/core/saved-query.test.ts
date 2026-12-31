import { describe, expect, it } from 'vitest'
import { isSavedQueryDocument, savedQueryDocument } from './saved-query'

describe('isSavedQueryDocument', () => {
  it('accepts a URL query, with repeated keys and keys without values', () => {
    expect(isSavedQueryDocument(savedQueryDocument({ startDate: '2026-12-07', selectedAgencies: ['TriMet', 'C-TRAN'], showBbox: null }, 'f-c20-trimet:83'))).toBe(true)
    expect(isSavedQueryDocument(savedQueryDocument({}, ''))).toBe(true)
  })

  it('rejects another type or version', () => {
    expect(isSavedQueryDocument({ type: 'admin_boundaries', version: 1, query: {} })).toBe(false)
    expect(isSavedQueryDocument({ type: 'calact_query', version: 2, query: {} })).toBe(false)
    expect(isSavedQueryDocument(undefined)).toBe(false)
  })

  it('rejects a query that isn\'t a URL query', () => {
    expect(isSavedQueryDocument({ type: 'calact_query', version: 1 })).toBe(false)
    expect(isSavedQueryDocument({ type: 'calact_query', version: 1, query: ['bbox'] })).toBe(false)
    expect(isSavedQueryDocument({ type: 'calact_query', version: 1, query: { stopBufferRadius: 400 } })).toBe(false)
    expect(isSavedQueryDocument({ type: 'calact_query', version: 1, query: { selectedAgencies: ['A', 2] } })).toBe(false)
    expect(isSavedQueryDocument({ type: 'calact_query', version: 1, query: { bbox: { sw: [0, 0] } } })).toBe(false)
  })
})

describe('savedQueryDocument', () => {
  it('saves the URL query without the session\'s fetch mode', () => {
    const doc = savedQueryDocument({ startDate: '2026-12-07', fetchMode: 'hybrid', geomSource: 'bbox' }, 'f-c20-trimet:83')
    expect(doc.query).toEqual({ startDate: '2026-12-07', geomSource: 'bbox', fvids: 'f-c20-trimet:83', fvidsOnly: 'true' })
  })

  it('freezes the versions the run used in place of the query\'s picks', () => {
    // The page's picks and exclusions say how the run chose its versions; the
    // saved query keeps only what it chose.
    const doc = savedQueryDocument({ fvids: 'f-c20-trimet:80,f-c20g-c~tran:0' }, 'f-c20-trimet:80,f-9rc-cobreeze~or~us:9')
    expect(doc.query).toEqual({ fvids: 'f-c20-trimet:80,f-9rc-cobreeze~or~us:9', fvidsOnly: 'true' })
    // A run that used no versions saves an empty set, still frozen
    expect(savedQueryDocument({ fvids: 'f-c20-trimet:0' }, '').query).toEqual({ fvidsOnly: 'true' })
  })
})
