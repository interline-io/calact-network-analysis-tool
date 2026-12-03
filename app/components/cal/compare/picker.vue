<template>
  <cat-modal
    :model-value="open"
    title="Compare with another query"
    @update:model-value="emit('update:open', $event)"
  >
    <section v-if="access?.list" class="mb-5">
      <h3 class="label">
        Compare with a saved query
      </h3>
      <cal-saved-query-list v-model:selected="savedQueryId" label="Saved queries" />
      <cat-button
        class="mt-2"
        variant="primary"
        :disabled="!savedQueryId"
        v-bind="{ ariaLabel: 'Compare with the chosen saved query' }"
        @click="savedQueryId && emit('compareSaved', savedQueryId)"
      >
        Compare
      </cat-button>
    </section>

    <form @submit.prevent="compareLink">
      <cat-field label="Or paste a link to another query">
        <cat-input
          v-model="link"
          expanded
          v-bind="{ ariaLabel: 'Link to another query' }"
        />
      </cat-field>
      <p class="help">
        Set up another query in a new browse tab, and then copy that tab's full address.
      </p>
      <p v-if="linkError" class="help is-danger" role="alert">
        {{ linkError }}
      </p>
      <cat-button
        class="mt-2"
        variant="primary"
        :disabled="!link.trim()"
        v-bind="{ ariaLabel: 'Compare with the linked query' }"
        @click="compareLink"
      >
        Compare
      </cat-button>
    </form>
  </cat-modal>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import CalSavedQueryList from '~/components/cal/saved-query/list.vue'
import { pickScenarioQuery } from '~/composables/scenarioParams'
import { useSavedQueries } from '~/composables/useSavedQueries'

// Picks a query to load beside the current one: one of the user's saved
// queries, or a link to one.
defineProps<{
  open: boolean
}>()

const emit = defineEmits<{
  'update:open': [open: boolean]
  // A saved query, by id, for the page to load and compare
  'compareSaved': [id: string]
  // A pasted link's query
  'load': [comparison: { name: string, query: Record<string, string> }]
}>()

// Saved queries show only for an account whose plan keeps them
const { access } = useSavedQueries()
const savedQueryId = ref<string | null>(null)

const link = ref('')
const linkError = ref('')

function compareLink () {
  const result = linkQuery(link.value)
  if ('error' in result) {
    linkError.value = result.error
    return
  }
  linkError.value = ''
  emit('load', { name: 'Linked query', query: result.query })
}

// The query in a pasted link, or why it has none
function linkQuery (text: string): { query: Record<string, string> } | { error: string } {
  let url: URL
  try {
    url = new URL(text.trim())
  } catch {
    return { error: 'That isn\'t a link. Copy the address of a Transit Network Explorer tab.' }
  }
  // Any host, so a link from another deployment works too
  if (url.pathname.replace(/\/+$/, '') !== '/tne') {
    return { error: 'That link goes to another page. Copy the address of a Transit Network Explorer tab.' }
  }
  const params: Record<string, string | string[]> = {}
  for (const key of new Set(url.searchParams.keys())) {
    const values = url.searchParams.getAll(key)
    params[key] = values.length === 1 ? values[0]! : values
  }
  const query = pickScenarioQuery(params)
  if (Object.keys(query).length === 0) {
    return { error: 'That link carries no query. Run a query in the other tab first, then copy its address.' }
  }
  return { query }
}
</script>
