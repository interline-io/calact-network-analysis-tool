// Saves a query to the signed-in user's Interline account

import { readBody } from 'h3'
import { SAVED_QUERY_KIND, type SavedQuery, type SavedQueryCreate } from '~~/src/core'
import { checkName, createAsset } from '~~/server/utils/iwa-assets'
import { checkQueryContent, checkQueryMetadata, toSavedQuery } from '~~/server/utils/saved-queries'

export default defineEventHandler(async (event): Promise<SavedQuery> => {
  const body = await readBody<Partial<SavedQueryCreate>>(event)
  const name = checkName(body?.name, 'query')
  const metadata = checkQueryMetadata(body?.metadata)
  const content = checkQueryContent(body?.content)

  const asset = await createAsset(event, SAVED_QUERY_KIND, { name, metadata, content, contentType: 'application/json' })
  return toSavedQuery(asset)
})
