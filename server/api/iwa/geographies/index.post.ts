// Saves a geography to the signed-in user's Interline account

import { readBody } from 'h3'
import { SAVED_GEOGRAPHY_KIND, type SavedGeography, type SavedGeographyCreate } from '~~/src/core'
import { checkName, createAsset } from '~~/server/utils/iwa-assets'
import { checkContent, checkMetadata, toSavedGeography } from '~~/server/utils/saved-geographies'

export default defineEventHandler(async (event): Promise<SavedGeography> => {
  const body = await readBody<Partial<SavedGeographyCreate>>(event)
  const name = checkName(body?.name, 'geography')
  const metadata = checkMetadata(body?.metadata)
  const { content, contentType } = checkContent(metadata.source, body?.content)

  const asset = await createAsset(event, SAVED_GEOGRAPHY_KIND, { name, metadata, content, contentType })
  return toSavedGeography(asset)
})
