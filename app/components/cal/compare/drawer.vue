<template>
  <div ref="rootEl" class="cal-compare-drawer">
    <cat-fieldset label="Color by">
      <ul class="cal-compare-drawer-options">
        <li
          v-for="dataDisplayModeOption of dataDisplayModes"
          :key="dataDisplayModeOption"
        >
          <cat-radio
            v-model="dataDisplayMode"
            :native-value="dataDisplayModeOption"
          >
            {{ dataDisplayModeOption }}
          </cat-radio>
        </li>
      </ul>
    </cat-fieldset>
    <cat-fieldset label="Aggregation">
      <cat-checkbox v-model="showAggAreas">
        Show Agg. Areas
      </cat-checkbox>
    </cat-fieldset>
    <cal-aggregate-layer-field
      :scenario-params="props.scenarioParams"
      :census-geography-layer-options="props.censusGeographyLayerOptions"
    />
    <cat-button class="cal-compare-drawer-exit" @click="emit('exit')">
      Exit Comparison
    </cat-button>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { dataDisplayModes } from '~~/src/core'
import type { ScenarioParams } from '~/composables/scenarioParams'
import { usePublishedHeight } from '~/composables/usePublishedHeight'

// The map display settings both maps of a comparison share, and the button
// that ends the comparison. Only display settings change here: each map
// keeps its own query.
const props = defineProps<{
  // The URL's parameters, whose display settings the comparison shares
  scenarioParams: ScenarioParams
  censusGeographyLayerOptions?: { label: string, value: string }[]
}>()

const emit = defineEmits<{
  exit: []
}>()

const { dataDisplayMode, showAggAreas } = props.scenarioParams.display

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
.cal-compare-drawer-options {
  display: flex;
  gap: 1rem;
}

.cal-compare-drawer-exit {
  margin-left: auto;
  align-self: center;
}
</style>
