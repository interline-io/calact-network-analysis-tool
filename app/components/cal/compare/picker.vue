<template>
  <cat-modal v-model="open" title="Compare with another query">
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
import { ref } from 'vue'
import { useRouter } from '#imports'
import CalSavedQueryList from '~/components/cal/saved-query/list.vue'
import { pickScenarioQuery } from '~/composables/scenarioParams'
import { useSavedQueries } from '~/composables/useSavedQueries'

// Picks a query to load beside the current one: one of the user's saved
// queries, or a link to one.
const open = defineModel<boolean>('open', { required: true })

const emit = defineEmits<{
  // A saved query, by id, for the page to load and compare
  compareSaved: [id: string]
  // A pasted link's query
  load: [comparison: { name: string, query: Record<string, string> }]
}>()

// Saved queries show only for an account whose plan keeps them
const { access } = useSavedQueries()
const savedQueryId = ref<string | null>(null)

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
  // Matched on path alone, so a link from another deployment works too
  const route = router.resolve(url.pathname + url.search)
  if (route.name !== 'tne') {
    return { error: 'That link goes to another page. Copy the address of a Transit Network Explorer tab.' }
  }
  const query = pickScenarioQuery(route.query)
  if (Object.keys(query).length === 0) {
    return { error: 'That link carries no query. Run a query in the other tab first, then copy its address.' }
  }
  return { query }
}
</script>
