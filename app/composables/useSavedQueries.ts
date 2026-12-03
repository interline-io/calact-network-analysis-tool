// The signed-in user's saved queries, kept in their Interline account through
// server/api/iwa/queries. The list is shared for the session, so a save from
// the Filters panel shows up in the pickers and on the profile page without
// each fetching it again.

import {
  sortSavedAssets,
  withFavorite,
  type SavedQuery,
  type SavedQueryCreate,
  type SavedQueryWithContent,
} from '~~/src/core'
import { iwaErrorMessage, useUserAssetAccess } from './useUserAssetAccess'

export function useSavedQueries () {
  const { access, accessError, loadAccess } = useUserAssetAccess()
  const queries = useState<SavedQuery[] | null>('cal-saved-queries', () => null)
  const loading = useState<boolean>('cal-saved-queries-loading', () => false)
  const error = useState<string>('cal-saved-queries-error', () => '')

  async function refresh () {
    loading.value = true
    error.value = ''
    try {
      const resp = await $fetch<{ queries: SavedQuery[] }>('/api/iwa/queries')
      queries.value = sortSavedAssets(resp.queries)
    } catch (e) {
      error.value = iwaErrorMessage(e)
    } finally {
      loading.value = false
    }
  }

  // Loads the list once per session, if the plan allows listing
  async function ensureLoaded () {
    const allowed = await loadAccess()
    if (allowed.list && queries.value === null && !loading.value) {
      await refresh()
    }
  }

  function replace (saved: SavedQuery) {
    const others = (queries.value || []).filter(q => q.id !== saved.id)
    queries.value = sortSavedAssets([...others, saved])
  }

  async function create (body: SavedQueryCreate): Promise<SavedQuery> {
    const saved = await $fetch<SavedQuery>('/api/iwa/queries', { method: 'POST', body })
    replace(saved)
    return saved
  }

  async function get (id: string): Promise<SavedQueryWithContent> {
    return await $fetch<SavedQueryWithContent>(`/api/iwa/queries/${encodeURIComponent(id)}`)
  }

  async function rename (q: SavedQuery, name: string): Promise<SavedQuery> {
    const saved = await $fetch<SavedQuery>(`/api/iwa/queries/${encodeURIComponent(q.id)}`, { method: 'PATCH', body: { name } })
    replace(saved)
    return saved
  }

  async function setFavorite (q: SavedQuery, favorite: boolean): Promise<SavedQuery> {
    const metadata = withFavorite(q.metadata, favorite)
    const saved = await $fetch<SavedQuery>(`/api/iwa/queries/${encodeURIComponent(q.id)}`, { method: 'PATCH', body: { metadata } })
    replace(saved)
    return saved
  }

  async function remove (q: SavedQuery) {
    await $fetch(`/api/iwa/queries/${encodeURIComponent(q.id)}`, { method: 'DELETE' })
    queries.value = (queries.value || []).filter(other => other.id !== q.id)
  }

  return { access, accessError, queries, loading, error, loadAccess, ensureLoaded, create, get, rename, setFavorite, remove }
}
