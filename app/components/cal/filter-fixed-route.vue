<template>
  <aside class="cal-service-levels menu">
    <p class="menu-label">
      Route frequency
    </p>

    <cat-field grouped>
      <cat-checkbox
        v-model="frequencyUnderEnabled"
        label="Avg. Frequency ≦"
      />
      <div class="cal-input-width-unit">
        <cat-input
          :model-value="frequencyUnder"
          optional
          :model-modifiers="{ lazy: true }"
          type="number"
          min="0"
          suffix="minutes"
          v-bind="{ ariaLabel: 'Average frequency at most, in minutes' }"
          :disabled="!frequencyUnderEnabled"
          @update:model-value="setFrequencyUnder"
        />
      </div>
    </cat-field>

    <cat-field grouped>
      <cat-checkbox
        v-model="frequencyOverEnabled"
        label="Avg. Frequency >"
      />
      <div class="cal-input-width-unit">
        <cat-input
          :model-value="frequencyOver"
          optional
          :model-modifiers="{ lazy: true }"
          type="number"
          min="0"
          suffix="minutes"
          v-bind="{ ariaLabel: 'Average frequency over, in minutes' }"
          :disabled="!frequencyOverEnabled"
          @update:model-value="setFrequencyOver"
        />
      </div>
    </cat-field>

    <p class="menu-label">
      <cat-tooltip text="Sum of all visits at the stop by any route across the days and times in the current filters — the same number as the Stops report's 'Total Visits During Time Period' column. Routes stay included only if at least one of their stops passes.">
        Stop visits
        <cat-icon icon="information" />
      </cat-tooltip>
    </p>

    <cat-field grouped>
      <cat-checkbox
        v-model="stopVisitsUnderEnabled"
        label="Total visits ≦"
      />
      <div class="cal-input-width-unit">
        <cat-input
          :model-value="stopVisitsUnder"
          optional
          :model-modifiers="{ lazy: true }"
          type="number"
          min="0"
          suffix="visits"
          v-bind="{ ariaLabel: 'Total visits at most' }"
          :disabled="!stopVisitsUnderEnabled"
          @update:model-value="setStopVisitsUnder"
        />
      </div>
    </cat-field>

    <cat-field grouped>
      <cat-checkbox
        v-model="stopVisitsOverEnabled"
        label="Total visits >"
      />
      <div class="cal-input-width-unit">
        <cat-input
          :model-value="stopVisitsOver"
          optional
          :model-modifiers="{ lazy: true }"
          type="number"
          min="0"
          suffix="visits"
          v-bind="{ ariaLabel: 'Total visits over' }"
          :disabled="!stopVisitsOverEnabled"
          @update:model-value="setStopVisitsOver"
        />
      </div>
    </cat-field>

    <p class="menu-label">
      <cat-tooltip text="Apportions census data to the area within this radius of each stop. Used in the Stops, Routes, Agencies, and Aggregation tables. Set to 0 to disable.">
        Stop statistical radius
        <cat-icon icon="information" />
      </cat-tooltip>
    </p>
    <cat-field>
      <div class="level">
        <div class="level-item">
          <cat-slider
            v-model="stopBufferRadius"
            :min="0"
            :max="1600"
          />
        </div>
        <div class="level-right">
          <div class="ml-4 level-item">
            <div class="cal-input-width-unit">
              <cat-input
                :model-value="stopBufferRadius"
                optional
                :model-modifiers="{ lazy: true }"
                type="number"
                min="0"
                max="1600"
                suffix="m"
                v-bind="{ ariaLabel: 'Stop statistical radius in meters' }"
                @update:model-value="setStopBufferRadius"
              />
            </div>
          </div>
        </div>
      </div>
    </cat-field>

    <cat-field v-if="stopBufferRadius > 0">
      <template #label>
        <cat-tooltip text="Census layer used for buffer intersections. Tract is the default; finer layers (block group) give more precise apportionment when loaded on the backend. Switching layers triggers a buffer-only refetch — the scenario stays loaded.">
          Buffer layer
          <cat-icon icon="information" />
        </cat-tooltip>
      </template>
      <cat-select v-model="stopBufferLayer">
        <option
          v-for="option of props.censusGeographyLayerOptions"
          :key="option.value"
          :value="option.value"
          :disabled="!HIERARCHICAL_TIGER_LAYERS.has(option.value)"
        >
          {{ option.label }}{{ HIERARCHICAL_TIGER_LAYERS.has(option.value) ? '' : ' (not supported)' }}
        </option>
      </cat-select>
    </cat-field>

    <p class="menu-label">
      <cat-tooltip :text="CLUSTERING_HELP">
        Stop Clustering
        <cat-icon icon="information" />
      </cat-tooltip>
    </p>
    <cat-field>
      <cat-select v-model="clusterMode" fullwidth v-bind="{ ariaLabel: 'Stop clustering' }">
        <option v-for="o of clusterModeOptions" :key="o.value" :value="o.value">
          {{ o.label }}
        </option>
      </cat-select>
    </cat-field>
    <!-- How far, then the optional time limit, once there are clusters to
         apply them to. -->
    <template v-if="clusterMode !== 'off'">
      <p class="cal-cluster-sublabel">
        Max distance
      </p>
      <cat-field>
        <div class="level">
          <div class="level-item">
            <!-- Short of 0, which turns clustering off and hides the slider. -->
            <cat-slider
              v-model="clusterDistance"
              :min="10"
              :max="300"
            />
          </div>
          <div class="level-right">
            <div class="ml-4 level-item">
              <div class="cal-input-width-unit">
                <cat-input
                  :model-value="clusterDistance"
                  optional
                  :model-modifiers="{ lazy: true }"
                  type="number"
                  min="1"
                  suffix="m"
                  v-bind="{ ariaLabel: 'Max distance between clustered stops in meters' }"
                  @update:model-value="setClusterDistance"
                />
              </div>
            </div>
          </div>
        </div>
      </cat-field>
      <cat-field grouped>
        <cat-checkbox
          v-model="clusterTransferEnabled"
          label="Transfer time ≦"
          :disabled="!departuresLoaded"
        />
        <div class="cal-input-width-unit">
          <cat-input
            :model-value="clusterTransferEnabled ? clusterMaxTransferMinutes : undefined"
            optional
            :model-modifiers="{ lazy: true }"
            type="number"
            min="0"
            suffix="minutes"
            v-bind="{ ariaLabel: 'Transfer time at most, in minutes' }"
            :disabled="!clusterTransferEnabled || !departuresLoaded"
            @update:model-value="setClusterMaxTransferMinutes"
          />
        </div>
      </cat-field>
    </template>

    <p class="menu-label">
      <cat-tooltip text="Multiple feeds may provide duplicate records for agencies, stops, or routes. Use matching logic to identify and hide duplicate records. Note this automatic deduplication process may be incomplete or produce errors.">
        Duplicates
        <cat-icon icon="information" />
      </cat-tooltip>
    </p>
    <cat-field>
      <!-- Off when the query skips detecting duplicates (Query tab). -->
      <cat-checkbox
        v-model="hideDuplicateRoutes"
        label="Hide duplicate routes"
        :disabled="!detectDuplicateRoutes"
      />
    </cat-field>

    <cal-color-by-field :scenario-params="props.scenarioParams" />
  </aside>
