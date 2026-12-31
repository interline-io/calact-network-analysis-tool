<!-- What reaching a usage limit means, and whom to ask for a higher one -->
<template>
  <span>
    {{ usageLimitText(limit) }}
    <a :href="usageUrl" target="_blank" rel="noopener">View your Transitland API usage<cat-icon icon="open-in-new" size="small" /><span class="is-sr-only"> (opens in a new tab)</span></a>.
    For a higher limit, contact
    <!-- No period after the address, which would be copied with it -->
    <a v-if="contactEmail" :href="`mailto:${contactEmail}`">{{ contactEmail }}</a>
    <template v-else>the project managers.</template>
  </span>
</template>

<script setup lang="ts">
import { usageLimitText, type UsageLimit } from '~~/src/core'
import { useInterlineAccountUrl } from '~/composables/useInterlineAccount'
import { useUsageLimit } from '~/composables/useUsageLimit'

defineProps<{ limit: UsageLimit }>()

const { contactEmail } = useUsageLimit()
const usageUrl = useInterlineAccountUrl('usage')
</script>
