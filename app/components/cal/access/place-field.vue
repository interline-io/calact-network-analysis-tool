<template>
  <!-- Typed, pasted or copied; the icon is the marker's shape. -->
  <cat-input
    size="small"
    :model-value="placeText"
    :model-modifiers="{ lazy: true, trim: true }"
    :icon="arriveBy ? 'flag-checkered' : 'circle'"
    :icon-right="compact ? undefined : 'content-copy'"
    :icon-right-clickable="!compact"
    icon-right-aria-label="Copy coordinates"
    :variant="placeInvalid ? 'danger' : undefined"
    v-bind="{ ariaLabel: 'Latitude, longitude' }"
    @update:model-value="onPlace"
    @icon-right-click="copyPlace"
  />
</template>

<script setup lang="ts">
// An access analysis's place, as coordinates to type, paste or copy
import { computed, ref, watch } from 'vue'
import type { Point } from '~~/src/core'
import { formatIsochronePlace, parseIsochronePlace } from '~~/src/tl'

const props = defineProps<{
  place: Point
  arriveBy: boolean
  // No copy button, where there's little room
  compact?: boolean
}>()

// The place was typed in
const emit = defineEmits<{ move: [place: Point] }>()

// As the URL holds it, so a copy pastes into either.
const placeText = computed(() => formatIsochronePlace(props.place))

// Typed coordinates that don't parse stay in the box, flagged, until fixed.
const placeInvalid = ref(false)
// By value: params are rebuilt on any URL change, the place with them.
watch(placeText, () => {
  placeInvalid.value = false
})

function onPlace (text: string | number) {
  const place = parseIsochronePlace(String(text).replace(/\s+/g, ''))
  placeInvalid.value = !place
  if (place) {
    emit('move', place)
  }
}

async function copyPlace () {
  try {
    await navigator.clipboard.writeText(placeText.value)
    useToastNotification().showToast('Copied to clipboard')
  } catch (err) {
    console.warn('clipboard write failed', err)
  }
}
</script>
