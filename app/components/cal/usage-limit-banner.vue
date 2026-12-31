<!-- Shown on every page once a request is refused by the user's usage limit -->
<template>
  <div v-if="usageLimit" ref="rootEl" role="alert">
    <cat-notification
      class="cal-usage-limit-banner"
      variant="danger"
      light
      closeable
      v-bind="{ ariaCloseLabel: 'Dismiss usage limit notice' }"
      @close="dismissUsageLimit"
    >
      <strong>{{ usageLimitTitle(usageLimit) }}.</strong>{{ ' ' }}
      <cal-usage-limit-message :limit="usageLimit" />
    </cat-notification>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { usageLimitTitle } from '~~/src/core'
import { usePublishedHeight } from '~/composables/usePublishedHeight'
import { useUsageLimit } from '~/composables/useUsageLimit'

const { usageLimit, dismissUsageLimit } = useUsageLimit()

// Subtracted from the full-height layouts, as the build banner's height is
const rootEl = ref<HTMLElement | null>(null)
usePublishedHeight(rootEl, '--cal-usage-limit-banner-height')
</script>

<style scoped lang="scss">
.cal-usage-limit-banner {
  margin: 0;
  border-radius: 0;
  padding: 0.5rem 2.75rem 0.5rem 1rem;
}
</style>
