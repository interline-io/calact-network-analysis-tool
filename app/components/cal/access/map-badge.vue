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
    <!-- Shown by the spinner over the map -->
    <span v-else-if="loading" class="is-sr-only">Calculating…</span>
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
</style>
