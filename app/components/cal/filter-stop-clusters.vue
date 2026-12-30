<template>
  <aside class="cal-filter-stop-clusters menu">
    <p class="menu-label">
      <cat-tooltip text="Clusters are places where stops of different agencies are close together, and riders may transfer. A stop is in one cluster at most. Clusters with too few agencies, or no two agencies' departures within the max transfer time, are hidden from the map and reports; the rest keep all their stops. Transfer time doesn't count walking; the Transfer Analyst does.">
        Stop clusters
        <cat-icon icon="information" />
      </cat-tooltip>
    </p>
    <cat-fieldset label="Stops in a cluster" class="mb-5">
      <ul>
        <li v-for="o of modeOptions" :key="o.value">
          <cat-radio v-model="mode" :native-value="o.value">
            {{ o.label }}
          </cat-radio>
          <p v-if="mode === o.value && o.help" class="help mt-0 mb-2 ml-5">
            {{ o.help }}
          </p>
        </li>
      </ul>
    </cat-fieldset>

    <!-- The rest applies only to clusters, so shows once there are some. -->
    <template v-if="mode !== 'off'">
      <cat-fieldset label="Max distance" class="mb-5">
        <div class="level">
          <div class="level-item">
            <!-- Short of 0, which turns clustering off and hides the slider. -->
            <cat-slider v-model="clusterDistance" :min="10" :max="300" />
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
      </cat-fieldset>

      <cat-field label="Min agencies" class="mb-5">
        <div class="cal-input-width-unit">
          <cat-input
            :model-value="clusterMinAgencies"
            optional
            :model-modifiers="{ lazy: true }"
            type="number"
            :min="STOP_CLUSTER_MIN_AGENCIES"
            v-bind="{ ariaLabel: 'Min agencies' }"
            @update:model-value="setClusterMinAgencies"
          />
        </div>
      </cat-field>

      <!-- Empty for no limit. -->
      <cat-field label="Max transfer time">
        <div class="cal-input-width-unit">
          <cat-input
            :model-value="clusterMaxTransferMinutes || undefined"
            optional
            :model-modifiers="{ lazy: true }"
            type="number"
            min="0"
            suffix="minutes"
            placeholder="Any"
            v-bind="{ ariaLabel: 'Max transfer time in minutes' }"
            :disabled="!departuresLoaded"
            @update:model-value="clusterMaxTransferMinutes = Number($event) || 0"
          />
        </div>
      </cat-field>
    </template>
  </aside>
</template>

<script setup lang="ts">
import {
  STOP_CLUSTER_DEFAULT_DISTANCE,
  STOP_CLUSTER_MIN_AGENCIES,
} from '~~/src/core'
import type { ClusterMembership, ScenarioFilterResult } from '~~/src/scenario'
import type { ScenarioParams } from '~/composables/scenarioParams'

// How stops are clustered, and which clusters show.
const props = defineProps<{
  scenarioParams: ScenarioParams
  scenarioFilterResult?: ScenarioFilterResult
}>()

const { clusterDistance, clusterMembership } = props.scenarioParams.fetchSettings
const { clusterMinAgencies, clusterMaxTransferMinutes } = props.scenarioParams.filters

const modeOptions: { value: ClusterMembership | 'off', label: string, help?: string }[] = [
  { value: 'off', label: 'Off' },
  { value: 'agency', label: 'One stop per agency', help: 'The fewest stops that bring the agencies together.' },
  { value: 'distance', label: 'All stops within the distance', help: 'Every stop within the max distance of the cluster\'s center.' },
  { value: 'chained', label: 'Chained stops', help: 'Every stop within the max distance of another in the cluster. Best for rural areas. In a city, it can join a whole downtown.' },
]

// One control for whether to cluster and which stops a cluster takes. Off is a
// distance of 0; turning clustering on starts at the default distance.
const mode = computed<ClusterMembership | 'off'>({
  get: () => clusterDistance.value > 0 ? clusterMembership.value : 'off',
  set: (value) => {
    clusterMembership.value = value === 'off' ? 'agency' : value
    if (value === 'off') {
      clusterDistance.value = 0
    } else if (clusterDistance.value === 0) {
      clusterDistance.value = STOP_CLUSTER_DEFAULT_DISTANCE
    }
  }
})

// Emptying a field to retype it keeps the current value (see keepValueWhenEmptied).
const setClusterDistance = keepValueWhenEmptied(clusterDistance)
const setClusterMinAgencies = keepValueWhenEmptied(clusterMinAgencies)

// Transfer time reads loaded departures, so it's disabled until a query with
// departures runs.
const departuresLoaded = computed(() => {
  const cache = props.scenarioFilterResult?.stopDepartureCache
  return cache != null && !cache.isEmpty()
})
</script>

<style scoped lang="scss">
// An input with its unit attached as a suffix addon; the input takes the width
// the unit leaves.
.cal-input-width-unit {
  width: 170px;
}
</style>
