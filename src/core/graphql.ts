import { print } from 'graphql'
import { parseUsageLimit, UsageLimitError, type UsageLimit } from './usage-limit'

/**
 * GraphQL client implementations
 *
 */

// Whether per-request tracing is on (`TL_LOG=trace`). Server-side and CLI only —
// in the browser, use the network panel.
function traceEnabled (): boolean {
  return process.env.TL_LOG === 'trace'
}

interface Trace {
  operation: string
  query: string
  variables?: unknown
  elapsedMs: number
  // Attempts consumed, including the one being traced.
  attempts: number
  error?: unknown
}

// Label for a traced request. Skips past any leading fragment definitions —
// several documents colocate one, and a fragment has a name of its own that
// would otherwise be mistaken for the operation's.
function operationLabel (query: any): string {
  const op = (query?.definitions || []).find((d: any) => d?.kind === 'OperationDefinition')
  if (op?.name?.value) {
    return op.name.value
  }
  // No name: fall back to the root field names. Every document in the codebase
  // is named, so this is for one that isn't yet; a query passed as a raw string
  // has no AST to read at all and lands on 'query'.
  const fields: string[] = (op?.selectionSet?.selections || [])
    .map((s: any) => s?.name?.value)
    .filter(Boolean)
  return fields.length > 0 ? fields.join(',') : 'query'
}

// A summary line followed by the full request: the query as sent and every
// variable, unabridged. Nothing is elided — a variable list you can't read in
// full is a variable list you can't reproduce the request from.
function logTrace (t: Trace): void {
  const retried = t.attempts > 1 ? ` retries=${t.attempts - 1}` : ''
  const status = t.error ? ` failed: ${t.error}` : ''
  console.log(`[gql] ${t.operation} ${t.elapsedMs}ms${retried}${status}`)
  console.log(t.query.trim())
  // Compact, not pretty-printed: a 1000-element id array would otherwise take
  // 1000 lines and bury the query above it.
  console.log(`variables: ${JSON.stringify(t.variables ?? {})}`)
}

// A request that failed after every retry was spent. Retried attempts that
// eventually succeed are not reported.
export interface RequestFailure {
  operation: string
  variables?: unknown
  // Attempts consumed, including the one that failed last.
  attempts: number
  message: string
  // Set when the caller's usage limit refused the request
  usageLimit?: UsageLimit
}

/**
 * Interface for GraphQL client
 * Implementations should provide the actual GraphQL query execution
 */
export interface GraphQLClient {
  query<T = any>(query: any, variables?: any): Promise<{ data?: T }>
  // Assigned by the caller to collect failed requests for display. The failure
  // still throws to the caller; this only makes it reportable. The original
  // error is passed alongside so a caller that also sees the throw can tell
  // it has already been reported.
  onRequestError?: (failure: RequestFailure, error: unknown) => void
}

type fetcher = (url: string, options?: RequestInit) => Promise<Response>

/**
 * Real GraphQL client for testing with actual API calls
 */
export class BasicGraphQLClient implements GraphQLClient {
  private baseUrl: string
  private fetch: fetcher
  private maxRetries: number
  private retryDelay: number
  // Set once a usage limit refuses a request. A client lasts one run, and every
  // later request would be refused too.
  private usageLimitError?: UsageLimitError

  // See GraphQLClient.onRequestError.
  onRequestError?: (failure: RequestFailure, error: unknown) => void

  constructor (baseUrl: string, apiFetch: fetcher, options?: { maxRetries?: number, retryDelay?: number }) {
    this.baseUrl = baseUrl
    this.fetch = apiFetch || fetch
    this.maxRetries = options?.maxRetries ?? 3 // Default to 3 retries
    this.retryDelay = options?.retryDelay ?? 1000 // 1 second default delay
  }

  async query<T = any>(query: any, variables?: any): Promise<{ data?: T }> {
    if (this.usageLimitError) {
      throw this.usageLimitError
    }

    // Extract query string from DocumentNode or use as-is if string
    let queryString: string
    if (typeof query === 'string') {
      queryString = query
    } else {
      // Use graphql print function to convert DocumentNode to string
      queryString = print(query)
    }

    const requestBody = {
      query: queryString,
      variables,
    }

    const trace = traceEnabled()

    let lastError: Error | null = null
    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      // Per attempt, so a traced time is the request's own, not the sum of
      // earlier attempts and the retry sleeps between them.
      const startedAt = trace ? Date.now() : 0
      try {
        const response = await this.fetch(this.baseUrl, {
          method: 'POST',
          body: JSON.stringify(requestBody),
        })

        if (!response.ok) {
          const usageLimit = parseUsageLimit(response.status, await response.json().catch(() => undefined))
          if (usageLimit) {
            throw new UsageLimitError(usageLimit)
          }
          throw new Error(`HTTP ${response.status}: ${response.statusText}`)
        }

        const result = await response.json()

        if (result.errors) {
          throw new Error(`GraphQL errors: ${result.errors.map((e: any) => e.message).join(', ')}`)
        }
        if (trace) {
          logTrace({
            operation: operationLabel(query),
            query: queryString,
            variables,
            elapsedMs: Date.now() - startedAt,
            attempts: attempt + 1,
          })
        }
        return result
      } catch (error) {
        lastError = error as Error

        const refused = error instanceof UsageLimitError ? error : undefined
        if (refused && this.usageLimitError) {
          // Sent alongside the request that was refused first, and reported it
          throw this.usageLimitError
        }
        this.usageLimitError = refused

        // Don't retry on the last attempt, or a request that would be refused again
        if (attempt < this.maxRetries && !refused) {
          console.warn(`[gql] ${operationLabel(query)} failed (attempt ${attempt + 1} of ${this.maxRetries + 1}), retrying in ${this.retryDelay}ms:`, error)
          await this.delay(this.retryDelay)
        } else {
          if (trace) {
            logTrace({
              operation: operationLabel(query),
              query: queryString,
              variables,
              elapsedMs: Date.now() - startedAt,
              attempts: attempt + 1,
              error,
            })
          }
          console.error(`[gql] ${operationLabel(query)} failed after ${attempt + 1} attempts:`, error)
          this.onRequestError?.({
            operation: operationLabel(query),
            variables,
            attempts: attempt + 1,
            message: (error as Error)?.message || String(error),
            usageLimit: refused?.usageLimit,
          }, error)
          break
        }
      }
    }

    throw lastError
  }

  private delay (ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms))
  }
}

// Fetch function that adds API key and optional auth token headers
export const apiFetch = (apikey: string, token?: string) => (url: string, options: RequestInit = {}) => {
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    ...options.headers as Record<string, string>,
  }
  if (apikey) { headers.apikey = apikey }
  if (token) { headers.Authorization = `Bearer ${token}` }
  return fetch(url, { ...options, headers })
}
