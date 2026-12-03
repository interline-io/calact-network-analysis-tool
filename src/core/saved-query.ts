// Saved queries: a query's parameters, kept in the user's Interline account
// as user assets (./user-asset.ts) of this kind, to open again or to compare
// with another query (#478). The server routes in server/api/iwa/queries read
// and write them.

import { fmtDateRange } from './datetime'
import type { SaveGeographyRequest } from './saved-geography'
import type { UserAssetMetadata, UserAssetSummary } from './user-asset'

export const SAVED_QUERY_KIND = 'query'
export const SAVED_QUERY_DOCUMENT_TYPE = 'calact_query'
export const SAVED_QUERY_DOCUMENT_VERSION = 1

// What a saved query is listed with, as the list leaves content out
export interface SavedQueryMetadata extends UserAssetMetadata {
  // yyyy-MM-dd
  start_date?: string
  end_date?: string
  // The query's geomSource
  geom_source?: string
  // The query area, as the Filters summary names it
  area_label?: string
  // [west, south, east, north], as GeoJSON's bbox
  bbox?: [number, number, number, number]
}

// A saved query as listed, without its content
export type SavedQuery = UserAssetSummary<SavedQueryMetadata>

// The query's scenario parameters, as the URL holds them
// (app/composables/scenarioParams.ts)
export interface SavedQueryDocument {
  type: typeof SAVED_QUERY_DOCUMENT_TYPE
  version: typeof SAVED_QUERY_DOCUMENT_VERSION
  query: Record<string, string>
}

export interface SavedQueryWithContent extends SavedQuery {
  content: SavedQueryDocument
}

export interface SavedQueryCreate {
  name: string
  metadata: SavedQueryMetadata
  content: SavedQueryDocument
}

export interface SavedQueryUpdate {
  name?: string
  metadata?: SavedQueryMetadata
}

// What the save modal saves, with the name it suggests and a description
export interface SaveQueryRequest {
  defaultName: string
  // The query's dates, area and filters, a line each
  summary: string[]
  query: Record<string, string>
  metadata: SavedQueryMetadata
  // The uploaded file the query's area comes from, when it isn't saved yet:
  // saved first, as a saved boundary the query then names
  boundary?: SaveGeographyRequest
}

export function savedQueryDocument (query: Record<string, string>): SavedQueryDocument {
  return { type: SAVED_QUERY_DOCUMENT_TYPE, version: SAVED_QUERY_DOCUMENT_VERSION, query }
}

export function isSavedQueryDocument (content: unknown): content is SavedQueryDocument {
  const c = content as SavedQueryDocument | undefined
  if (c?.type !== SAVED_QUERY_DOCUMENT_TYPE || c.version !== SAVED_QUERY_DOCUMENT_VERSION) {
    return false
  }
  const q = c.query as unknown
  return typeof q === 'object' && q !== null && !Array.isArray(q)
    && Object.values(q).every(v => typeof v === 'string')
}

// The metadata a saved query is listed with, from the query it saves
export function savedQueryMetadata (query: Record<string, string>, areaLabel: string, bbox?: [number, number, number, number]): SavedQueryMetadata {
  return {
    start_date: query.startDate,
    end_date: query.endDate,
    geom_source: query.geomSource,
    area_label: areaLabel,
    ...(bbox ? { bbox } : {}),
  }
}

// A query's dates, as "2026-12-07 to 2026-12-13"
export function savedQueryDates (metadata: SavedQueryMetadata): string {
  return fmtDateRange(metadata.start_date, metadata.end_date)
}

// What a saved query covers, in one line: its area and dates
export function describeSavedQuery (q: Pick<SavedQuery, 'metadata'>): string {
  return [q.metadata.area_label, savedQueryDates(q.metadata)].filter(Boolean).join(' · ')
}
