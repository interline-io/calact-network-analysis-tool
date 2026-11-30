<template>
  <cat-field>
    <template #label>
      Aggregate by
    </template>
    <cat-select v-model="aggregateLayer">
      <option
        v-for="option of props.censusGeographyLayerOptions"
        :key="option.value"
        :value="option.value"
        :disabled="needsNoRadius(option.value)"
      >
        {{ option.label }}{{ needsNoRadius(option.value) ? ' (needs radius = 0)' : '' }}
      </option>
    </cat-select>
  </cat-field>
</template>

<script setup lang="ts">
import { HIERARCHICAL_TIGER_LAYERS } from '~~/src/core'
import type { ScenarioParams } from '~/composables/scenarioParams'

// The census layer the aggregation overlay uses. With a stop radius set, the
// stop buffers roll up only through layers that nest by FIPS code.
const props = defineProps<{
  scenarioParams: ScenarioParams
  censusGeographyLayerOptions?: { label: string, value: string }[]
}>()

const { aggregateLayer } = props.scenarioParams.display
const { stopBufferRadius } = props.scenarioParams.inputs

function needsNoRadius (layer: string): boolean {
  return stopBufferRadius.value > 0 && !HIERARCHICAL_TIGER_LAYERS.has(layer)
}
</script>
