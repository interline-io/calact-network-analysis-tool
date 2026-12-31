// Saved queries are user assets of this kind (src/core/saved-query.ts). These
// helpers keep the routes in server/api/iwa/queries to that kind, and check
// what they send.

import type { H3Event } from 'h3'
import { createError } from 'h3'
import { findAsset, toAssetSummary, type IwaAsset } from '~~/server/utils/iwa-assets'
import {
  isSavedQueryDocument,
  jsonByteLength,
  SAVED_QUERY_KIND,
  USER_ASSET_MAX_BYTES,
  type SavedQuery,
  type SavedQueryDocument,
  type SavedQueryMetadata,
  type SavedQueryWithContent,
} from '~~/src/core'

// The route's saved query. The user's other assets are a 404, so these routes
// can't read or change them.
export function findSavedQueryAsset (event: H3Event): Promise<IwaAsset> {
  return findAsset(event, SAVED_QUERY_KIND, 'No such saved query')
}

// A saved query as listed, from IWA's asset
export function toSavedQuery (asset: IwaAsset): SavedQuery {
  return toAssetSummary<SavedQueryMetadata>(asset)
}

// A saved query with its content, from IWA's asset
export function toSavedQueryWithContent (asset: IwaAsset): SavedQueryWithContent {
  return { ...toSavedQuery(asset), content: asset.content as SavedQueryDocument }
}

// The request's metadata, if it's an object; a 422 otherwise
export function checkQueryMetadata (metadata: unknown): SavedQueryMetadata {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
    throw createError({ statusCode: 422, statusMessage: 'Saved query metadata must be an object.' })
  }
  return metadata as SavedQueryMetadata
}

// The request's content, if it's a saved query small enough to keep; a 422
// or 413 otherwise
export function checkQueryContent (content: unknown): SavedQueryDocument {
  if (!isSavedQueryDocument(content)) {
    throw createError({ statusCode: 422, statusMessage: 'This isn\'t a saved query.' })
  }
  if (jsonByteLength(content) > USER_ASSET_MAX_BYTES) {
    throw createError({ statusCode: 413, statusMessage: 'This query is too large to save.' })
  }
  return content
}
