import { CLUSTER_MEMBERSHIPS, type ClusterMembership } from '~~/src/scenario'
import { computed, type WritableComputedRef } from 'vue'
import {
  AGG_CLIP_MODE_OPTIONS,
  STOP_BUFFER_DEFAULT_LAYER,
  STOP_BUFFER_DEFAULT_RADIUS,
  STOP_CLUSTER_DEFAULT_DISTANCE,
  type AggClipMode,
} from '~~/src/core'
import type { QuerySource } from './pendingQuery'

// The overlay is off by default, so when someone turns on the overlay, answer
// the question people actually have: what the transit service reaches. The
// less clipped modes stay available for context.
const AGG_CLIP_MODE_DEFAULT: AggClipMode = 'buffer'

// A scenario's fetch settings, as refs over its query
export interface ScenarioFetchSettings {
  includeFixedRoute: WritableComputedRef<boolean | undefined>
  includeFlexAreas: WritableComputedRef<boolean | undefined>
  includeCensus: WritableComputedRef<boolean | undefined>
  // Compare routes that share a route Onestop ID across feeds, so the Filters
  // can hide duplicates. On by default.
  detectDuplicateRoutes: WritableComputedRef<boolean>
  // 0 disables the feature.
  stopBufferRadius: WritableComputedRef<number>
  stopBufferLayer: WritableComputedRef<string>
  // Stop clustering — distance in meters; 0 disables the feature (drives
  // the stop-clusters fetch phase).
  clusterDistance: WritableComputedRef<number>
  // Whether it is on; turning it on starts at the default distance.
  clusterEnabled: WritableComputedRef<boolean>
  // Which stops near one another a cluster takes.
  clusterMembership: WritableComputedRef<ClusterMembership>
  aggregateLayer: WritableComputedRef<string>
  // The census overlay and how it measures each geography: a run fetches
  // the clipped outlines that the overlay draws.
  showAggAreas: WritableComputedRef<boolean>
  aggClipMode: WritableComputedRef<AggClipMode>
}

// What a run fetches from a scenario's inputs, kept in a query. A change can
// call for new data but never makes a different scenario. The Query tab's
// include toggles take effect at the next run.
export function createScenarioFetchSettings (source: QuerySource): ScenarioFetchSettings {
  const { query, setQuery } = source

  const includeFixedRoute = computed<boolean | undefined>({
    get: () => query.value.includeFixedRoute?.toString() !== 'false',
    set: (v) => { setQuery({ includeFixedRoute: v ? undefined : 'false' }) }
  })

  const includeFlexAreas = computed<boolean | undefined>({
    get: () => query.value.includeFlexAreas?.toString() !== 'false',
    set: (v) => { setQuery({ includeFlexAreas: v ? undefined : 'false' }) }
  })

  // Census demographics: aggregation-layer ACS values + stop-buffer passes.
  const includeCensus = computed<boolean | undefined>({
    get: () => query.value.includeCensus?.toString() !== 'false',
    set: (v) => { setQuery({ includeCensus: v ? undefined : 'false' }) }
  })

  // Duplicate route detection: the similar-routes phase.
  const detectDuplicateRoutes = computed<boolean>({
    get: () => query.value.detectDuplicateRoutes?.toString() !== 'false',
    set: (v) => { setQuery({ detectDuplicateRoutes: v ? undefined : 'false' }) }
  })

  // Omit URL param when at default to keep shared links short.
  const stopBufferRadius = computed<number>({
    get: () => {
      const raw = query.value.stopBufferRadius?.toString()
      if (raw == null || raw === '') {
        return STOP_BUFFER_DEFAULT_RADIUS
      }
      const n = Number.parseFloat(raw)
      return Number.isFinite(n) && n >= 0 ? n : STOP_BUFFER_DEFAULT_RADIUS
    },
    set: (v) => {
      setQuery({ stopBufferRadius: v === STOP_BUFFER_DEFAULT_RADIUS ? undefined : String(v) })
    }
  })

  // Defaults to the aggregation layer (set on the Query page) when not explicitly
  // chosen, so the Filter selector's buffer layer starts out the same. The setter
  // elides against that same effective default so picking the default keeps tracking
  // aggregateLayer rather than pinning a stale value into the URL.
  const stopBufferLayer = computed<string>({
    get: () => query.value.stopBufferLayer?.toString()
      || query.value.aggregateLayer?.toString()
      || STOP_BUFFER_DEFAULT_LAYER,
    set: (v) => {
      const fallback = query.value.aggregateLayer?.toString() || STOP_BUFFER_DEFAULT_LAYER
      setQuery({ stopBufferLayer: v === fallback ? undefined : v })
    }
  })

  // meters. 0 (default/elided) disables clustering. Mirrors stopBufferRadius.
  const clusterDistance = computed<number>({
    get: () => {
      const raw = query.value.clusterDistance?.toString()
      if (raw == null || raw === '') {
        return 0
      }
      const n = Number.parseFloat(raw)
      return Number.isFinite(n) && n >= 0 ? n : 0
    },
    set: (v) => {
      setQuery({ clusterDistance: v > 0 ? String(v) : undefined })
    }
  })

  const clusterEnabled = computed<boolean>({
    get: () => clusterDistance.value > 0,
    set: (on) => {
      if (on !== clusterEnabled.value) {
        clusterDistance.value = on ? STOP_CLUSTER_DEFAULT_DISTANCE : 0
      }
    }
  })

  const clusterMembership = computed<ClusterMembership>({
    get: () => CLUSTER_MEMBERSHIPS.find(m => m === query.value.clusterStops?.toString()) ?? 'agency',
    set: (v) => { setQuery({ clusterStops: v === 'agency' ? undefined : v }) }
  })

  const aggregateLayer = computed<string>({
    get: () => query.value.aggregateLayer?.toString() || 'tract',
    set: (v) => { setQuery({ aggregateLayer: v }) }
  })

  const showAggAreas = computed<boolean>({
    get: () => query.value.showAggAreas?.toString() === 'true',
    set: (v) => { setQuery({ showAggAreas: v ? 'true' : undefined }) }
  })

  // How the overlay measures each geography. Separate from the checkbox above:
  // whether to draw and what to measure are different questions, and only the
  // off state of each is worth a URL parameter.
  const aggClipMode = computed<AggClipMode>({
    get: () => {
      const v = query.value.aggClip?.toString()
      return AGG_CLIP_MODE_OPTIONS.find(o => o.value === v)?.value || AGG_CLIP_MODE_DEFAULT
    },
    set: (v) => { setQuery({ aggClip: v === AGG_CLIP_MODE_DEFAULT ? undefined : v }) }
  })

  return {
    includeFixedRoute,
    includeFlexAreas,
    includeCensus,
    detectDuplicateRoutes,
    stopBufferRadius,
    stopBufferLayer,
    clusterDistance,
    clusterEnabled,
    clusterMembership,
    aggregateLayer,
    showAggAreas,
    aggClipMode,
  }
}
