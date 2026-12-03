<template>
  <cat-fieldset label="Color by">
    <ul class="cal-color-by-options">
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
</template>

<script setup lang="ts">
import { dataDisplayModes } from '~~/src/core'
import type { ScenarioParams } from '~/composables/scenarioParams'

// What the map colors routes and stops by
const props = defineProps<{
  scenarioParams: ScenarioParams
}>()

const { dataDisplayMode } = props.scenarioParams.display
</script>
