// Deletes a saved query

import { setResponseStatus } from 'h3'
import { iwaFetch } from '~~/server/utils/iwa'
import { findSavedQueryAsset } from '~~/server/utils/saved-queries'

export default defineEventHandler(async (event) => {
  // Only this app's saved queries can be deleted here
  const { id } = await findSavedQueryAsset(event)
  await iwaFetch<null>(event, `/assets/${id}`, { method: 'DELETE' })
  setResponseStatus(event, 204)
  return null
})
