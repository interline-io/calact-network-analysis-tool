// Saved geographies are user assets of this kind (src/core/saved-geography.ts).
// These helpers keep the routes in server/api/iwa/geographies to that kind,
// and check what they send.

import type { H3Event } from 'h3'
import { createError } from 'h3'
import { findAsset, toAssetSummary, type IwaAsset } from '~~/server/utils/iwa-assets'
import {
  isAdminBoundaryDocument,
  isUploadDocument,
  SAVED_GEOGRAPHY_KIND,
  USER_ASSET_MAX_BYTES,
  type SavedGeography,
  type SavedGeographyContent,
  type SavedGeographyMetadata,
  type SavedGeographyWithContent,
  jsonByteLength,
} from '~~/src/core'

const SOURCES = ['upload', 'admin_boundary']

// The route's saved geography. The user's other assets are a 404, so these
// routes can't read or change them.
export function findSavedGeographyAsset (event: H3Event): Promise<IwaAsset> {
  return findAsset(event, SAVED_GEOGRAPHY_KIND, 'No such saved geography')
}

export function toSavedGeography (asset: IwaAsset): SavedGeography {
  return toAssetSummary<SavedGeographyMetadata>(asset)
}

export function toSavedGeographyWithContent (asset: IwaAsset): SavedGeographyWithContent {
  return { ...toSavedGeography(asset), content: asset.content as SavedGeographyContent }
}

export function checkMetadata (metadata: unknown): SavedGeographyMetadata {
  const m = metadata as SavedGeographyMetadata | undefined
  if (!m || typeof m !== 'object' || !SOURCES.includes(m.source)) {
    throw createError({ statusCode: 422, statusMessage: 'Saved geography metadata needs a source of upload or admin_boundary.' })
  }
  return m
}

// The content for a source, and the content type IWA keeps it as
export function checkContent (source: SavedGeographyMetadata['source'], content: unknown): { content: SavedGeographyContent, contentType: string } {
  let checked: { content: SavedGeographyContent, contentType: string } | undefined
  if (source === 'upload' && isUploadDocument(content) && content.features.length > 0) {
    checked = { content, contentType: 'application/geo+json' }
  } else if (source === 'admin_boundary' && isAdminBoundaryDocument(content) && content.geographies.length > 0) {
    checked = { content, contentType: 'application/json' }
  }
  if (!checked) {
    throw createError({ statusCode: 422, statusMessage: `This isn't a geography of the ${source} kind.` })
  }
  if (jsonByteLength(checked.content) > USER_ASSET_MAX_BYTES) {
    throw createError({ statusCode: 413, statusMessage: 'This geography is too large to save. Turn on rounding and simplifying under Simplification options, or choose fewer features.' })
  }
  return checked
}
