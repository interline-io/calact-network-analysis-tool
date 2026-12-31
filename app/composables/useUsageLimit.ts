// The usage limit the user has reached, from whichever request was refused
// first: a run's (useScenarioStream) or one of the page's own (apollo.client.ts).

import { ref } from 'vue'
import type { UsageLimit } from '~~/src/core'

const usageLimit = ref<UsageLimit>()
// Whom to ask about it. Empty until known, and when it can't be looked up.
const contactEmail = ref('')
let contactRequest: Promise<void> | undefined

async function loadContact (): Promise<void> {
  try {
    contactEmail.value = (await $fetch<{ email: string }>('/api/iwa/limit-contact')).email
  } catch (e) {
    console.warn('[usage-limit] could not look up whom to contact:', e)
  }
}

export function useUsageLimit () {
  function reportUsageLimit (limit: UsageLimit): void {
    usageLimit.value = limit
    if (!contactEmail.value) {
      contactRequest ??= loadContact().finally(() => {
        contactRequest = undefined
      })
    }
  }

  function dismissUsageLimit (): void {
    usageLimit.value = undefined
  }

  return { usageLimit, contactEmail, reportUsageLimit, dismissUsageLimit }
}
