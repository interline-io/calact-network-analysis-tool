// Renames a saved geography or changes its metadata (such as starring it).
// The geography itself can't change: save a new one instead.

import { readBody } from 'h3'
import type { SavedGeography, SavedGeographyUpdate } from '~~/src/core'
import { iwaFetch } from '~~/server/utils/iwa'
import { checkName, type IwaAsset } from '~~/server/utils/iwa-assets'
import { checkMetadata, findSavedGeographyAsset, toSavedGeography } from '~~/server/utils/saved-geographies'

export default defineEventHandler(async (event): Promise<SavedGeography> => {
  // Only this app's saved geographies can be changed here
  const { id } = await findSavedGeographyAsset(event)
  const body = await readBody<SavedGeographyUpdate>(event)
  const update: SavedGeographyUpdate = {}
  if (body?.name !== undefined) {
    update.name = checkName(body.name, 'geography')
  }
  if (body?.metadata !== undefined) {
    // IWA replaces metadata whole, so the caller sends the complete metadata
    update.metadata = checkMetadata(body.metadata)
  }
  const asset = await iwaFetch<IwaAsset>(event, `/assets/${id}`, { method: 'PATCH', body: update })
  return toSavedGeography(asset)
})
