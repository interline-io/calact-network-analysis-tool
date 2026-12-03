// The signed-in user's saved geographies (#477), kept in their Interline
// account through server/api/iwa/geographies. The list is shared for the
// session, so a save on the Query tab shows up in the picker and on the profile
// page without each fetching it again.

import {
  sortSavedAssets,
  withFavorite,
  type SavedGeography,
  type SavedGeographyCreate,
  type SavedGeographyWithContent,
} from '~~/src/core'
import { iwaErrorMessage, useUserAssetAccess } from './useUserAssetAccess'

export function useSavedGeographies () {
  // Shared with saved queries, which the same roles allow
  const { access, accessError, loadAccess } = useUserAssetAccess()
  const geographies = useState<SavedGeography[] | null>('cal-saved-geographies', () => null)
  const loading = useState<boolean>('cal-saved-geographies-loading', () => false)
  const error = useState<string>('cal-saved-geographies-error', () => '')

  async function refresh () {
    loading.value = true
    error.value = ''
    try {
      const resp = await $fetch<{ geographies: SavedGeography[] }>('/api/iwa/geographies')
      geographies.value = sortSavedAssets(resp.geographies)
    } catch (e) {
      error.value = iwaErrorMessage(e)
    } finally {
      loading.value = false
    }
  }

  // Loads the list once per session, if the plan allows listing
  async function ensureLoaded () {
    const allowed = await loadAccess()
    if (allowed.list && geographies.value === null && !loading.value) {
      await refresh()
    }
  }

  function replace (saved: SavedGeography) {
    const others = (geographies.value || []).filter(g => g.id !== saved.id)
    geographies.value = sortSavedAssets([...others, saved])
  }

  async function create (body: SavedGeographyCreate): Promise<SavedGeography> {
    const saved = await $fetch<SavedGeography>('/api/iwa/geographies', { method: 'POST', body })
    replace(saved)
    return saved
  }

  async function get (id: string): Promise<SavedGeographyWithContent> {
    return await $fetch<SavedGeographyWithContent>(`/api/iwa/geographies/${encodeURIComponent(id)}`)
  }

  async function rename (g: SavedGeography, name: string): Promise<SavedGeography> {
    const saved = await $fetch<SavedGeography>(`/api/iwa/geographies/${encodeURIComponent(g.id)}`, { method: 'PATCH', body: { name } })
    replace(saved)
    return saved
  }

  async function setFavorite (g: SavedGeography, favorite: boolean): Promise<SavedGeography> {
    const metadata = withFavorite(g.metadata, favorite)
    const saved = await $fetch<SavedGeography>(`/api/iwa/geographies/${encodeURIComponent(g.id)}`, { method: 'PATCH', body: { metadata } })
    replace(saved)
    return saved
  }

  async function remove (g: SavedGeography) {
    await $fetch(`/api/iwa/geographies/${encodeURIComponent(g.id)}`, { method: 'DELETE' })
    geographies.value = (geographies.value || []).filter(other => other.id !== g.id)
  }

  return { access, accessError, geographies, loading, error, loadAccess, ensureLoaded, create, get, rename, setFavorite, remove }
}
