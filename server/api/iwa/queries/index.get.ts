// The signed-in user's saved queries, without their content

import { SAVED_QUERY_KIND, type SavedQuery } from '~~/src/core'
import { listAssets } from '~~/server/utils/iwa-assets'
import { toSavedQuery } from '~~/server/utils/saved-queries'

export default defineEventHandler(async (event): Promise<{ queries: SavedQuery[] }> => {
  const assets = await listAssets(event, SAVED_QUERY_KIND)
  return {
    queries: assets.map(toSavedQuery),
  }
})
