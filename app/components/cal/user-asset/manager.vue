<template>
  <div class="cal-user-asset-manager">
    <p v-if="loading && !assets">
      <cat-icon icon="loading" size="small" />
      Loading your saved {{ props.plural }}...
    </p>
    <p v-else-if="error" class="has-text-danger" role="alert">
      Couldn't load your saved {{ props.plural }}: {{ error }}
    </p>
    <p v-else-if="assets && assets.length === 0" class="notification">
      {{ props.emptyText }}
    </p>

    <table v-if="assets?.length" class="table is-fullwidth">
      <caption class="is-sr-only">
        Saved {{ props.plural }}, favorites first
      </caption>
      <tbody>
        <tr v-for="a of assets" :key="a.id">
          <td>
            <cat-button
              variant="ghost"
              :icon-left="isFavorite(a) ? 'star' : 'star-outline'"
              :disabled="!access?.update || busy.has(a.id)"
              :title="isFavorite(a) ? 'Favorite: listed first' : 'Add to favorites'"
              v-bind="{ ariaPressed: isFavorite(a), ariaLabel: isFavorite(a) ? `Remove ${a.name} from favorites` : `Add ${a.name} to favorites` }"
              @click="toggleFavorite(a)"
            />
          </td>
          <td>
            <form v-if="renaming === a.id" class="field is-grouped" @submit.prevent="saveRename(a)">
              <cat-input ref="renameInputs" v-model="renameText" :maxlength="USER_ASSET_NAME_MAX" v-bind="{ ariaLabel: `New name for ${a.name}` }" />
              <cat-button variant="primary" :loading="busy.has(a.id)" @click="saveRename(a)">
                Save
              </cat-button>
              <cat-button @click="renaming = ''">
                Cancel
              </cat-button>
            </form>
            <template v-else>
              <strong>{{ a.name }}</strong>
              <p>
                {{ rowText(a) }}
              </p>
            </template>
          </td>
          <td>
            <div class="field is-grouped is-grouped-right">
              <cat-button
                v-if="access?.download"
                :loading="busy.has(a.id)"
                icon-right="open-in-new"
                v-bind="{ ariaLabel: `Load ${a.name} in a new tab` }"
                @click="load(a)"
              >
                Load
              </cat-button>
              <cat-button v-if="access?.update" @click="startRename(a)">
                Rename
              </cat-button>
              <slot name="actions" :asset="a" :busy="busy.has(a.id)" :act="act" />
              <cat-button v-if="access?.delete" variant="danger" outlined @click="deleting = a">
                Delete
              </cat-button>
            </div>
          </td>
        </tr>
      </tbody>
    </table>
    <p v-if="actionError" class="has-text-danger" role="alert">
      {{ actionError }}
    </p>
    <p v-if="assets">
      Saved {{ props.plural }} are kept in your Interline account. You can also download or delete them, along with anything else you've stored, on
      <a :href="manageUrl" target="_blank" rel="noopener">your account's Assets page<cat-icon icon="open-in-new" size="small" /><span class="is-sr-only"> (opens in a new tab)</span></a>.
    </p>

    <cat-modal
      :model-value="!!deleting"
      :title="`Delete saved ${props.singular}`"
      size="small"
      @update:model-value="deleting = $event ? deleting : null"
    >
      <p>Delete "{{ deleting?.name }}" from your profile? This can't be undone. {{ props.deleteNote }}</p>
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

<script setup lang="ts" generic="T extends UserAssetSummary">
import { nextTick, onMounted, reactive, ref, shallowRef, type ShallowRef } from 'vue'
import type { LocationQueryRaw } from 'vue-router'
import { fmtDate, isFavorite, USER_ASSET_NAME_MAX, type UserAssetSummary } from '~~/src/core'
import { useInterlineAccountUrl } from '~/composables/useInterlineAccount'
import { iwaErrorMessage, useUserAssets, type UserAssetRoute } from '~/composables/useUserAssets'

// The user's assets of one kind, to star, rename, load into the Transit
// Network Explorer, or delete. Self-contained: it reads and writes them
// itself. A kind adds its own buttons in the actions slot.
const props = defineProps<{
  // The kind of asset
  route: UserAssetRoute
  // What one and several of them are called: "boundary", "boundaries"
  singular: string
  plural: string
  // Shown when there are none, saying how to save one
  emptyText: string
  // Said after a delete's warning that it can't be undone
  deleteNote: string
  // What an asset holds, before when it was saved
  describe: (asset: T) => string
  // The Transit Network Explorer query that opens an asset
  openQuery: (asset: T) => LocationQueryRaw | Promise<LocationQueryRaw>
}>()

defineSlots<{
  // Buttons for an asset, between Rename and Delete. `act` runs one, with the
  // asset marked busy and any failure reported.
  actions?: (slot: { asset: T, busy: boolean, act: typeof act }) => unknown
}>()

const { access, assets, loading, error, ensureLoaded, rename, setFavorite, remove } = useUserAssets<T>(props.route)
onMounted(() => { void ensureLoaded() })

// The Assets tab of the user's Interline account, which lists everything
// they've stored, with download and delete
const manageUrl = useInterlineAccountUrl('assets')

const busy = reactive(new Set<string>())
const actionError = ref('')

async function act (a: T, what: string, fn: () => Promise<unknown>) {
  busy.add(a.id)
  actionError.value = ''
  try {
    await fn()
  } catch (e) {
    actionError.value = `Couldn't ${what} "${a.name}": ${iwaErrorMessage(e)}`
  } finally {
    busy.delete(a.id)
  }
}

function rowText (a: T): string {
  return [props.describe(a), `saved ${fmtDate(new Date(a.created_at), 'MMM d, yyyy')}`].filter(Boolean).join(' · ')
}

function toggleFavorite (a: T) {
  void act(a, 'star', () => setFavorite(a, !isFavorite(a)))
}

const renaming = ref('')
const renameText = ref('')
// The rename field, once it shows: one row renames at a time
const renameInputs = ref<{ select: () => void }[]>([])
function startRename (a: T) {
  renaming.value = a.id
  renameText.value = a.name
  // Ready to type the new name
  void nextTick(() => renameInputs.value[0]?.select())
}
function saveRename (a: T) {
  const name = renameText.value.trim()
  if (!name || name === a.name) {
    renaming.value = ''
    return
  }
  void act(a, 'rename', async () => {
    await rename(a, name)
    renaming.value = ''
  })
}

// Opens the asset on the Transit Network Explorer in a new tab, which starts
// from a fresh state. The tab opens on the click, since browsers block one
// opened later, then goes to the asset when its query has loaded.
const router = useRouter()
async function load (a: T) {
  const opened = window.open('', '_blank')
  if (!opened) {
    actionError.value = `Couldn't load "${a.name}": the browser blocked the new tab.`
    return
  }
  let href = ''
  await act(a, 'load', async () => {
    href = router.resolve({ path: '/tne', query: await props.openQuery(a) }).href
  })
  if (href) {
    opened.location.href = href
  } else {
    opened.close()
  }
}

const deleting: ShallowRef<T | null> = shallowRef(null)
function confirmDelete () {
  const a = deleting.value
  if (!a) {
    return
  }
  void act(a, 'delete', async () => {
    await remove(a)
    deleting.value = null
  })
}
</script>
