import { computed, nextTick, reactive, ref, toValue, type ComputedRef, type MaybeRefOrGetter, type Ref } from 'vue'
import type { LocationQuery, LocationQueryRaw } from 'vue-router'

// A value written to the URL query. null and undefined remove the key.
export type QueryValue = string | string[] | null | undefined

// The URL query with writes that haven't reached the URL yet laid over it.
//
// A router navigation takes a frame or so to land, but the URL-backed state
// has to read back what was just set: catenary's cat-input, like Vue's own
// v-model, expects its bound value to update as soon as it emits, or the
// field's text falls out of step with what was typed. So a write goes into
// `pending` at once, the getters read the merged query, and the pending
// writes reach the URL together in one navigation on the next tick.
//
// Every write to the query goes through here: two writers each merging
// their own keys over a route.query the other hasn't updated yet would
// drop each other's changes.
export class PendingQuery {
  private pending = reactive(new Map<string, QueryValue>())
  private flushing: Promise<void> | undefined
  readonly query: ComputedRef<LocationQuery>

  constructor (
    private read: () => LocationQuery,
    private navigate: (query: LocationQueryRaw) => Promise<unknown>,
  ) {
    // Keeps the previous object when the content is the same, as it is when a
    // write lands in the URL and when it then leaves `pending`. Every
    // URL-backed getter reads this, so a new object would refilter the whole
    // scenario for nothing.
    this.query = computed((previous?: LocationQuery) => {
      const next = this.merge(this.pending)
      return previous && sameQuery(previous, next) ? previous : next
    })
  }

  set (params: Record<string, QueryValue>): Promise<void> {
    for (const [k, v] of Object.entries(params)) {
      this.pending.set(k, v)
    }
    this.flushing ??= nextTick().then(() => this.flush())
    return this.flushing
  }

  // Drops the writes not yet in the URL, for a back or forward navigation:
  // the restored history entry wins over edits it went back past.
  discard (): void {
    this.pending.clear()
  }

  private async flush (): Promise<void> {
    const sent = new Map(this.pending)
    this.flushing = undefined
    try {
      await this.navigate(this.merge(sent))
    } catch (error) {
      console.error('[url-query] navigation failed:', error)
    }
    // A write leaves `pending` once the URL holds it. One the URL doesn't
    // hold (the navigation was cancelled or failed) stays if a later flush
    // will send it again; otherwise the URL is the truth and it goes.
    const url = this.read()
    for (const [k, v] of sent) {
      if (this.pending.get(k) === v && (sameValue(url[k], v) || !this.flushing)) {
        this.pending.delete(k)
      }
    }
  }

  private merge (writes: Map<string, QueryValue>): LocationQuery {
    const merged: LocationQuery = {}
    for (const [k, v] of Object.entries(this.read())) {
      if (!writes.has(k)) {
        merged[k] = v
      }
    }
    for (const [k, v] of writes) {
      if (v != null) {
        merged[k] = v
      }
    }
    return merged
  }
}

// A set of query parameters, read through `query` and written through
// setQuery: the URL's, or another set held in a PendingQuery.
export interface QuerySource {
  query: ComputedRef<LocationQuery>
  // Values are strings (or string arrays), as the URL holds them, so a write
  // reads back exactly as it will once it lands. null and undefined remove
  // the key.
  setQuery: (params: Record<string, QueryValue>) => Promise<void>
  // CSV array param convention: missing → undefined (filter not applied),
  // explicitly empty → [] (all unchecked), otherwise → split comma list.
  getArrayParam: (key: string) => string[] | undefined
  setArrayParam: (key: string, v: string[] | undefined) => void
}

// A PendingQuery over a query held in memory rather than in the URL
export function memoryQuery (initial: LocationQuery = {}): { store: Ref<LocationQuery>, pending: PendingQuery } {
  const store = ref<LocationQuery>(initial)
  const pending = new PendingQuery(() => store.value, async (query) => {
    store.value = query as LocationQuery
  })
  return { store, pending }
}

// The query parameters a PendingQuery holds. setQuery takes several keys at
// once, and writes in the same tick share one navigation, so keys set
// together can't race.
export function querySource (pq: PendingQuery): QuerySource {
  return sourceOf(pq.query, params => pq.set(params))
}

// A query whose `keys` are read from and written to `shared`, and every other
// key to `own`: two parameter sets that share some of their settings. A getter
// lets which keys they share change.
export function sharedKeysSource (own: QuerySource, shared: QuerySource, keys: MaybeRefOrGetter<readonly string[]>): QuerySource {
  const sharedKeySet = computed(() => new Set(toValue(keys)))

  // Keeps the previous object when the content is the same, as PendingQuery
  // does, so a change to the other keys of `shared` doesn't refilter this set.
  const query = computed((previous?: LocationQuery) => {
    const next: LocationQuery = {}
    const sharedKeys = sharedKeySet.value
    for (const [k, v] of Object.entries(own.query.value)) {
      if (!sharedKeys.has(k)) {
        next[k] = v
      }
    }
    for (const [k, v] of Object.entries(shared.query.value)) {
      if (sharedKeys.has(k)) {
        next[k] = v
      }
    }
    return previous && sameQuery(previous, next) ? previous : next
  })

  return sourceOf(query, async (params) => {
    const ownParams: Record<string, QueryValue> = {}
    const sharedParams: Record<string, QueryValue> = {}
    const sharedKeys = sharedKeySet.value
    for (const [k, v] of Object.entries(params)) {
      if (sharedKeys.has(k)) {
        sharedParams[k] = v
      } else {
        ownParams[k] = v
      }
    }
    // An empty write would still navigate
    const writes: Promise<void>[] = []
    if (Object.keys(ownParams).length > 0) {
      writes.push(own.setQuery(ownParams))
    }
    if (Object.keys(sharedParams).length > 0) {
      writes.push(shared.setQuery(sharedParams))
    }
    await Promise.all(writes)
  })
}

// A QuerySource over a query and its writer
function sourceOf (query: ComputedRef<LocationQuery>, setQuery: (params: Record<string, QueryValue>) => Promise<void>): QuerySource {
  function getArrayParam (key: string): string[] | undefined {
    if (!Object.prototype.hasOwnProperty.call(query.value, key)) {
      return undefined
    }
    const param = query.value[key]
    if (!param) {
      return []
    }
    return param.toString().split(',').filter(Boolean)
  }

  function setArrayParam (key: string, v: string[] | undefined) {
    if (v === undefined) {
      setQuery({ [key]: undefined })
    } else if (v.length === 0) {
      setQuery({ [key]: '' })
    } else {
      setQuery({ [key]: v.join(',') })
    }
  }

  return { query, setQuery, getArrayParam, setArrayParam }
}

function sameValue (a: LocationQuery[string] | undefined, b: QueryValue): boolean {
  if (a == null || b == null) {
    return a == null && b == null
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => x === b[i])
  }
  return a === b
}

function sameQuery (a: LocationQuery, b: LocationQuery): boolean {
  const keys = Object.keys(a)
  return keys.length === Object.keys(b).length && keys.every(k => k in b && sameValue(a[k], b[k] as QueryValue))
}
