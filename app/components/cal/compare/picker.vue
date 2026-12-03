<template>
  <cat-modal
    :model-value="open"
    title="Compare with another query"
    @update:model-value="emit('update:open', $event)"
  >
    <form @submit.prevent="compareLink">
      <cat-field label="Link to another query">
        <cat-input
          v-model="link"
          expanded
          v-bind="{ ariaLabel: 'Link to another query' }"
        />
      </cat-field>
      <p class="help">
        Run the other query in a second tab, then paste that tab's address.
      </p>
      <p v-if="linkError" class="help is-danger" role="alert">
        {{ linkError }}
      </p>
      <cat-button class="mt-2" variant="primary" :disabled="!link.trim()" @click="compareLink">
        Compare
      </cat-button>
    </form>
  </cat-modal>
</template>

<script setup lang="ts">
import { ref } from 'vue'

// Picks a query from a pasted link, to load beside the current one.
defineProps<{
  open: boolean
}>()

const emit = defineEmits<{
  'update:open': [open: boolean]
  'load': [query: Record<string, string | string[]>]
}>()

const link = ref('')
const linkError = ref('')

function compareLink () {
  const result = linkQuery(link.value)
  if ('error' in result) {
    linkError.value = result.error
    return
  }
  linkError.value = ''
  emit('load', result.query)
}

// The query in a pasted link, or why it has none
function linkQuery (text: string): { query: Record<string, string | string[]> } | { error: string } {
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
  const query: Record<string, string | string[]> = {}
  for (const key of new Set(url.searchParams.keys())) {
    const values = url.searchParams.getAll(key)
    query[key] = values.length === 1 ? values[0]! : values
  }
  if (Object.keys(query).length === 0) {
    return { error: 'That link carries no query. Run a query in the other tab first, then copy its address.' }
  }
  return { query }
}
</script>
