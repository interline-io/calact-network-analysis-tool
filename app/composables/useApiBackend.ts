import type { Ref } from 'vue'
import { useStorage } from '@vueuse/core'
import { useApiEndpoint } from '#imports'
import type { ApiBackend } from '~~/src/core'

// This browser's API backend, set from the debug menu. It applies app-wide: to
// stream runs in either fetch mode, and to the Apollo client.
//
// TODO: like the fetch mode, gate it on the debug menu or show it elsewhere.
// A browser left on the hybrid backend keeps using it after debug is off.
export const useApiBackend = (): Ref<ApiBackend> => {
  return useStorage<ApiBackend>('apiBackend', 'default')
}

// The API proxy's GraphQL URL for each backend. Call it from a setup context,
// since it reads runtime config.
export function useGraphqlUrls (): Record<ApiBackend, string> {
  return {
    default: useApiEndpoint('/query', 'default'),
    hybrid: useApiEndpoint('/query', 'hybrid'),
  }
}
