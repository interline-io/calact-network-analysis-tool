<template>
  <div v-if="loading" class="cal-access-map-loading">
    <cat-loading :active="true" />
    <div class="cal-access-map-loading-cancel">
      <cat-button size="small" @click="$emit('cancel')">
        Cancel
      </cat-button>
    </div>
  </div>
</template>

<script setup lang="ts">
// Over a map of an access comparison while its analysis runs. The map stays in
// view and takes the pointer, so its place can be moved again meanwhile.
defineProps<{ loading: boolean }>()
defineEmits<{ cancel: [] }>()
</script>

<style scoped lang="scss">
// Under the map's labels, buttons and panels
.cal-access-map-loading {
  position: absolute;
  inset: 0;
  z-index: 8;
  pointer-events: none;

  :deep(.cat-loading-background) {
    opacity: 0.5;
  }
}

// Below the spinner, over Catenary's cover (z-index 29)
.cal-access-map-loading-cancel {
  position: absolute;
  top: calc(50% + 2.5rem);
  left: 50%;
  transform: translateX(-50%);
  z-index: 30;
  pointer-events: auto;
}
</style>
