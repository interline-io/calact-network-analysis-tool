<template>
  <div class="cal-access-compare-row" role="group" :aria-label="`Map ${label}`">
    <strong>{{ label }}</strong>
    <cal-access-place-field class="cal-access-compare-place" :place="params.place" :arrive-by="params.arriveBy" @move="$emit('move', $event)" />
    <cat-select
      size="small"
      :model-value="params.date"
      v-bind="{ ariaLabel: 'Date' }"
      @update:model-value="$emit('update', { date: String($event) })"
    >
      <option v-for="d of dates" :key="d" :value="d">
        {{ fmtDate(parseDate(d), 'EEE, MMM d') }}
      </option>
    </cat-select>
    <cal-access-time-field :time="params.time" @update="$emit('update', $event)" />
    <cal-access-ride-menu :mode="params.mode" @update="$emit('update', $event)" />
    <cat-button
      size="small"
      icon="image-filter-center-focus"
      title="Zoom to access extent"
      v-bind="{ ariaLabel: 'Zoom to access extent' }"
      :disabled="!hasArea"
      @click="$emit('zoom')"
    />
    <p class="cal-access-compare-status" aria-live="polite">
      <span v-if="error" class="has-text-danger">Could not run the access analysis: {{ error }}</span>
      <template v-else-if="cancelled">
        Calculation cancelled.
        <cat-button variant="ghost" size="small" @click="$emit('retry')">
          Retry
        </cat-button>
      </template>
      <template v-else-if="loading">
        Calculating…
        <cat-button variant="ghost" size="small" @click="$emit('cancel')">
          Cancel
        </cat-button>
      </template>
      <span v-else-if="empty">Nothing reachable within these settings.</span>
      <span v-else-if="stopName">{{ stopName }}</span>
    </p>
  </div>
</template>

<script setup lang="ts">
// One map's own settings in an access comparison, in a row under that map, and
// how its analysis stands
import { fmtDate, parseDate, type Point } from '~~/src/core'
import type { IsochroneParams } from '~~/src/tl'

defineProps<{
  // The map's letter, as its label shows
  label: string
  params: IsochroneParams
  // The stop its place is at, if it was opened from one
  stopName?: string
  // The days to choose from (yyyy-MM-dd)
  dates: string[]
  // There's an area to zoom to
  hasArea: boolean
  loading: boolean
  error: string | null
  empty: boolean
  cancelled: boolean
}>()

defineEmits<{
  update: [next: Partial<IsochroneParams>]
  move: [place: Point]
  zoom: []
  cancel: []
  retry: []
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
  flex: 0 1 176px;
}

.cal-access-compare-status {
  flex-basis: 100%;
  font-size: 12px;

  &:empty {
    display: none;
  }
}
</style>
