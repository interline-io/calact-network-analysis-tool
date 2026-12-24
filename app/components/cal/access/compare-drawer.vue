<template>
  <div ref="rootEl" class="cal-access-compare-drawer">
    <cat-field label="Place" label-size="small">
      <cat-checkbox :model-value="linked" @update:model-value="$emit('update:linked', !!$event)">
        Same on both maps
      </cat-checkbox>
    </cat-field>
    <cat-field label="Direction" label-size="small">
      <cal-access-direction-field :arrive-by="params.arriveBy" @update="$emit('update', $event)" />
    </cat-field>
    <cal-access-cutoffs-field :cutoffs="params.cutoffs" @update="$emit('update', $event)" />
    <cal-access-max-walk-field :max-walk="params.maxWalk" :unit-system="unitSystem" @update="$emit('update', $event)" />
    <div class="cal-access-compare-drawer-end">
      <cat-button @click="$emit('end')">
        End comparison
      </cat-button>
    </div>
  </div>
</template>

<script setup lang="ts">
// The settings both maps of an access comparison share, and the button that
// ends the comparison
import { ref } from 'vue'
import type { UnitSystem } from '~~/src/core'
import type { IsochroneParams } from '~~/src/tl'
import { usePublishedHeight } from '~/composables/usePublishedHeight'

defineProps<{
  params: IsochroneParams
  linked: boolean
  unitSystem: UnitSystem
}>()

defineEmits<{
  'update': [next: Partial<IsochroneParams>]
  'update:linked': [linked: boolean]
  'end': []
}>()

// The maps take the height the drawer leaves them
const rootEl = ref<HTMLElement | null>(null)
usePublishedHeight(rootEl, '--cal-compare-drawer-height')
</script>

<style scoped lang="scss">
.cal-access-compare-drawer {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 0.75rem 2rem;
  padding: 1rem 1.5rem;
  background: var(--bulma-scheme-main);
  border-top: 1px solid var(--bulma-border);

  :deep(.field) {
    margin-bottom: 0;
  }
}

.cal-access-compare-drawer-end {
  margin-left: auto;
  align-self: center;
}
</style>
