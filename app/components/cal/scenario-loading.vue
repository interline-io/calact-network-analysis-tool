<!-- Loading progress widget for modal dialogs -->
<template>
  <div class="scenario-loading">
    <!-- Progress Display -->
    <div class="progress-section">
      <h4>Progress</h4>
      <div class="progress-bar">
        <div
          class="progress-fill"
          :style="{ width: progressPercentage + '%' }"
        />
      </div>

      <!-- The percent measures loading, so the finalizing stage after it
           shows none. -->
      <p>
        {{ formatStage(progress?.currentStage || 'ready', progress?.currentStageMessage || '') }}
        <span v-if="progressPercentage > 0 && progress?.currentStage !== 'complete'">
          ({{ progressPercentage }}%)
        </span>
      </p>
    </div>

    <!-- Error Display -->
    <!-- A limit reached during the run says why everything after it is missing,
         so it stands in for the error that ended the run. -->
    <cat-msg v-if="usageLimit" variant="danger" :title="usageLimitTitle(usageLimit)">
      These results are incomplete.
      <cal-usage-limit-message :limit="usageLimit" />
    </cat-msg>
    <cat-msg v-else-if="error" variant="danger">
      {{ typeof error === 'string' ? error : error?.message }}
    </cat-msg>

    <!-- Requests that failed after every retry: the results are missing whatever
         they would have returned. -->
    <cat-msg
      v-if="otherErrors.length > 0"
      variant="warning"
      :title="`${otherErrors.length} request${otherErrors.length === 1 ? '' : 's'} failed — results are incomplete`"
    >
      <ul class="cal-request-error-list">
        <li v-for="(failure, idx) in otherErrors" :key="idx">
          <strong>{{ failure.operation }}</strong> ({{ failure.attempts }} attempts): {{ failure.message }}
        </li>
      </ul>
    </cat-msg>

    <!-- Results Display. Only the phases this run executes: a report that
         never fetches flex areas should not show a flex counter stuck at 0. -->
    <div class="columns is-multiline">
      <div v-if="runsPhase('stops')" :class="['column', cardColumnClass]">
        <cat-msg variant="info" title="Stops">
          <p><strong>{{ scenarioData?.stops.length || 0 }}</strong> loaded</p>
          <div v-if="scenarioData?.stops.length" class="stop-list">
            <div v-for="stop in scenarioData?.stops.slice(0, 5)" :key="stop.id" class="stop-item">
              {{ stop.stop_name }}
            </div>
            <div v-if="scenarioData?.stops.length > 5" class="more-label">
              ... and {{ scenarioData.stops.length - 5 }} more
            </div>
          </div>
        </cat-msg>
      </div>
      <div v-if="runsPhase('routes')" :class="['column', cardColumnClass]">
        <cat-msg variant="info" title="Routes">
          <p><strong>{{ scenarioData?.routes.length || 0 }}</strong> loaded</p>
          <div v-if="scenarioData?.routes.length" class="route-list">
            <div v-for="route in scenarioData?.routes.slice(0, 5)" :key="route.id" class="route-item">
              {{ route.route_short_name || route.route_long_name }}
            </div>
            <div v-if="scenarioData?.routes.length > 5" class="more-label">
              ... and {{ scenarioData.routes.length - 5 }} more
            </div>
          </div>
        </cat-msg>
      </div>
      <div v-if="runsPhase('departures')" :class="['column', cardColumnClass]">
        <cat-msg variant="info" title="Departures">
          <p><strong>{{ stopsWithDepartures }}</strong> / {{ totalStops }} stops</p>
          <div class="more-label">
            {{ (stopDepartureCount || 0).toLocaleString() }} total departures
          </div>
        </cat-msg>
      </div>
      <div v-if="runsPhase('fares')" :class="['column', cardColumnClass]">
        <cat-msg variant="info" title="Fares">
          <!-- Counts flex routes too, so it is not a share of the Routes card. -->
          <p><strong>{{ fareCounts.loaded }}</strong> routes</p>
          <div v-if="fareCounts.loaded" class="cal-fare-list">
            <div v-for="category of FARE_CATEGORIES" :key="category" class="cal-fare-item">
              {{ fareCategoryLabels[category] }}: {{ fareCounts.byCategory[category] }}
            </div>
          </div>
        </cat-msg>
      </div>
      <div v-if="runsPhase('flex-areas')" :class="['column', cardColumnClass]">
        <cat-msg variant="info" title="Flex Areas">
          <p><strong>{{ scenarioData?.flexAreas?.length || 0 }}</strong> loaded</p>
          <div v-if="scenarioData?.flexAreas?.length" class="flex-list">
            <div v-for="area in scenarioData?.flexAreas.slice(0, 5)" :key="area.id" class="flex-item">
              {{ area.properties.location_name || area.properties.location_id }}
            </div>
            <div v-if="scenarioData?.flexAreas.length > 5" class="more-label">
              ... and {{ scenarioData.flexAreas.length - 5 }} more
            </div>
          </div>
        </cat-msg>
      </div>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { phaseProgressPercent, planRunsPhase, type ScenarioPhaseName, type ScenarioProgress, type ScenarioData } from '~~/src/scenario'