</template>

<script setup lang="ts">
import {
  HIERARCHICAL_TIGER_LAYERS,
  ROUTE_FREQUENCY_DEFAULT_MINUTES,
  STOP_CLUSTER_DEFAULT_DISTANCE,
  STOP_CLUSTER_DEFAULT_MAX_TRANSFER_MINUTES,
  STOP_VISITS_DEFAULT_TOTAL,
} from '~~/src/core'
import type { ClusterMembership, ScenarioFilterResult } from '~~/src/scenario'
import type { ScenarioParams } from '~/composables/scenarioParams'

const props = defineProps<{
  scenarioParams: ScenarioParams
  scenarioFilterResult?: ScenarioFilterResult
  censusGeographyLayerOptions?: { label: string, value: string }[]
}>()

const {
  stopBufferRadius,
  stopBufferLayer,
  clusterDistance,
  clusterMembership,
  detectDuplicateRoutes,
} = props.scenarioParams.fetchSettings
const {
  frequencyUnder,
  frequencyOver,
  stopVisitsUnder,
  stopVisitsOver,
  clusterMaxTransferMinutes,
  hideDuplicateRoutes,
} = props.scenarioParams.filters

const CLUSTERING_HELP = 'Finds places where stops of different agencies are close together, and riders may transfer. A cluster can take one stop per agency, all stops within the max distance of its center, or chained stops: any stop within the max distance of another in the cluster. Chaining suits rural areas; in a city, it can join a whole downtown. Transfer time keeps only stops with a departure within that many minutes of one at another agency\'s stop in the cluster.'

