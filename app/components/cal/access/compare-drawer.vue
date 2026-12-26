<template>
  <div ref="rootEl" class="cal-access-compare-drawer">
    <!-- Each map's own settings, under that map -->
    <div class="cal-access-compare-maps">
      <slot />
    </div>
    <div class="cal-access-compare-shared">
      <cat-field label="Direction" label-size="small">
        <cal-access-direction-field :arrive-by="params.arriveBy" @update="$emit('update', $event)" />
      </cat-field>
      <cal-access-cutoffs-field :cutoffs="params.cutoffs" @update="$emit('update', $event)" />
      <cal-access-max-walk-field :max-walk="params.maxWalk" :unit-system="unitSystem" @update="$emit('update', $event)" />
      <div class="buttons cal-access-compare-drawer-end">
        <cat-button icon-left="image-filter-center-focus" :disabled="!canZoom" @click="$emit('zoom')">
          Zoom to both areas
        </cat-button>
        <cat-button @click="$emit('end')">
          Exit comparison
        </cat-button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
// The settings of an access comparison: a row for each map, in the slot, then
// those both maps share, and the button that ends the comparison
import { ref } from 'vue'
import type { UnitSystem } from '~~/src/core'
import type { IsochroneParams } from '~~/src/tl'
import { usePublishedHeight } from '~/composables/usePublishedHeight'

defineProps<{
  params: IsochroneParams
  // The areas are in, and there's one to zoom to
  canZoom: boolean
  unitSystem: UnitSystem
}>()

defineEmits<{
  update: [next: Partial<IsochroneParams>]
  zoom: []
  end: []
}>()

// The maps take the height the drawer leaves them
const rootEl = ref<HTMLElement | null>(null)
usePublishedHeight(rootEl, '--cal-compare-drawer-height')
</script>

<style scoped lang="scss">
.cal-access-compare-drawer {
  background: var(--bulma-scheme-main);
  border-top: 1px solid var(--bulma-border);
}

.cal-access-compare-maps {
  // As the maps above divide their width, so the lines between them meet
  display: flex;

  > :deep(*) {
    flex: 1 1 0;
    min-width: 0;
    padding: 0.5rem;
  }

  > :deep(* + *) {
    border-left: 2px solid var(--bulma-border);
  }
}

.cal-access-compare-shared {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 0.75rem 2rem;
  padding: 0.75rem 1rem;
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
