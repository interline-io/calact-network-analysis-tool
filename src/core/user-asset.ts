// What a user keeps in their Interline account from this app: IWA user assets
// of this app, each of one kind. Saved geographies and saved queries are the
// kinds so far; the server routes in server/api/iwa read and write them.

// The IWA app this app's assets belong to
export const USER_ASSET_APP = 'calact_nat'
// The metadata tag that stars an asset
export const FAVORITE_TAG = 'favorite'

// IWA roles for each thing the app does with a user's assets
export const USER_ASSET_ROLES = {
  list: 'iwa_user_asset_list',
  save: 'iwa_user_asset_upload',
  update: 'iwa_user_asset_update',
  delete: 'iwa_user_asset_delete',
  // Reads an asset's content: loading a saved geography or query, or
  // downloading a saved geography
  download: 'iwa_user_asset_download_authed',
} as const

// Something the app does with a user's assets, granted by one IWA role
export type UserAssetPermission = keyof typeof USER_ASSET_ROLES

// What each permission lets the user do, as verbs, in the order to list them
export const USER_ASSET_ACTIONS: Record<UserAssetPermission, string[]> = {
  list: ['view'],
  save: ['save'],
  update: ['rename'],
  download: ['load', 'download'],
  delete: ['delete'],
}

// The longest name an asset can have, in UTF-16 code units, as the server
// and the name inputs count
export const USER_ASSET_NAME_MAX = 200

// The name trimmed and cut to the length limit, without splitting a
// character that takes two code units
export function fitAssetName (name: string): string {
  let cut = name.trim().slice(0, USER_ASSET_NAME_MAX)
  if (/[\uD800-\uDBFF]$/.test(cut)) {
    cut = cut.slice(0, -1)
  }
  return cut.trimEnd()
}

// The metadata every kind can carry: IWA's reserved tags
export interface UserAssetMetadata {
  tags?: string[]
}

// An asset as listed, without its content
export interface UserAssetSummary<M extends UserAssetMetadata = UserAssetMetadata> {
  id: string
  name: string
  metadata: M
  byte_size: number
  created_at: string
  updated_at: string
}

// What the save modal saves, except the name, which the user chooses
export interface SaveAssetRequest<M extends UserAssetMetadata, C> {
  defaultName: string
  // What's saved, a line each
  summary: string[]
  metadata: M
  content: C
  // What to do about content too large to save
  tooLargeAdvice?: string
}

// A document's size as IWA measures it: its JSON in UTF-8 bytes, not
// characters, so names in other scripts count fully
export function jsonByteLength (content: unknown): number {
  return new TextEncoder().encode(JSON.stringify(content)).length
}

// Whether the user has starred the asset
export function isFavorite (a: { metadata: UserAssetMetadata }): boolean {
  return a.metadata.tags?.includes(FAVORITE_TAG) ?? false
}

// The metadata with the favorite tag set or cleared
export function withFavorite<M extends UserAssetMetadata> (metadata: M, favorite: boolean): M {
  const tags = (metadata.tags || []).filter(t => t !== FAVORITE_TAG)
  if (favorite) {
    tags.push(FAVORITE_TAG)
  }
  return { ...metadata, tags }
}

// Favorites first, then by name
export function sortSavedAssets<T extends { name: string, metadata: UserAssetMetadata }> (list: T[]): T[] {
  return [...list].sort((a, b) => {
    const fa = isFavorite(a)
    const fb = isFavorite(b)
    if (fa !== fb) {
      return fa ? -1 : 1
    }
    return a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true })
  })
}

// The bbox metadata (IWA's reserved bbox: [west, south, east, north], as
// GeoJSON's) for an extent
export function bboxMetadata (b: { sw: { lon: number, lat: number }, ne: { lon: number, lat: number } } | undefined): [number, number, number, number] | undefined {
  return b ? [b.sw.lon, b.sw.lat, b.ne.lon, b.ne.lat] : undefined
}
