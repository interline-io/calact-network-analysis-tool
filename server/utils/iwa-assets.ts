// Helpers for the routes in server/api/iwa that read and write this app's
// user assets of one kind (src/core/user-asset.ts): they keep each route to
// this app and its kind, and check what it sends.

import type { H3Event } from 'h3'
import { createError, getRouterParam } from 'h3'
import { iwaFetch } from '~~/server/utils/iwa'
import { USER_ASSET_APP, USER_ASSET_NAME_MAX, type UserAssetMetadata, type UserAssetSummary } from '~~/src/core'

// A user asset as IWA returns it
export interface IwaAsset {
  id: string
  app: string
  kind: string
  name: string
  byte_size: number
  metadata: Record<string, unknown>
  created_at: string
  updated_at: string
  content?: unknown
}

const ASSET_ID = /^[0-9a-f-]{36}$/i

// IWA's largest page. A user with more assets of a kind than this sees the
// newest ones.
const PAGE_SIZE = 500

// The user's assets of this app and a kind, without their content
export async function listAssets (event: H3Event, kind: string): Promise<IwaAsset[]> {
  const resp = await iwaFetch<{ assets: IwaAsset[] }>(event, '/assets', {
    query: {
      'app': USER_ASSET_APP,
      'kind': kind,
      'page[size]': PAGE_SIZE,
    },
  })
  return resp.assets
}

// Saves a JSON document as an asset of this app and a kind
export async function createAsset (event: H3Event, kind: string, asset: { name: string, metadata: object, content: unknown, contentType: string }): Promise<IwaAsset> {
  return await iwaFetch<IwaAsset>(event, '/assets', {
    method: 'POST',
    body: {
      app: USER_ASSET_APP,
      kind,
      storage: 'json',
      name: asset.name,
      metadata: asset.metadata,
      content: asset.content,
      content_type: asset.contentType,
    },
  })
}

// The route's asset, if it's one of this app's of the kind. The user's other
// assets, from other apps or of other kinds, are a 404, so a route can't read
// or change them.
export async function findAsset (event: H3Event, kind: string, notFound: string): Promise<IwaAsset> {
  const asset = await iwaFetch<IwaAsset>(event, `/assets/${assetIdParam(event, notFound)}`)
  if (asset.app !== USER_ASSET_APP || asset.kind !== kind) {
    throw createError({ statusCode: 404, statusMessage: notFound })
  }
  return asset
}

// The route's asset id, checked so it can't reach another IWA path
export function assetIdParam (event: H3Event, notFound: string): string {
  const id = getRouterParam(event, 'id') || ''
  if (!ASSET_ID.test(id)) {
    throw createError({ statusCode: 404, statusMessage: notFound })
  }
  return id
}

// An asset's name, trimmed; `what` names the kind for the error
export function checkName (name: unknown, what: string): string {
  const trimmed = typeof name === 'string' ? name.trim() : ''
  if (!trimmed || trimmed.length > USER_ASSET_NAME_MAX) {
    throw createError({ statusCode: 422, statusMessage: `Give the ${what} a name of up to ${USER_ASSET_NAME_MAX} characters.` })
  }
  return trimmed
}

// An asset as listed, without its app, kind or content
export function toAssetSummary<M extends UserAssetMetadata> (asset: IwaAsset): UserAssetSummary<M> {
  return {
    id: asset.id,
    name: asset.name,
    metadata: asset.metadata as unknown as M,
    byte_size: asset.byte_size,
    created_at: asset.created_at,
    updated_at: asset.updated_at,
  }
}
