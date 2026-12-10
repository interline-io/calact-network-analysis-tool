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
        Shade as density (per km²)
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
    <p class="menu-label">
      <cat-tooltip text="The same route can be published in more than one feed. A copy is hidden when another feed's copy, sharing its route Onestop ID, runs the same trips or more; it then leaves every report, count, map layer and export, and the WSDOT reports run afterwards. Copies that run different trips stay.">
        Duplicate routes
        <cat-icon icon="information" />
      </cat-tooltip>
    </p>
    <cat-field>
      <cat-checkbox
        v-model="collapseDuplicateRoutes"
        label="Hide copies of routes kept from another feed"
      />
    </cat-field>
    <cal-duplicate-routes-list
      v-if="collapseDuplicateRoutes && collapsedRoutes.length > 0"
      :routes="collapsedRoutes"
      class="mb-4"
    />
    <p v-else-if="collapseDuplicateRoutes && detectionAvailable" class="is-size-7 mb-4">
      None found
    </p>
  </aside>
</template>

<script setup lang="ts">
import {
  AGG_CLIP_MODE_OPTIONS,
  baseMapStyles,
  CHOROPLETH_ELEMENT_OPTIONS,
  isElementDensityEligible,
} from '~~/src/core'
import type { ScenarioFilterResult } from '~~/src/scenario'
import type { ScenarioParams } from '~/composables/scenarioParams'

const props = defineProps<{
  scenarioParams: ScenarioParams
  scenarioFilterResult?: ScenarioFilterResult
  censusGeographyLayerOptions?: { label: string, value: string }[]
}>()

const {
  showAggAreas,
  aggClipMode,
  choroplethElement,
  shadeByDensity,
  onlyWithStops,
  hideUnmarked,
  baseMap,
  showBbox,
} = props.scenarioParams.display
const { stopBufferRadius } = props.scenarioParams.inputs
const { collapseDuplicateRoutes } = props.scenarioParams.filters

const collapsedRoutes = computed(() => props.scenarioFilterResult?.collapsedRoutes ?? [])

// Whether the similar-routes phase has run, so that finding none means none.
const detectionAvailable = computed(() => props.scenarioFilterResult?.duplicateDetectionAvailable ?? false)

const shadeByDensityEligible = computed(() => isElementDensityEligible(choroplethElement.value))

const showFiltered = computed({
  get: () => !hideUnmarked.value,
  set: (v: boolean) => { hideUnmarked.value = !v }
})
</script>
