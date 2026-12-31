<template>
  <div class="cal-access-compare-row" role="group" :aria-label="`Map ${label}`">
    <strong>{{ label }}</strong>
    <!-- One lock, on both maps' places -->
    <cat-field addons class="cal-access-compare-place">
      <div class="control is-expanded">
        <cal-access-place-field compact :place="params.place" :arrive-by="params.arriveBy" @move="$emit('move', $event)" />
      </div>
      <div class="control">
        <cat-button
          size="small"
          :icon="locked ? 'lock' : 'lock-open-variant'"
          :variant="locked ? 'primary' : undefined"
          :title="locked ? 'Same place on both maps. Unlock to move each on its own.' : 'Lock both maps to A\'s place'"
          v-bind="{ ariaLabel: 'Same place on both maps', ariaPressed: locked }"
          @click="$emit('update:locked', !locked)"
        />
      </div>
    </cat-field>
    <cat-select
      size="small"
      :model-value="params.date"
      v-bind="{ ariaLabel: 'Date' }"
      @update:model-value="$emit('update', { date: String($event) })"
    >
      <option v-for="d of dates" :key="d" :value="d">
        {{ formatServiceDate(d, 'EEE, MMM d') }}
      </option>
    </cat-select>
    <cal-access-time-field :time="params.time" :arrive-by="params.arriveBy" @update="$emit('update', $event)" />
    <cal-access-ride-menu :mode="params.mode" @update="$emit('update', $event)" />
  </div>
</template>

<script setup lang="ts">
// One map's own settings in an access comparison, in a row under that map
import { formatServiceDate, type Point } from '~~/src/core'
import type { IsochroneParams } from '~~/src/tl'

defineProps<{
  // The map's letter, as its label shows
  label: string
  params: IsochroneParams
  // The days to choose from (yyyy-MM-dd)
  dates: string[]
  // Both maps are kept at the same place
  locked: boolean
}>()

defineEmits<{
  'update': [next: Partial<IsochroneParams>]
  'move': [place: Point]
  'update:locked': [locked: boolean]
}>()
</script>

<style scoped lang="scss">
.cal-access-compare-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.cal-access-compare-place {
  flex: 0 1 226px;
  margin-bottom: 0;

  // Catenary nests the row of addons in the field
  :deep(.has-addons) {
    margin-bottom: 0;
  }
}
</style>
