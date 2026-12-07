<template>
  <div class="cal-saved-query-list">
    <p v-if="loading && !queries" class="help">
      <cat-icon icon="loading" size="small" />
      Loading your saved queries...
    </p>
    <p v-else-if="error" class="help is-danger" role="alert">
      Couldn't load your saved queries: {{ error }}
    </p>
    <p v-else-if="queries && queries.length === 0">
      You haven't saved any queries yet. Run a query, then choose Save query from the menu at the bottom of the Filter tab.
    </p>

    <cat-fieldset v-if="queries?.length" :label="props.label" hidden-legend radio-group>
      <ul class="cal-saved-query-options">
        <li v-for="q of queries" :key="q.id">
          <cat-radio v-model="selected" :native-value="q.id">
            <span>
              <strong>{{ isFavorite(q) ? '★ ' : '' }}{{ q.name }}</strong>
              <span class="help is-block">{{ describeSavedQuery(q) }}</span>
            </span>
          </cat-radio>
        </li>
      </ul>
    </cat-fieldset>
  </div>
</template>

<script setup lang="ts">
import { onMounted } from 'vue'
import { describeSavedQuery, isFavorite } from '~~/src/core'
import { useSavedQueries } from '~/composables/useUserAssets'

// Chooses one of the user's saved queries, favorites first. Self-contained
// like the saved-boundary picker: it fetches its own options. The caller acts
// on the chosen query's id.
const props = defineProps<{
  // Names the choice for screen readers, as the panel around it names it
  // on screen
  label: string
}>()

const selected = defineModel<string | null>('selected', { default: null })

const { assets: queries, loading, error, ensureLoaded } = useSavedQueries()
onMounted(() => { void ensureLoaded() })
</script>

<style scoped lang="scss">
.cal-saved-query-options {
  list-style: none;
  margin: 0;
  padding: 0;

  > li + li {
    margin-top: 0.75rem;
  }
}
</style>