const clusterModeOptions: { value: ClusterMembership | 'off', label: string }[] = [
  { value: 'off', label: 'Off' },
  { value: 'agency', label: 'One stop per agency' },
  { value: 'distance', label: 'All stops within the distance' },
  { value: 'chained', label: 'Chained stops (rural areas)' },
]

// Emptying a field to retype it keeps the current value (see keepValueWhenEmptied).
const setFrequencyUnder = keepValueWhenEmptied(frequencyUnder)
const setFrequencyOver = keepValueWhenEmptied(frequencyOver)
const setStopVisitsUnder = keepValueWhenEmptied(stopVisitsUnder)
const setStopVisitsOver = keepValueWhenEmptied(stopVisitsOver)
const setStopBufferRadius = keepValueWhenEmptied(stopBufferRadius)
const setClusterDistance = keepValueWhenEmptied(clusterDistance)
const setClusterMaxTransferMinutes = keepValueWhenEmptied(clusterMaxTransferMinutes)

// Derived checkbox state: checked when value is defined, unchecked sets to undefined
const frequencyUnderEnabled = computed({
  get: () => frequencyUnder.value != null,
  set: (checked: boolean) => { frequencyUnder.value = checked ? ROUTE_FREQUENCY_DEFAULT_MINUTES : undefined }
})
const frequencyOverEnabled = computed({
  get: () => frequencyOver.value != null,
  set: (checked: boolean) => { frequencyOver.value = checked ? ROUTE_FREQUENCY_DEFAULT_MINUTES : undefined }
})
const stopVisitsUnderEnabled = computed({
  get: () => stopVisitsUnder.value != null,
  set: (checked: boolean) => { stopVisitsUnder.value = checked ? STOP_VISITS_DEFAULT_TOTAL : undefined }
})
const stopVisitsOverEnabled = computed({
  get: () => stopVisitsOver.value != null,
  set: (checked: boolean) => { stopVisitsOver.value = checked ? STOP_VISITS_DEFAULT_TOTAL : undefined }
})
// One control for whether to cluster and which stops a cluster takes. Off is a
// distance of 0; turning clustering on starts at the default distance.
const clusterMode = computed<ClusterMembership | 'off'>({
  get: () => clusterDistance.value > 0 ? clusterMembership.value : 'off',
  set: (mode) => {
    clusterMembership.value = mode === 'off' ? 'agency' : mode
    if (mode === 'off') {
      clusterDistance.value = 0
    } else if (clusterDistance.value === 0) {
      clusterDistance.value = STOP_CLUSTER_DEFAULT_DISTANCE
    }
  }
})
// optional prune enable derives from the transfer minutes (0 = off); checking seeds the default.
const clusterTransferEnabled = computed({
  get: () => clusterMaxTransferMinutes.value > 0,
  set: (checked: boolean) => { clusterMaxTransferMinutes.value = checked ? STOP_CLUSTER_DEFAULT_MAX_TRANSFER_MINUTES : 0 }
})
// The prune needs loaded departures; without them the transfer option has nothing
// to apply, so it's disabled until a query with departures runs.
const departuresLoaded = computed(() => {
  const cache = props.scenarioFilterResult?.stopDepartureCache
  return cache != null && !cache.isEmpty()
})
</script>

<style scoped lang="scss">
.cal-service-levels {
  // An input with its unit attached as a suffix addon; the input takes the
  // width the unit leaves.
  .cal-input-width-unit {
    max-width: 150px;
  }
}

// sub-label for the Max distance control under Stop Clustering.
.cal-cluster-sublabel {
  font-weight: 600;
  margin-bottom: 0.25rem;
}
</style>
