<template>
  <cat-field label-size="small">
    <template #label>
      Max walk
      <cat-tooltip text="The farthest walk to the first stop, or from the last." position="left">
        <i class="mdi mdi-information-outline" />
      </cat-tooltip>
    </template>
    <cat-select
      size="small"
      :model-value="String(maxWalk)"
      @update:model-value="$emit('update', { maxWalk: Number($event) })"
    >
      <option v-for="m of choices" :key="m" :value="String(m)">
        {{ formatDistance(m) }}
      </option>
    </cat-select>
  </cat-field>
</template>

<script setup lang="ts">
// An access analysis's farthest walk to or from a stop
import { computed } from 'vue'
import type { UnitSystem } from '~~/src/core'
import { ISOCHRONE_MAX_WALK_CHOICES, type IsochroneParams } from '~~/src/tl'

const props = defineProps<{
  maxWalk: number
  unitSystem: UnitSystem
}>()
defineEmits<{ update: [next: Partial<IsochroneParams>] }>()

const choices = computed(() => [...new Set([...ISOCHRONE_MAX_WALK_CHOICES, props.maxWalk])].sort((a, b) => a - b))

function formatDistance (m: number): string {
  if (props.unitSystem === 'us') {
    return `${(m / 1609.344).toLocaleString(undefined, { maximumFractionDigits: 2 })} mi`
  }
  return m >= 1000 ? `${(m / 1000).toLocaleString(undefined, { maximumFractionDigits: 1 })} km` : `${m} m`
}
</script>
