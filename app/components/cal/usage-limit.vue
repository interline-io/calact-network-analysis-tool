<!-- The user's usage limit has been reached: what it is, and whom to ask for a
     higher one. Shown in the loading modal. -->
<template>
  <cat-msg variant="danger" :title="usageLimitTitle(limit)">
    <slot />
    {{ usageLimitText(limit) }}
    <a :href="usageUrl" target="_blank" rel="noopener">View your Transitland API usage<cat-icon icon="open-in-new" size="small" /><span class="is-sr-only"> (opens in a new tab)</span></a>.
    For a higher limit, contact
    <!-- No period after the address, which would be copied with it -->
    <a v-if="contactEmail" :href="`mailto:${contactEmail}`">{{ contactEmail }}</a>
    <template v-else>
      the project managers.
    </template>
  </cat-msg>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { usageLimitText, usageLimitTitle, type UsageLimit } from '~~/src/core'
import { useInterlineAccountUrl } from '~/composables/useInterlineAccount'

defineProps<{ limit: UsageLimit }>()

const usageUrl = useInterlineAccountUrl('usage')

// Empty until known, and when it can't be looked up
const contactEmail = ref('')
onMounted(async () => {
  try {
    contactEmail.value = (await $fetch<{ email: string }>('/api/iwa/limit-contact')).email
  } catch (e) {
    console.warn('[usage-limit] could not look up whom to contact:', e)
  }
})
</script>
