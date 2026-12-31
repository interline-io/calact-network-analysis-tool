<template>
  <aside class="menu">
    <cat-fieldset>
      <template #label>
        Base map <cat-tooltip text="Switch the reference map displayed underneath transit route and stop features. Currently only an OpenStreetMap base map is available. Aerial imagery may be added in the future">
          <i class="mdi mdi-information-outline" />
        </cat-tooltip>
      </template>
      <ul>
        <li
          v-for="baseMapStyle of baseMapStyles"
          :key="baseMapStyle.name"
        >
          <cat-radio
            v-model="baseMap"
            :native-value="baseMapStyle.name"
            :disabled="!baseMapStyle.available"
          >
            <span class="cal-radio-with-icon">
              <cat-icon
                :icon="baseMapStyle.icon"
                size="small"
              /> {{ baseMapStyle.name }}
            </span>
          </cat-radio>
        </li>
      </ul>
    </cat-fieldset>
    <p class="menu-label">
      Aggregation
    </p>
    <ul>
      <li>
        <cat-checkbox v-model="showAggAreas">
          Show Agg. Areas
        </cat-checkbox>
      </li>
    </ul>
    <cat-field class="mt-2">
      <template #label>
        Clipping mode <cat-tooltip text="How much of each census geography the map measures and draws. Clipped modes scale demographics to the part of the geography inside the area, draw it as that clipped footprint rather than its whole outline, and hide geographies the area doesn't reach.">
          <i class="mdi mdi-information-outline" />
        </cat-tooltip>
      </template>
      <cat-select
        v-model="aggClipMode"
      >
        <option
          v-for="option of AGG_CLIP_MODE_OPTIONS"
          :key="option.value"
          :value="option.value"
        >
          {{ option.label }}{{ option.needsStopBuffers && stopBufferRadius <= 0 ? ' (no stop radius set)' : '' }}
        </option>
      </cat-select>
    </cat-field>
    <cal-aggregate-layer-field
      class="mt-2"
      :scenario-params="props.scenarioParams"
      :census-geography-layer-options="props.censusGeographyLayerOptions"
    />
    <cat-field class="mt-2">
      <template #label>
        Shade map by
      </template>
      <cat-select
        v-model="choroplethElement"
      >
        <option
          v-for="option of CHOROPLETH_ELEMENT_OPTIONS"
          :key="option.value"
          :value="option.value"
        >
          {{ option.label }}
        </option>
      </cat-select>
    </cat-field>
    <div class="mt-2">
      <cat-checkbox
        v-model="shadeByDensity"
        :disabled="!shadeByDensityEligible"
      >
        Shade as density ({{ densityUnitLabel(unitSystem) }})
      </cat-checkbox>
    </div>
    <div class="mt-2">
      <cat-checkbox v-model="onlyWithStops">
        Only show geographies with stops
      </cat-checkbox>
    </div>

    <p class="menu-label">
      Overlay
    </p>
    <ul>
      <li>
        <cat-checkbox v-model="showBbox">
          Show geographic filters
        </cat-checkbox>
      </li>
    </ul>
    <p class="menu-label">
      Display Options
    </p>
    <ul>
      <li>
        <cat-checkbox v-model="showFiltered">
          Show filtered routes/stops
        </cat-checkbox>
      </li>
    </ul>
  </aside>
</template>

<script setup lang="ts">
import {
  AGG_CLIP_MODE_OPTIONS,
  baseMapStyles,
  CHOROPLETH_ELEMENT_OPTIONS,
  densityUnitLabel,
  isElementDensityEligible,
} from '~~/src/core'
import type { ScenarioParams } from '~/composables/scenarioParams'

const props = defineProps<{
  scenarioParams: ScenarioParams
  censusGeographyLayerOptions?: { label: string, value: string }[]
}>()

const {
  choroplethElement,
  shadeByDensity,
  onlyWithStops,
  hideUnmarked,
  baseMap,
  unitSystem,
  showBbox,
} = props.scenarioParams.display
const { showAggAreas, aggClipMode, stopBufferRadius } = props.scenarioParams.fetchSettings

const shadeByDensityEligible = computed(() => isElementDensityEligible(choroplethElement.value))

const showFiltered = computed({
  get: () => !hideUnmarked.value,
  set: (v: boolean) => { hideUnmarked.value = !v }
})
</script>
