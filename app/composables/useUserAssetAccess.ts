// What the signed-in user's plan lets them do with what they keep in their
// Interline account (src/core/user-asset.ts): saved geographies and saved
// queries share the same IWA roles, checked once per session.

import { USER_ASSET_ROLES, type UserAssetPermission } from '~~/src/core'
import type { IwaMe } from '~~/server/api/iwa/me.get'

export type UserAssetAccess = Record<UserAssetPermission, boolean>

const NO_ACCESS: UserAssetAccess = { list: false, save: false, update: false, delete: false, download: false }

// A failed request to the server's IWA routes, as a message: the server's
// statusMessage, which carries IWA's own explanation. Over HTTP/2 a response has no status text, so $fetch's own
// statusMessage is empty.
export function iwaErrorMessage (e: unknown): string {
  const err = e as { statusCode?: number, statusMessage?: string, data?: { statusMessage?: string, message?: string } }
  return err.data?.statusMessage || err.data?.message || err.statusMessage || String(e)
}

// The access check in flight, shared by callers that check at once, as the
// page's two scenarios do when it opens
let meRequest: Promise<IwaMe> | undefined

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
