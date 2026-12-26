<template>
  <!-- A time left blank shows the one in use again once the field loses
       focus. -->
  <div @focusout="restoreTime">
    <cal-timepicker
      :key="timeKey"
      size="small"
      icon="clock"
      v-bind="{ ariaLabel: arriveBy ? 'Arrive by' : 'Leave at' }"
      :model-value="parseTime(`${time}:00`)"
      @update:model-value="onTime"
    />
  </div>
</template>

<script setup lang="ts">
// The time of day an access analysis leaves or arrives by
import { ref } from 'vue'
import { fmtTime, parseTime } from '~~/src/core'
import type { IsochroneParams } from '~~/src/tl'

defineProps<{ time: string, arriveBy: boolean }>()
const emit = defineEmits<{ update: [next: Partial<IsochroneParams>] }>()

// Undefined while a time is half typed or cleared: wait for the rest, and
// if the field is left that way, show the time in use again.
const timeKey = ref(0)
let timeIncomplete = false
function onTime (d: Date | undefined) {
  timeIncomplete = !d
  if (d) {
    emit('update', { time: fmtTime(d, 'HH:mm') })
  }
}

function restoreTime (e: FocusEvent) {
  const stillInside = (e.currentTarget as HTMLElement).contains(e.relatedTarget as Node | null)
  if (timeIncomplete && !stillInside) {
    timeIncomplete = false
    timeKey.value++
  }
}
</script>
