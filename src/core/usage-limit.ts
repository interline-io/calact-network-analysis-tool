// A usage limit reached on the Transitland API: the caller's plan allows so many
// requests a month, and the API answers 429 to the rest until the month ends.

export interface UsageLimit {
  // Requests the plan allows, when the API says
  limit?: number
  // 'monthly' for every limit today
  timePeriod?: string
}

// The limit a 429 reports, or undefined for any other response. Only a usage
// limit names a meter: a 429 from anything in between, such as a proxy's rate
// limit, clears by itself and is worth retrying.
export function parseUsageLimit (status: number, body: unknown): UsageLimit | undefined {
  if (status !== 429 || typeof body !== 'object' || body === null) {
    return undefined
  }
  const { meter, limit, time_period: timePeriod } = body as Record<string, unknown>
  if (typeof meter !== 'string') {
    return undefined
  }
  return {
    limit: typeof limit === 'number' ? limit : undefined,
    timePeriod: typeof timePeriod === 'string' ? timePeriod : undefined,
  }
}

// The limit behind an Apollo failure, or undefined when it failed for another
// reason. Apollo keeps the response on the network error, on its own or inside
// the error a query rejects with.
export function apolloUsageLimit (error: unknown): UsageLimit | undefined {
  const network = (error as { networkError?: unknown } | null | undefined)?.networkError ?? error
  const { statusCode, result } = (network ?? {}) as { statusCode?: number, result?: unknown }
  return statusCode === undefined ? undefined : parseUsageLimit(statusCode, result)
}

function isMonthly (usage: UsageLimit): boolean {
  return usage.timePeriod === 'monthly' || usage.timePeriod === 'month'
}

export function usageLimitTitle (usage: UsageLimit): string {
  return isMonthly(usage) ? 'Monthly usage limit reached' : 'Usage limit reached'
}

export function usageLimitText (usage: UsageLimit): string {
  const amount = usage.limit === undefined ? '' : ` of ${usage.limit.toLocaleString('en-US')} requests`
  return isMonthly(usage)
    ? `Your Transitland API usage has reached this month's limit${amount}. The limit resets at the start of next month.`
    : `Your Transitland API usage has reached your plan's limit${amount}.`
}

// A request refused by a usage limit
export class UsageLimitError extends Error {
  readonly usageLimit: UsageLimit

  constructor (usageLimit: UsageLimit) {
    super(usageLimitTitle(usageLimit))
    this.name = 'UsageLimitError'
    this.usageLimit = usageLimit
  }
}
