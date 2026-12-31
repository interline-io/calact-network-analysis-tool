// Sends the backend's apikey with every request the proxy forwards: beside a
// logged-in user's token, as the server API's GraphQL client does, or alone
// where login isn't required. tlv2-auth forwards only the caller's own
// credential.
export default defineNitroPlugin((nitroApp) => {
  nitroApp.hooks.hook('tlv2proxy:request', (request) => {
    const backends: Record<string, { apikey?: string } | undefined> = useRuntimeConfig(request.event).tlv2proxy.backends
    request.apikey = backends[request.backend]?.apikey || undefined
  })
})
