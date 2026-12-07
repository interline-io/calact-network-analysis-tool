// What the signed-in user keeps in their Interline account from this app
// (src/core/user-asset.ts): what their plan allows, and each kind's list, read
// and written through the kind's routes in server/api/iwa.

import {
  sortSavedAssets,
  USER_ASSET_ROLES,
  withFavorite,
  type SavedGeography,
  type SavedGeographyCreate,
  type SavedGeographyWithContent,
  type SavedQuery,
  type SavedQueryCreate,
  type SavedQueryWithContent,
  type UserAssetPermission,
  type UserAssetSummary,
} from '~~/src/core'
import type { IwaMe } from '~~/server/api/iwa/me.get'

export type UserAssetAccess = Record<UserAssetPermission, boolean>

const NO_ACCESS: UserAssetAccess = { list: false, save: false, update: false, delete: false, download: false }

// A failed request to the server's IWA routes, as a message: the server's
// statusMessage, which carries IWA's own explanation. Over HTTP/2 a response
// has no status text, so $fetch's own statusMessage is empty.
export function iwaErrorMessage (e: unknown): string {
  const err = e as { statusCode?: number, statusMessage?: string, data?: { statusMessage?: string, message?: string } }
  return err.data?.statusMessage || err.data?.message || err.statusMessage || String(e)
}

// The access check in flight, shared by callers that check at once, as the
// page's two scenarios do when it opens
let meRequest: Promise<IwaMe> | undefined

// What the user's plan allows with their assets. Every kind takes the same
// IWA roles.
export function useUserAssetAccess () {
  const access = useState<UserAssetAccess | null>('cal-user-asset-access', () => null)
  // Why access couldn't be checked, as opposed to the plan not allowing it
  const accessError = useState<string>('cal-user-asset-access-error', () => '')

  // What the user's plan allows, from their IWA roles. Without an Interline
  // account (or signed out, as in local development) it allows nothing.
  // Checked once per session, except that a check that failed is tried again.
  async function loadAccess (): Promise<UserAssetAccess> {
    if (access.value && !accessError.value) {
      return access.value
    }
    try {
      meRequest ??= $fetch<IwaMe>('/api/iwa/me').finally(() => {
        meRequest = undefined
      })
      const me = await meRequest
      const roles = new Set(Object.values(me.roles || {}).flat())
      const allowed = { ...NO_ACCESS }
      for (const [permission, role] of Object.entries(USER_ASSET_ROLES)) {
        allowed[permission as UserAssetPermission] = roles.has(role)
      }
      access.value = allowed
      accessError.value = ''
    } catch (e) {
      accessError.value = iwaErrorMessage(e)
      console.warn('[user-assets] No Interline account access:', accessError.value)
      access.value = { ...NO_ACCESS }
    }
    return access.value
  }

  return { access, accessError, loadAccess }
}

// A kind of asset, by its routes under server/api/iwa
export type UserAssetRoute = 'geographies' | 'queries'

// The user's assets of one kind. The list is shared for the session, so a save
// in one place shows up in the pickers and on the profile page without each
// fetching it again.
export function useUserAssets<
  T extends UserAssetSummary = UserAssetSummary,
  W extends T = T & { content: unknown },
  C extends object = { name: string, metadata: T['metadata'], content: unknown },
> (route: UserAssetRoute) {
  const { access, accessError, loadAccess } = useUserAssetAccess()
  const assets = useState<T[] | null>(`cal-saved-${route}`, () => null)
  const loading = useState<boolean>(`cal-saved-${route}-loading`, () => false)
  const error = useState<string>(`cal-saved-${route}-error`, () => '')
  const base = `/api/iwa/${route}`

  async function refresh () {
    loading.value = true
    error.value = ''
    try {
      const resp = await $fetch<{ assets: T[] }>(base)
      assets.value = sortSavedAssets(resp.assets)
    } catch (e) {
      error.value = iwaErrorMessage(e)
    } finally {
      loading.value = false
    }
  }

  // Loads the list once per session, if the plan allows listing
  async function ensureLoaded () {
    const allowed = await loadAccess()
    if (allowed.list && assets.value === null && !loading.value) {
      await refresh()
    }
  }

  function replace (saved: T) {
    const others = (assets.value || []).filter(a => a.id !== saved.id)
    assets.value = sortSavedAssets([...others, saved])
  }

  async function create (body: C): Promise<T> {
    const saved = await $fetch<T>(base, { method: 'POST', body })
    replace(saved)
    return saved
  }

  async function get (id: string): Promise<W> {
    return await $fetch<W>(`${base}/${encodeURIComponent(id)}`)
  }

  async function rename (a: T, name: string): Promise<T> {
    const saved = await $fetch<T>(`${base}/${encodeURIComponent(a.id)}`, { method: 'PATCH', body: { name } })
    replace(saved)
    return saved
  }

  async function setFavorite (a: T, favorite: boolean): Promise<T> {
    const metadata = withFavorite(a.metadata, favorite)
    const saved = await $fetch<T>(`${base}/${encodeURIComponent(a.id)}`, { method: 'PATCH', body: { metadata } })
    replace(saved)
    return saved
  }

  async function remove (a: T) {
    await $fetch(`${base}/${encodeURIComponent(a.id)}`, { method: 'DELETE' })
    assets.value = (assets.value || []).filter(other => other.id !== a.id)
  }

  return { access, accessError, assets, loading, error, loadAccess, ensureLoaded, create, get, rename, setFavorite, remove }
}

export function useSavedGeographies () {
  return useUserAssets<SavedGeography, SavedGeographyWithContent, SavedGeographyCreate>('geographies')
}

export function useSavedQueries () {
  return useUserAssets<SavedQuery, SavedQueryWithContent, SavedQueryCreate>('queries')
}
