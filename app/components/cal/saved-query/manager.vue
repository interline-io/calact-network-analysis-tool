<template>
  <div class="cal-saved-query-manager">
    <p v-if="loading && !queries" class="help">
      <cat-icon icon="loading" size="small" />
      Loading your saved queries...
    </p>
    <p v-else-if="error" class="help is-danger" role="alert">
      Couldn't load your saved queries: {{ error }}
    </p>
    <p v-else-if="queries && queries.length === 0" class="notification">
      You haven't saved any queries yet. On the Transit Network Explorer, run a query, then choose Save query from the menu at the bottom of the Filter tab.
    </p>

    <table v-if="queries?.length" class="table is-fullwidth">
      <caption class="is-sr-only">
        Saved queries, favorites first
      </caption>
      <tbody>
        <tr v-for="q of queries" :key="q.id">
          <td>
            <cat-button
              variant="ghost"
              :icon-left="isFavorite(q) ? 'star' : 'star-outline'"
              :disabled="!access?.update || busy.has(q.id)"
              :title="isFavorite(q) ? 'Favorite: listed first' : 'Add to favorites'"
              v-bind="{ ariaPressed: isFavorite(q), ariaLabel: isFavorite(q) ? `Remove ${q.name} from favorites` : `Add ${q.name} to favorites` }"
              @click="toggleFavorite(q)"
            />
          </td>
          <td>
            <form v-if="renaming === q.id" class="field is-grouped" @submit.prevent="saveRename(q)">
              <cat-input ref="renameInputs" v-model="renameText" :maxlength="200" v-bind="{ ariaLabel: `New name for ${q.name}` }" />
              <cat-button variant="primary" :loading="busy.has(q.id)" @click="saveRename(q)">
                Save
              </cat-button>
              <cat-button @click="renaming = ''">
                Cancel
              </cat-button>
            </form>
            <template v-else>
              <strong>{{ q.name }}</strong>
              <p class="help">
                {{ describe(q) }}
              </p>
            </template>
          </td>
          <td>
            <div class="field is-grouped is-grouped-right">
              <cat-button v-if="access?.download" :loading="busy.has(q.id)" @click="loadQuery(q)">
                Load
              </cat-button>
              <cat-button v-if="access?.update" @click="startRename(q)">
                Rename
              </cat-button>
              <cat-button v-if="access?.delete" variant="danger" outlined @click="deleting = q">
                Delete
              </cat-button>
            </div>
          </td>
        </tr>
      </tbody>
    </table>
    <p v-if="actionError" class="help is-danger" role="alert">
      {{ actionError }}
    </p>
    <p v-if="queries" class="help">
      Saved queries are kept in your Interline account. You can also delete them, along with anything else you've stored, on
      <a :href="manageUrl" target="_blank" rel="noopener">your account's Assets page<cat-icon icon="open-in-new" size="small" /><span class="is-sr-only"> (opens in a new tab)</span></a>.
    </p>

    <cat-modal
      :model-value="!!deleting"
      title="Delete saved query"
      size="small"
      @update:model-value="deleting = $event ? deleting : null"
    >
      <p>Delete "{{ deleting?.name }}" from your profile? This can't be undone. A saved boundary the query uses stays in your profile.</p>
      <template #footer>
        <div class="buttons">
          <cat-button variant="danger" :loading="!!deleting && busy.has(deleting.id)" @click="confirmDelete">
            Delete
          </cat-button>
          <cat-button @click="deleting = null">
            Cancel
          </cat-button>
        </div>
      </template>
    </cat-modal>
  </div>
</template>

<script setup lang="ts">
import { nextTick, onMounted, reactive, ref } from 'vue'
import { describeSavedQuery, fmtDate, isFavorite, type SavedQuery } from '~~/src/core'
import { useInterlineAccountUrl } from '~/composables/useInterlineAccount'
import { useSavedQueries } from '~/composables/useSavedQueries'
import { useUploadedGeography } from '~/composables/useUploadedGeography'
import { iwaErrorMessage } from '~/composables/useUserAssetAccess'

// The user's saved queries, to star, rename, load or delete. Self-contained:
// it reads and writes them itself.

const { access, queries, loading, error, ensureLoaded, get, rename, setFavorite, remove } = useSavedQueries()
onMounted(() => { void ensureLoaded() })

// The Assets tab of the user's Interline account, which lists everything
// they've stored
const manageUrl = useInterlineAccountUrl('assets')

const busy = reactive(new Set<string>())
const actionError = ref('')

async function act (q: SavedQuery, what: string, fn: () => Promise<unknown>) {
  busy.add(q.id)
  actionError.value = ''
  try {
    await fn()
  } catch (e) {
    actionError.value = `Couldn't ${what} "${q.name}": ${iwaErrorMessage(e)}`
  } finally {
    busy.delete(q.id)
  }
}

function describe (q: SavedQuery): string {
  return [describeSavedQuery(q), `saved ${fmtDate(new Date(q.created_at), 'MMM d, yyyy')}`].filter(Boolean).join(' · ')
}

function toggleFavorite (q: SavedQuery) {
  void act(q, 'star', () => setFavorite(q, !isFavorite(q)))
}

const renaming = ref('')
const renameText = ref('')
// The rename field, once it shows: one row renames at a time
const renameInputs = ref<{ select: () => void }[]>([])
function startRename (q: SavedQuery) {
  renaming.value = q.id
  renameText.value = q.name
  // Ready to type the new name
  void nextTick(() => renameInputs.value[0]?.select())
}
function saveRename (q: SavedQuery) {
  const name = renameText.value.trim()
  if (!name || name === q.name) {
    renaming.value = ''
    return
  }
  void act(q, 'rename', async () => {
    await rename(q, name)
    renaming.value = ''
  })
}

// Loads the query on the Transit Network Explorer, ready to run. A file
// being uploaded would take the place of the query's area, so it goes.
const { clear: clearUpload } = useUploadedGeography()
function loadQuery (q: SavedQuery) {
  void act(q, 'load', async () => {
    const saved = await get(q.id)
    clearUpload()
    await navigateTo({ path: '/tne', query: saved.content.query })
  })
}

const deleting = ref<SavedQuery | null>(null)
function confirmDelete () {
  const q = deleting.value
  if (!q) {
    return
  }
  void act(q, 'delete', async () => {
    await remove(q)
    deleting.value = null
  })
}
</script>
