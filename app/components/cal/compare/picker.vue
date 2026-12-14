<template>
  <cat-modal v-model="open" title="Compare with another query">
    <section v-if="access?.list && access?.download" class="mb-5">
      <h3 class="label">
        Compare with a saved query
      </h3>
      <cal-saved-query-list v-model:selected="savedQueryId" label="Saved queries" />
      <p v-if="savedError" class="has-text-danger" role="alert">
        {{ savedError }}
      </p>
      <cat-button
        class="mt-2"
        variant="primary"
        :disabled="!savedQueryId"
        :loading="savedLoading"
        v-bind="{ ariaLabel: 'Compare with the chosen saved query' }"
        @click="compareSaved"
      >
        Compare
      </cat-button>
    </section>

    <form @submit.prevent="compareLink">
      <cat-field label="Link to another query">
        <cat-input
          v-model="link"
          expanded
          v-bind="{ ariaLabel: 'Link to another query' }"
        />
      </cat-field>
      <p>
        Run the other query in a second tab, then paste that tab's address.
      </p>
      <p v-if="linkError" class="has-text-danger" role="alert">
        {{ linkError }}
      </p>
      <cat-button
        class="mt-2"
        variant="primary"
        type="submit"
        :disabled="!link.trim()"
        v-bind="{ ariaLabel: 'Compare with the linked query' }"
      >
        Compare
      </cat-button>
    </form>
  </cat-modal>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import type { LocationQuery } from 'vue-router'
import { useRouter } from '#imports'
import CalSavedQueryList from '~/components/cal/saved-query/list.vue'
import { iwaErrorMessage, useSavedQueries } from '~/composables/useUserAssets'

// Picks a query to load beside the current one: one of the user's saved
// queries, or a link to one.
const open = defineModel<boolean>('open', { required: true })

const emit = defineEmits<{
  // The chosen query, and its label
  load: [name: string, query: LocationQuery]
}>()

// Saved queries show only for a plan that can open them
const { access, get } = useSavedQueries()
const savedQueryId = ref<string | null>(null)
const savedLoading = ref(false)
const savedError = ref('')

// Counts saved-query fetches. Closing the picker, or starting another fetch,
// drops a fetch still running, so a slow one can't replace a later choice.
let fetches = 0
watch(open, () => {
  fetches++
  savedLoading.value = false
  savedError.value = ''
})

async function compareSaved () {
  const id = savedQueryId.value
  if (!id) {
    return
  }
  const request = ++fetches
  savedLoading.value = true
  savedError.value = ''
  const result = await get(id).then(
    saved => ({ saved }),
    (e: unknown) => ({ error: iwaErrorMessage(e) }),
  )
  if (request !== fetches) {
    return
  }
  savedLoading.value = false
  if ('error' in result) {
    savedError.value = `Couldn't load the saved query: ${result.error}`
    return
  }
  emit('load', result.saved.name, result.saved.content.query)
}

const router = useRouter()
const link = ref('')
const linkError = ref('')

function compareLink () {
  const result = linkQuery(link.value)
  if ('error' in result) {
    linkError.value = result.error
    return
  }
  linkError.value = ''
  emit('load', 'Linked query', result.query)
}

// The query in a pasted link, or why it has none
function linkQuery (text: string): { query: LocationQuery } | { error: string } {
  let url: URL
  try {
    url = new URL(text.trim())
  } catch {
    return { error: 'That isn\'t a link. Copy the address of a Transit Network Explorer tab.' }
  }
  // Matched on path alone, so a link from another deployment works too
  const route = router.resolve(url.pathname + url.search)
  if (route.name !== 'tne') {
    return { error: 'That link goes to another page. Copy the address of a Transit Network Explorer tab.' }
  }
  if (Object.keys(route.query).length === 0) {
    return { error: 'That link carries no query. Run a query in the other tab first, then copy its address.' }
  }
  return { query: route.query }
}
</script>
