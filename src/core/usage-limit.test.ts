import { describe, it, expect } from 'vitest'
import { apolloUsageLimit, parseUsageLimit, usageLimitText, usageLimitTitle } from './usage-limit'

// The body the Transitland API sends
const body = {
  error: 'Monthly usage limit reached.',
  meter: 'tlserver-graphql-query',
  limit: 25000,
  current_usage: 25000,
  time_period: 'monthly',
  links: { plans: 'https://www.transit.land/plans-pricing', account: 'https://app.interline.io/users/me' },
}

describe('parseUsageLimit', () => {
  it('reads the limit and its period', () => {
    expect(parseUsageLimit(429, body)).toEqual({ limit: 25000, timePeriod: 'monthly' })
  })

  it('reads a limit reported without its numbers', () => {
    expect(parseUsageLimit(429, { error: 'Usage limit reached.', meter: 'tlserver-graphql-query' })).toEqual({})
  })

  it('is not a usage limit when the 429 names no meter, or for any other status', () => {
    expect(parseUsageLimit(429, { message: 'API rate limit exceeded' })).toBeUndefined()
    expect(parseUsageLimit(429, 'Too Many Requests')).toBeUndefined()
    expect(parseUsageLimit(429, undefined)).toBeUndefined()
    expect(parseUsageLimit(500, body)).toBeUndefined()
  })
})

describe('apolloUsageLimit', () => {
  it('reads the limit from a network error, or an error holding one', () => {
    const networkError = Object.assign(new Error('status code 429'), { statusCode: 429, result: body })
    expect(apolloUsageLimit(networkError)).toEqual({ limit: 25000, timePeriod: 'monthly' })
    expect(apolloUsageLimit(Object.assign(new Error('failed'), { networkError }))).toEqual({ limit: 25000, timePeriod: 'monthly' })
  })

  it('is undefined for any other failure', () => {
    expect(apolloUsageLimit(new Error('timed out'))).toBeUndefined()
    expect(apolloUsageLimit(Object.assign(new Error('failed'), { networkError: null }))).toBeUndefined()
    expect(apolloUsageLimit(undefined)).toBeUndefined()
  })
})

describe('usage limit message', () => {
  it('gives the monthly limit and when it resets', () => {
    expect(usageLimitTitle({ limit: 25000, timePeriod: 'monthly' })).toBe('Monthly usage limit reached')
    expect(usageLimitText({ limit: 25000, timePeriod: 'monthly' })).toContain('25,000')
  })

  it('claims no number or reset it was not given', () => {
    expect(usageLimitTitle({})).toBe('Usage limit reached')
    expect(usageLimitText({})).not.toMatch(/\d|month|undefined/)
  })
})
