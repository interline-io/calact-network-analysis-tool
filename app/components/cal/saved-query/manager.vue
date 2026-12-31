<template>
  <cal-user-asset-manager
    route="queries"
    singular="query"
    plural="queries"
    empty-text="You haven't saved any queries yet. On the Transit Network Explorer, run a query, then choose Save query from the menu at the bottom of the Filter tab."
    delete-note="A saved boundary the query uses stays in your profile."
    :describe="describe"
    :open-query="openQuery"
  />
</template>

<script setup lang="ts">
import { describeSavedQuery, type SavedQuery } from '~~/src/core'
import CalUserAssetManager from '~/components/cal/user-asset/manager.vue'
import { useSavedQueries } from '~/composables/useUserAssets'

// The user's saved queries, to star, rename, load or delete
const { get } = useSavedQueries()

function describe (q: SavedQuery): string {
  return describeSavedQuery(q)
}

// A saved query opens as the URL query it saved
async function openQuery (q: SavedQuery) {
  return (await get(q.id)).content.query
}
</script>
