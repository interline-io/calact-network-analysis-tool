<template>
  <cat-modal v-model="open" title="Compare with another query">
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
      <cat-button class="mt-2" variant="primary" type="submit" :disabled="!link.trim()">
        Compare
      </cat-button>
    </form>
  </cat-modal>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import type { LocationQuery } from 'vue-router'
import { useRouter } from '#imports'

// Picks a query from a pasted link, to load beside the current one.
const open = defineModel<boolean>('open', { required: true })

const emit = defineEmits<{
  load: [query: LocationQuery]
}>()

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
  emit('load', result.query)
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
