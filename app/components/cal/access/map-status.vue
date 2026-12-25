<template>
  <div class="cal-access-map-status">
    <div v-if="loading" class="cal-access-map-cover">
      <cat-loading :active="true" />
      <div class="cal-access-map-cancel">
        <cat-button size="small" @click="$emit('cancel')">
          Cancel
        </cat-button>
      </div>
    </div>
    <div class="cal-access-map-badge">
      <strong>{{ label }}</strong>
      <span v-if="stopName">{{ stopName }}</span>
      <cal-access-status :loading="loading" :error="error" :empty="empty" :cancelled="cancelled" @retry="$emit('retry')" />
    </div>
  </div>
</template>

<script setup lang="ts">
// Over a map of an access comparison: which map it is, and how its analysis
// stands. Kept off the settings below, whose height would change with it. The
// map stays in view and takes the pointer while the analysis runs, so its
// place can be moved again meanwhile.
defineProps<{
  // The map's letter, as its row of settings shows
  label: string
  // The stop its place is at, if it was opened from one
  stopName?: string
  loading: boolean
  error: string | null
  empty: boolean
  cancelled: boolean
}>()

defineEmits<{
  cancel: []
  retry: []
}>()
</script>

<style scoped lang="scss">
// Under the map's buttons and panels
.cal-access-map-status {
  position: absolute;
  inset: 0;
  z-index: 9;
  pointer-events: none;

  :deep(.button) {
    pointer-events: auto;
  }
}

.cal-access-map-cover {
  position: absolute;
  inset: 0;

  :deep(.cat-loading-background) {
    opacity: 0.5;
  }
}

// Below the spinner, over Catenary's cover (z-index 29)
.cal-access-map-cancel {
  position: absolute;
  top: calc(50% + 2.5rem);
  left: 50%;
  transform: translateX(-50%);
  z-index: 30;
}

.cal-access-map-badge {
  position: absolute;
  top: 12px;
  left: 12px;
  z-index: 31;
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 34px;
  // Clear of the Share button
  max-width: calc(100% - 200px);
  padding: 4px 10px;
  background: rgba(255, 255, 255, 0.92);
  border: 1px solid var(--bulma-border);
  border-radius: 4px;
  font-size: 14px;
}
</style>
