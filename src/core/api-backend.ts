// The Transitland API servers the app can send its GraphQL requests to, named
// as the API proxy's backends in runtime config.
export const apiBackends = ['default', 'hybrid'] as const

export type ApiBackend = typeof apiBackends[number]

// The request header that names the backend for a BFF endpoint's run.
export const API_BACKEND_HEADER = 'x-api-backend'

// Whether a name is one of the app's API backends.
export function isApiBackend (name: string): name is ApiBackend {
  return (apiBackends as readonly string[]).includes(name)
}
