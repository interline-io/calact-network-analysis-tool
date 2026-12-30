<template>
  <cat-modal
    :model-value="!!excessive"
    title="Keep chaining stops?"
    size="small"
    @update:model-value="!$event && keep()"
  >
    <p v-if="excessive">
      Chaining put {{ excessive.memberStopIds.length.toLocaleString() }} stops in one cluster, {{ clusterDisplayName(excessive.name, excessive.nearName) }}.
      It suits rural areas, where stops are far apart. In a city, it can
      join a whole downtown.
    </p>
    <template #footer>
      <div class="buttons">
        <cat-button variant="primary" @click="clusterMembership = 'distance'">
          Use all stops within the distance
        </cat-button>
        <cat-button @click="keep">
          Keep chaining
        </cat-button>
      </div>
    </template>
  </cat-modal>
</template>

<script setup lang="ts">
import { STOP_CLUSTER_CHAINED_MAX_STOPS } from '~~/src/core'
import { clusterDisplayName, type StopCluster } from '~~/src/scenario'
import type { ScenarioParams } from '~/composables/scenarioParams'

// Asks before keeping stop clusters that chaining has made too large.
const props = defineProps<{
  scenarioParams: ScenarioParams
  // The clusters loaded, before the filters.
  clusters?: StopCluster[]
  // Whether a run or refetch is loading, or its modal still shows a failure.
  loading: boolean
}>()

const { clusterMembership } = props.scenarioParams.fetchSettings

// The longest distance the user has kept chaining at. Compared with the
// distance the clusters were made at, as the slider moves before they are made
// again.
const keptAt = ref(0)
const excessive = computed((): StopCluster | undefined => {
  if (clusterMembership.value !== 'chained' || props.loading) {
    return undefined
  }
  const largest = (props.clusters ?? []).reduce<StopCluster | undefined>((max, c) => (max && max.memberStopIds.length >= c.memberStopIds.length ? max : c), undefined)
  return largest?.membership === 'chained' && largest.maxDistanceMeters > keptAt.value && largest.memberStopIds.length > STOP_CLUSTER_CHAINED_MAX_STOPS
    ? largest
    : undefined
})
function keep () {
  if (excessive.value) {
    keptAt.value = excessive.value.maxDistanceMeters
  }
}
</script>
