// One saved query, with its content

import { createError } from 'h3'
import { isSavedQueryDocument, type SavedQueryWithContent } from '~~/src/core'
import { findSavedQueryAsset, toSavedQueryWithContent } from '~~/server/utils/saved-queries'

export default defineEventHandler(async (event): Promise<SavedQueryWithContent> => {
  const asset = await findSavedQueryAsset(event)
  if (asset.content === undefined) {
    throw createError({ statusCode: 403, statusMessage: 'This account\'s plan doesn\'t allow opening saved queries.' })
  }
  if (!isSavedQueryDocument(asset.content)) {
    throw createError({ statusCode: 422, statusMessage: 'This saved query is in a form this app can\'t open.' })
  }
  return toSavedQueryWithContent(asset)
})
