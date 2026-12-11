<template>
  <div ref="rootEl" class="cal-compare-drawer">
    <cal-color-by-field :scenario-params="props.scenarioParams" />
    <cat-fieldset label="Aggregation">
      <cat-checkbox v-model="showAggAreas">
        Show Agg. Areas
      </cat-checkbox>
    </cat-fieldset>
    <cal-aggregate-layer-field
      :scenario-params="props.scenarioParams"
      :census-geography-layer-options="props.censusGeographyLayerOptions"
      :comparison-stop-buffer-radius="props.comparisonStopBufferRadius"
    />
    <cat-button class="cal-compare-drawer-exit" @click="emit('exit')">
      Exit Comparison
    </cat-button>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import type { ScenarioParams } from '~/composables/scenarioParams'
import { usePublishedHeight } from '~/composables/usePublishedHeight'

// The map display settings both maps of a comparison share, and the button
// that ends the comparison. Only display settings change here: each map
// keeps its own query.
const props = defineProps<{
  // The URL's parameters, whose display settings the comparison shares
  scenarioParams: ScenarioParams
  censusGeographyLayerOptions?: { label: string, value: string }[]
  // The comparison's stop radius, which limits the shared Aggregate by layer too
  comparisonStopBufferRadius: number
}>()

const emit = defineEmits<{
  exit: []
}>()

const { showAggAreas } = props.scenarioParams.fetchSettings

// The maps take the height the drawer leaves them
const rootEl = ref<HTMLElement | null>(null)
usePublishedHeight(rootEl, '--cal-compare-drawer-height')
</script>

<style scoped lang="scss">
.cal-compare-drawer {
  display: flex;
  align-items: flex-start;
  gap: 2rem;
  padding: 1rem 1.5rem;
  background: var(--bulma-scheme-main);
  border-top: 1px solid var(--bulma-border);
}

// The radios run across, as the drawer does
.cal-compare-drawer :deep(.cal-color-by-options) {
  display: flex;
  gap: 1rem;
}

.cal-compare-drawer-exit {
  margin-left: auto;
  align-self: center;
}
</style>
