// Saved queries: a Transit Network Explorer page's URL query, kept in the
// user's Interline account as user assets (./user-asset.ts) of this kind, to
// open again or to compare with another query. The server routes in
// server/api/iwa/queries read and write them.

import { fmtDateRange } from './datetime'
import type { UserAssetMetadata, UserAssetSummary } from './user-asset'

export const SAVED_QUERY_KIND = 'query'
export const SAVED_QUERY_DOCUMENT_TYPE = 'calact_query'
export const SAVED_QUERY_DOCUMENT_VERSION = 1

// A URL query, shaped as vue-router's LocationQuery: a key repeated in the URL
// has several values, and a key without a value is null
export type SavedQueryParams = Record<string, string | null | (string | null)[]>

// What a saved query is listed with, as the list leaves content out
export interface SavedQueryMetadata extends UserAssetMetadata {
  // yyyy-MM-dd
  start_date?: string
  end_date?: string
  // The query area, as the Filters summary names it
  area_label?: string
}

// A saved query as listed, without its content
export type SavedQuery = UserAssetSummary<SavedQueryMetadata>

// The whole URL query, as a link to the page carries it
export interface SavedQueryDocument {
  type: typeof SAVED_QUERY_DOCUMENT_TYPE
  version: typeof SAVED_QUERY_DOCUMENT_VERSION
  query: SavedQueryParams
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

export function savedQueryDocument (query: SavedQueryParams): SavedQueryDocument {
  return { type: SAVED_QUERY_DOCUMENT_TYPE, version: SAVED_QUERY_DOCUMENT_VERSION, query }
}

function isQueryValue (v: unknown): boolean {
  return v === null || typeof v === 'string'
}

export function isSavedQueryDocument (content: unknown): content is SavedQueryDocument {
  const c = content as SavedQueryDocument | undefined
  if (c?.type !== SAVED_QUERY_DOCUMENT_TYPE || c.version !== SAVED_QUERY_DOCUMENT_VERSION) {
    return false
  }
  const q = c.query as unknown
  return typeof q === 'object' && q !== null && !Array.isArray(q)
    && Object.values(q).every(v => isQueryValue(v) || (Array.isArray(v) && v.every(isQueryValue)))
}

// What a saved query covers, in one line: its area and dates
export function describeSavedQuery (q: Pick<SavedQuery, 'metadata'>): string {
  return [q.metadata.area_label, fmtDateRange(q.metadata.start_date, q.metadata.end_date)].filter(Boolean).join(' · ')
}
