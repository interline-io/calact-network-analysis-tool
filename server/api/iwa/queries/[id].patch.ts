// Renames a saved query or changes its metadata (such as starring it). The
// query itself can't change: save a new one instead.

import { readBody } from 'h3'
import type { SavedQuery, SavedQueryUpdate } from '~~/src/core'
import { iwaFetch } from '~~/server/utils/iwa'
import { checkName, type IwaAsset } from '~~/server/utils/iwa-assets'
import { checkQueryMetadata, findSavedQueryAsset, toSavedQuery } from '~~/server/utils/saved-queries'

export default defineEventHandler(async (event): Promise<SavedQuery> => {
  // Only this app's saved queries can be changed here
  const { id } = await findSavedQueryAsset(event)
  const body = await readBody<SavedQueryUpdate>(event)
  const update: SavedQueryUpdate = {}
  if (body?.name !== undefined) {
    update.name = checkName(body.name, 'query')
  }
  if (body?.metadata !== undefined) {
    // IWA replaces metadata whole, so the caller sends the complete metadata
    update.metadata = checkQueryMetadata(body.metadata)
  }
  const asset = await iwaFetch<IwaAsset>(event, `/assets/${id}`, { method: 'PATCH', body: update })
  return toSavedQuery(asset)
})
