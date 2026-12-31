import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { BasicGraphQLClient, type RequestFailure } from './graphql'
import { simulateUsageLimit, UsageLimitError } from './usage-limit'

const limitBody = { error: 'Monthly usage limit reached.', meter: 'tlserver-graphql-query', limit: 25000, time_period: 'monthly' }

function respond (status: number, body: unknown): Response {
  return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })
}

describe('BasicGraphQLClient at a usage limit', () => {
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })
  afterEach(() => { vi.restoreAllMocks() })

  function clientWith (fetcher: () => Promise<Response>) {
    const fetch = vi.fn(fetcher)
    const client = new BasicGraphQLClient('http://api/query', fetch, { retryDelay: 0 })
    const failures: RequestFailure[] = []
    client.onRequestError = (failure) => { failures.push(failure) }
    return { client, fetch, failures }
  }

  it('does not retry, and reports the limit', async () => {
    const { client, fetch, failures } = clientWith(async () => respond(429, limitBody))

    await expect(client.query('{ me { id } }')).rejects.toBeInstanceOf(UsageLimitError)
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(failures).toEqual([expect.objectContaining({ attempts: 1, usageLimit: { limit: 25000, timePeriod: 'monthly' } })])
  })

  it('sends nothing more after a refusal, and reports it once', async () => {
    const { client, fetch, failures } = clientWith(async () => respond(429, limitBody))

    // Two already in flight, then one started after they were refused
    const results = await Promise.allSettled([client.query('{ a }'), client.query('{ b }')])
    await expect(client.query('{ c }')).rejects.toBeInstanceOf(UsageLimitError)

    expect(results.map(r => r.status)).toEqual(['rejected', 'rejected'])
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(failures).toHaveLength(1)
  })

  it('reaches a simulated limit after its first few requests', async () => {
    const fetch = vi.fn(async (_url: string) => respond(200, { data: {} }))
    const client = new BasicGraphQLClient('http://api/query', simulateUsageLimit(fetch, 2), { retryDelay: 0 })

    await client.query('{ a }')
    await client.query('{ b }')
    await expect(client.query('{ c }')).rejects.toMatchObject({ usageLimit: { limit: 25000, timePeriod: 'monthly' } })
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('still retries a 429 that is not a usage limit', async () => {
    const answers = [respond(429, 'Too Many Requests'), respond(200, { data: { ok: true } })]
    const { client, fetch, failures } = clientWith(async () => answers.shift()!)

    expect(await client.query('{ ok }')).toEqual({ data: { ok: true } })
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(failures).toEqual([])
  })
})
