<template>
  <div role="group" aria-label="Direction">
    <cat-field addons>
      <div v-for="d of directions" :key="d.label" class="control">
        <!-- Toggle buttons bind ariaPressed and ariaLabel in an object: vue-tsc
             reads the hyphenated attributes lint asks for as native ones. -->
        <cat-button
          size="small"
          :variant="arriveBy === d.arriveBy ? 'primary' : undefined"
          v-bind="{ ariaPressed: arriveBy === d.arriveBy }"
          @click="$emit('update', { arriveBy: d.arriveBy })"
        >
          {{ d.label }}
        </cat-button>
      </div>
    </cat-field>
  </div>
</template>

<script setup lang="ts">
// Whether an access analysis leaves from its place or arrives at it
import type { IsochroneParams } from '~~/src/tl'

defineProps<{ arriveBy: boolean }>()
defineEmits<{ update: [next: Partial<IsochroneParams>] }>()

const directions = [
  { label: 'Leaving from', arriveBy: false },
  { label: 'Arriving at', arriveBy: true },
]
</script>
