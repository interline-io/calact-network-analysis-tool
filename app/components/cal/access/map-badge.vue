<template>
  <div class="cal-access-map-badge" role="status">
    <strong>{{ label }}</strong>
    <span v-if="error" class="has-text-danger">Could not run the access analysis: {{ error }}</span>
    <template v-else-if="cancelled">
      <span>Calculation cancelled.</span>
      <cat-button variant="ghost" size="small" @click="$emit('retry')">
        Retry
      </cat-button>
    </template>
    <template v-else-if="loading">
      <cat-icon icon="loading" size="small" class="cal-access-map-badge-spinner" />
      <span>Calculating…</span>
      <cat-button variant="ghost" size="small" @click="$emit('cancel')">
        Cancel
      </cat-button>
    </template>
    <span v-else-if="empty">Nothing reachable within these settings.</span>
    <span v-else-if="stopName">{{ stopName }}</span>
  </div>
</template>

<script setup lang="ts">
// Over a corner of each map of an access comparison: which map it is, and how
// its analysis stands. Kept off the settings below, whose height would change
// with it.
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
.cal-access-map-badge {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 34px;
  // Clear of the Share button
  max-width: calc(100% - 200px);
  font-size: 14px;

  // The page lets clicks through a map's labels
  .button {
    pointer-events: auto;
  }
}

.cal-access-map-badge-spinner {
  animation: cal-access-spin 1s linear infinite;
}

@keyframes cal-access-spin {
  to {
    transform: rotate(360deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .cal-access-map-badge-spinner {
    animation: none;
  }
}
</style>
