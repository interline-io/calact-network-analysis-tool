// Opens the NDJSON stream of an endpoint's run. In 'bff' mode the browser
// reads the BFF endpoint's response; in 'direct' mode a worker runs the
// endpoint's entry in src/stream-runs.ts off the main thread and sends its
// GraphQL requests through the API proxy. 'hybrid' mode is direct mode against
// the proxy's hybrid backend.

import { toValue, type MaybeRefOrGetter } from 'vue'
import { useApiEndpoint } from '#imports'
import { withCalendarDates, workerStream } from '~~/src/core'
import type { StreamEndpoint } from '~~/src/stream-runs'
import type { StreamRunRequest } from '../workers/stream-run.worker'
import { fetchModeBackend, type FetchMode } from './scenarioInputs'

// Opens one run's stream. Aborting `signal` cancels the run.
export type OpenStream = (endpoint: StreamEndpoint, body: unknown, signal?: AbortSignal) => Promise<ReadableStream<Uint8Array>>

// Returns an OpenStream that uses the fetch mode current at each call.
export function useOpenStream (fetchMode: MaybeRefOrGetter<FetchMode>): OpenStream {
  // Each backend's GraphQL URL, resolved now: useApiEndpoint reads runtime
  // config, which needs the setup context.
  const graphqlUrls = {
    default: useApiEndpoint('/query', 'default'),
    hybrid: useApiEndpoint('/query', 'hybrid'),
  }

  return async (endpoint, body, signal) => {
    // The body in the form the BFF reads, so every mode runs on the same input.
    const json = JSON.stringify(withCalendarDates(body))

    const mode = toValue(fetchMode)
    if (mode === 'direct' || mode === 'hybrid') {
      // One worker per run; Vite bundles the worker from this exact form.
      const worker = new Worker(new URL('../workers/stream-run.worker.ts', import.meta.url), { type: 'module' })
      const request: StreamRunRequest = { endpoint, body: json, graphqlUrl: graphqlUrls[fetchModeBackend(mode)] }
      return workerStream(worker, request, signal)
    }

    const url = `/api/${endpoint}`
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: json,
      signal,
    })
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} from ${url}`)
    }
    if (!response.body) {
      throw new Error(`No response body from ${url}`)
    }
    return response.body
  }
}