import { usageLimitTitle, type RequestFailure } from '~~/src/core'
import { FARE_CATEGORIES, fareCategory, fareCategoryLabels, type FareCategory } from '~~/src/tl'

// Phase plan/fractions are accumulated by the parent inside the receiver
// callback, where every event is seen — a watch on the latest-event prop
// would sample and drop one-off events like the plan announcement.
const props = withDefaults(defineProps<{
  progress?: ScenarioProgress
  error?: Error | string
  requestErrors?: RequestFailure[]
  scenarioData?: ScenarioData
  stopDepartureCount?: number
  phasePlan?: ScenarioPhaseName[]
  phaseFractions?: Partial<Record<ScenarioPhaseName, number>>
}>(), {})

const usageLimit = computed(() => props.requestErrors?.find(failure => failure.usageLimit)?.usageLimit)
const otherErrors = computed(() => props.requestErrors?.filter(failure => !failure.usageLimit) ?? [])

// Which result cards this run can fill.
const runsPhase = (phase: ScenarioPhaseName) => planRunsPhase(props.phasePlan, phase)

// Up to five cards, at most three to a row so each stays readable; the
// multiline columns wrap the rest. Four cards go two by two rather than
// leaving one alone on the second row.
const cardColumnClass = computed(() => {
  const shown = (['stops', 'routes', 'departures', 'fares', 'flex-areas'] as ScenarioPhaseName[])
    .filter(runsPhase).length
  if (shown <= 1) { return 'is-full' }
  if (shown === 2 || shown === 4) { return 'is-half' }
  return 'is-one-third'
})

// Routes with a fare summary so far, and how they split across categories.
const fareCounts = computed(() => {
  const byCategory = Object.fromEntries(FARE_CATEGORIES.map(c => [c, 0])) as Record<FareCategory, number>
  const fares = props.scenarioData?.routeFares
  for (const summary of fares?.values() ?? []) {
    byCategory[fareCategory(summary)]++
  }
  return { loaded: fares?.size ?? 0, byCategory }
})

// Weighted across the run's announced phase plan, which every stream carries
// on its opening event; 0 only in the moment before that event arrives.
const progressPercentage = computed(() => {
  return phaseProgressPercent({
    plan: props.phasePlan,
    fractions: props.phaseFractions ?? {},
  }) ?? 0
})

// Total number of stops loaded
const totalStops = computed(() => {
  return props.scenarioData?.stops?.length || 0
})

// Number of stops that have departures loaded, from the accumulated cache.
const stopsWithDepartures = computed(() => {
  return props.scenarioData?.stopDepartureCache?.cache?.size
    ?? 0
})

// Helper functions
function formatStage (stage: ScenarioProgress['currentStage'], stageText: string): string {
  if (stageText) {
    return stageText
  }
  // Exhaustive over currentStage, so a new phase without a label is a build
  // error rather than a silent 'Loading...'.
  const stageLabels: Record<ScenarioProgress['currentStage'], string> = {
    'feed-versions': 'Loading feed versions...',
    'stops': 'Loading stops...',
    'stop-census': 'Loading stop census areas...',
    'routes': 'Loading routes...',
    'similar-routes': 'Comparing routes published by more than one feed...',
    'departures': 'Loading departure schedules...',
    'flex-areas': 'Loading flex service areas...',
    'census-values': 'Loading census data...',
    'buffers': 'Loading buffer demographics...',
    'stop-clusters': 'Loading stop clusters...',
    'fares': 'Loading fares...',
    'wsdot-levels': 'Computing WSDOT service levels...',
    'wsdot-geographies': 'Loading WSDOT geography rollups...',
    'complete': 'Complete',
    'ready': 'Ready',
    'error': 'Error',
  }
  return stageLabels[stage] || 'Loading...'
}
</script>

<style scoped>
.cal-request-error-list {
  list-style: disc outside;
  margin-left: 1.5rem;
}

.progress-section {
  margin-bottom: 1.5rem;
}

.progress-section h4 {
  margin: 0 0 0.75rem 0;
  color: #495057;
  font-size: 1.1rem;
}

.progress-bar {
  width: 100%;
  height: 16px;
  background-color: #e9ecef;
  border-radius: 8px;
  overflow: hidden;
  margin-bottom: 0.5rem;
}

.progress-fill {
  height: 100%;
  background: linear-gradient(90deg, #28a745, #20c997);
  transition: width 0.3s ease;
}

.progress-text {
  font-size: 0.9rem;
  color: #6c757d;
  margin: 0;
}

.stop-list, .route-list, .cal-fare-list, .flex-list {
  margin-top: 0.5rem;
}

.stop-item, .route-item, .cal-fare-item, .flex-item {
  font-size: 0.85rem;
  color: #6c757d;
  margin-bottom: 0.2rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.more-label {
  font-size: 0.8rem;
  color: #adb5bd;
  font-style: italic;
  margin-top: 0.3rem;
}

/* Responsive adjustments for smaller modals */
@media (max-width: 600px) {
  .results-grid {
    grid-template-columns: 1fr;
  }
}
</style>
