import { afterEach, describe, it, expect, vi } from 'vitest'

// tlv2-auth forwards only the caller's credential, so without this hook the
// proxy's requests go out with no apikey, and nothing says so.
describe('proxy-apikey plugin', () => {
  afterEach(() => { vi.unstubAllGlobals() })

  it('sends each backend its own apikey, whatever the caller\'s credential', async () => {
    let onRequest!: (request: Record<string, unknown>) => void
    vi.stubGlobal('defineNitroPlugin', (plugin: unknown) => plugin)
    vi.stubGlobal('useRuntimeConfig', () => ({ tlv2proxy: { backends: { default: { apikey: 'key-a' }, hybrid: { apikey: '' } } } }))
    const { default: plugin } = await import('../../server/plugins/proxy-apikey')
    const hook = vi.fn((_name: string, fn: typeof onRequest) => { onRequest = fn })
    ;(plugin as unknown as (app: unknown) => void)({ hooks: { hook } })
    expect(hook).toHaveBeenCalledWith('tlv2proxy:request', expect.any(Function))

    const apikeyFor = (backend: string, credential: string) => {
      const request: Record<string, unknown> = { backend, credential }
      onRequest(request)
      return request.apikey
    }
    expect(apikeyFor('default', 'token')).toBe('key-a')
    expect(apikeyFor('default', 'none')).toBe('key-a')
    expect(apikeyFor('hybrid', 'token')).toBeUndefined()
  })
})
