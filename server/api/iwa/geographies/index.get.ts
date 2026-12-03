// The signed-in user's saved geographies, without their content

import { SAVED_GEOGRAPHY_KIND, type SavedGeography } from '~~/src/core'
import { listAssets } from '~~/server/utils/iwa-assets'
import { toSavedGeography } from '~~/server/utils/saved-geographies'

export default defineEventHandler(async (event): Promise<{ geographies: SavedGeography[] }> => {
  const assets = await listAssets(event, SAVED_GEOGRAPHY_KIND)
  return {
    geographies: assets.map(toSavedGeography),
  }
})
