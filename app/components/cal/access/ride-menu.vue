<template>
  <cat-dropdown
    :model-value="chosen"
    selectable
    multiple
    inline
    position="top-left"
    @update:model-value="onChoose"
  >
    <template #trigger="{ triggerAttrs }">
      <cat-button size="small" icon-right="menu-down" v-bind="{ ...triggerAttrs, ariaLabel: `Ride: ${label}` }">
        {{ label }}
      </cat-button>
    </template>
    <cat-dropdown-item :value="WALK">
      Walk only
    </cat-dropdown-item>
    <cat-dropdown-item v-for="rt of ISOCHRONE_ROUTE_TYPES" :key="rt" :value="rt">
      {{ routeTypeNames.get(rt) }}
    </cat-dropdown-item>
  </cat-dropdown>
</template>

<script setup lang="ts">
// How an access analysis rides, in one button: walking alone, or transit of
// the route types chosen
import { computed } from 'vue'
import { routeTypeNames, type RouteType } from '~~/src/core'
import { ISOCHRONE_ROUTE_TYPES, type IsochroneMode, type IsochroneParams } from '~~/src/tl'

const props = defineProps<{ mode: IsochroneMode }>()
const emit = defineEmits<{ update: [next: Partial<IsochroneParams>] }>()

const WALK = 'walk'

const chosen = computed((): (RouteType | typeof WALK)[] =>
  props.mode.walkOnly ? [WALK] : [...(props.mode.routeTypes ?? ISOCHRONE_ROUTE_TYPES)])

const label = computed((): string => {
  if (props.mode.walkOnly) {
    return 'Walk only'
  }
  const types = props.mode.routeTypes ?? ISOCHRONE_ROUTE_TYPES
  if (types.length === ISOCHRONE_ROUTE_TYPES.length) {
    return 'All transit'
  }
  return types.length === 1 ? routeTypeNames.get(types[0]!) ?? '' : `${types.length} transit types`
})

// Walking alone and the route types rule each other out: the one just chosen
// stands. Something is always chosen.
function onChoose (next: (RouteType | typeof WALK)[]) {
  if (next.includes(WALK) && !props.mode.walkOnly) {
    emit('update', { mode: { walkOnly: true } })
    return
  }
  const routeTypes = next.filter((v): v is RouteType => v !== WALK)
  if (routeTypes.length > 0) {
    emit('update', { mode: { walkOnly: false, routeTypes } })
  }
}
</script>
