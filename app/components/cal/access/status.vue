<template>
  <span class="cal-access-status" aria-live="polite">
    <span v-if="error" class="has-text-danger">Could not run the access analysis: {{ error }}</span>
    <template v-else-if="empty">Nothing reachable within these settings.</template>
    <template v-else-if="cancelled">
      Calculation cancelled.
      <cat-button variant="ghost" size="small" @click="$emit('retry')">
        Retry
      </cat-button>
    </template>
    <!-- Seen as a spinner -->
    <span v-else-if="loading" class="is-sr-only">Running the access analysis…</span>
  </span>
</template>

<script setup lang="ts">
// How an access analysis stands, in words; empty while there's nothing to say
defineProps<{
  loading: boolean
  error: string | null
  empty: boolean
  // The last request was cancelled before it answered
  cancelled: boolean
}>()

defineEmits<{ retry: [] }>()
</script>

<style scoped lang="scss">
.cal-access-status {
  display: flex;
  align-items: center;
  font-size: 12px;

  &:empty {
    display: none;
  }
}
</style>
