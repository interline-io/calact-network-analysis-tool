// Saved queries: a Transit Network Explorer page's URL query, kept in the
// user's Interline account as user assets (./user-asset.ts) of this kind, to
// open again or to compare with another query. The server routes in
// server/api/iwa/queries read and write them.

import { fmtDateRange } from './datetime'
import type { UserAssetMetadata, UserAssetSummary } from './user-asset'

// The IWA asset kind of a saved query
export const SAVED_QUERY_KIND = 'query'
// The type and version that mark a saved query's content
export const SAVED_QUERY_DOCUMENT_TYPE = 'calact_query'
export const SAVED_QUERY_DOCUMENT_VERSION = 1

// URL keys a saved query leaves out. The debug menu's fetch mode belongs to
// the session that set it, not to the query.
const SESSION_KEYS = ['fetchMode']

// A URL query, shaped as vue-router's LocationQuery: a key repeated in the URL
// has several values, and a key without a value is null
export type SavedQueryParams = Record<string, string | null | (string | null)[]>

// A saved query's metadata, which the list shows without the content
export interface SavedQueryMetadata extends UserAssetMetadata {
  // yyyy-MM-dd
  start_date?: string
  end_date?: string
  // The query area's name, in a few words
  area_label?: string
}

// A saved query as listed, without its content
export type SavedQuery = UserAssetSummary<SavedQueryMetadata>

// A saved query's content: the page's URL query, as in a link to the page,
// without the session's own keys
export interface SavedQueryDocument {
  type: typeof SAVED_QUERY_DOCUMENT_TYPE
  version: typeof SAVED_QUERY_DOCUMENT_VERSION
  query: SavedQueryParams
}

// A saved query with its content
export interface SavedQueryWithContent extends SavedQuery {
  content: SavedQueryDocument
}

// What creating a saved query sends
export interface SavedQueryCreate {
  name: string
  metadata: SavedQueryMetadata
  content: SavedQueryDocument
}

// What renaming or starring a saved query sends
export interface SavedQueryUpdate {
  name?: string
  metadata?: SavedQueryMetadata
}

// The content that saves a URL query, frozen to the feed versions its run
// used: `fvids` lists them, in place of the query's own picks, and `fvidsOnly`
// marks the list as the whole set
export function savedQueryDocument (query: SavedQueryParams, runFvids: string): SavedQueryDocument {
  const saved = Object.fromEntries(Object.entries(query).filter(([key]) => !SESSION_KEYS.includes(key) && key !== 'fvids'))
  const frozen: SavedQueryParams = runFvids ? { fvids: runFvids, fvidsOnly: 'true' } : { fvidsOnly: 'true' }
  return { type: SAVED_QUERY_DOCUMENT_TYPE, version: SAVED_QUERY_DOCUMENT_VERSION, query: { ...saved, ...frozen } }
}

function isQueryValue (v: unknown): boolean {
  return v === null || typeof v === 'string'
}

// Whether content is a saved query this version of the app can read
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
