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
      <cat-tooltip text="Finds clusters of nearby stops served by different agencies — potential transfer hubs. Max distance is how far (meters) a cluster's stops can be from its center, or from each other when chained. The optional transfer-time filter further requires each stop to have a departure within that many minutes of another stop in the cluster. Changing the distance triggers a cluster-only refetch — the scenario stays loaded; changing the transfer time re-filters instantly.">
        Stop Clustering
        <cat-icon icon="information" />
      </cat-tooltip>
    </p>
    <cat-field>
      <cat-checkbox
        v-model="clusterEnabled"
        label="Cluster nearby stops across agencies"
      />
    </cat-field>
    <p class="cal-cluster-sublabel">
      Max distance
    </p>
    <cat-field>
      <div class="level">
        <div class="level-item">
          <cat-slider
            v-model="clusterDistance"
            :min="0"
            :max="300"
            :disabled="!clusterEnabled"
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
                min="0"
                :disabled="!clusterEnabled"
                suffix="m"
                v-bind="{ ariaLabel: 'Max distance between clustered stops in meters' }"
                @update:model-value="setClusterDistance"
              />
            </div>
          </div>
        </div>
      </div>
    </cat-field>
    <cat-field label="Stops in a cluster">
      <cat-select v-model="clusterMembership" :disabled="!clusterEnabled" fullwidth>
        <option v-for="o of clusterMembershipOptions" :key="o.value" :value="o.value">
          {{ o.label }}
        </option>
      </cat-select>
    </cat-field>
    <p class="help mb-4">
      {{ clusterMembershipOptions.find(o => o.value === clusterMembership)?.help }}
    </p>
    <cat-field>
      <cat-checkbox
        v-model="clusterTransferEnabled"
        label="Filter by transfer time"
        :disabled="!clusterEnabled || !departuresLoaded"
      />
    </cat-field>
    <p class="cal-cluster-sublabel">
      Max transfer time
    </p>
    <cat-field>
      <div class="level">
        <div class="level-item">
          <cat-slider
            v-model="clusterMaxTransferMinutes"
            :min="0"
            :max="120"
            :disabled="!clusterEnabled || !clusterTransferEnabled || !departuresLoaded"
          />
        </div>
        <div class="level-right">
          <div class="ml-4 level-item">
            <div class="cal-input-width-unit">
              <cat-input
                :model-value="clusterMaxTransferMinutes"
                optional
                :model-modifiers="{ lazy: true }"
                type="number"
                min="0"
                suffix="minutes"
                v-bind="{ ariaLabel: 'Max transfer time in minutes' }"
                :disabled="!clusterEnabled || !clusterTransferEnabled || !departuresLoaded"
                @update:model-value="setClusterMaxTransferMinutes"
              />
            </div>
          </div>
        </div>
      </div>
    </cat-field>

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

const clusterMembershipOptions: { value: ClusterMembership, label: string, help: string }[] = [
  { value: 'agency', label: 'One per agency', help: 'The fewest stops that bring the agencies together.' },
  { value: 'distance', label: 'All within the distance', help: 'Every stop within the max distance of the cluster\'s center.' },
  { value: 'chained', label: 'Chained', help: 'Every stop within the max distance of any other in the cluster. Suits rural areas; in a city, a whole downtown can become one cluster.' },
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
// clustering enable derives from distance (0 = off); checking seeds the default.
const clusterEnabled = computed({
  get: () => clusterDistance.value > 0,
  set: (checked: boolean) => { clusterDistance.value = checked ? STOP_CLUSTER_DEFAULT_DISTANCE : 0 }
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

// sub-label for the Max distance / transfer controls under Stop Clustering.
.cal-cluster-sublabel {
  font-weight: 600;
  margin-bottom: 0.25rem;
}
</style>
