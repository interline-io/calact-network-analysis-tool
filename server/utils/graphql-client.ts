// Per-request GraphQL client for streaming endpoints: the caller's Auth0
// access token when a session is present, the server API key otherwise.

import type { H3Event } from 'h3'
import { createError, getHeader } from 'h3'
import { BasicGraphQLClient, apiFetch, isApiBackend, API_BACKEND_HEADER, type ApiBackend } from '~~/src/core'
import { resolveAccessToken } from './auth'

export async function buildServerGraphQLClient (event: H3Event): Promise<BasicGraphQLClient> {
  const token = await resolveAccessToken(event)
  const name = requestBackend(event)
  const backend = useRuntimeConfig(event).tlv2proxy.backends[name]
  if (!backend.base) {
    throw createError({ statusCode: 500, statusMessage: `API backend ${name} has no base URL` })
  }
  return new BasicGraphQLClient(
    backend.base + '/query',
    apiFetch(backend.apikey, token),
  )
}

// The backend the request names in its header, or the default.
function requestBackend (event: H3Event): ApiBackend {
  const name = getHeader(event, API_BACKEND_HEADER) ?? 'default'
  if (!isApiBackend(name)) {
    throw createError({ statusCode: 400, statusMessage: `Unknown API backend: ${name}` })
  }
  return name
}
