<template>
  <cat-modal
    :model-value="open"
    title="Save query to your profile"
    size="small"
    @update:model-value="emit('update:open', $event)"
  >
    <form @submit.prevent="save">
      <cat-field label="Name">
        <cat-input
          v-model="name"
          :maxlength="200"
          v-bind="{ ariaLabel: 'Name for the saved query' }"
          expanded
        />
      </cat-field>
      <ul class="help">
        <li v-for="line of opened?.summary" :key="line">
          {{ line }}
        </li>
      </ul>

      <template v-if="opened?.boundary && !savedBoundary">
        <p class="mt-4">
          The query's area is an uploaded file you haven't saved. It's saved to your profile too, as a saved boundary, so the query can draw it again.
        </p>
        <cat-field label="Boundary name" class="mt-2">
          <cat-input
            v-model="boundaryName"
            :maxlength="200"
            v-bind="{ ariaLabel: 'Name for the saved boundary' }"
            expanded
          />
        </cat-field>
        <p class="help">
          {{ opened.boundary.summary }}
        </p>
        <p v-if="boundaryTooLarge" class="help is-danger" role="alert">
          The boundary is {{ boundarySizeMb }} MB, more than the {{ maxMb }} MB that can be saved. To save this query, reset it, turn on rounding and simplifying under the upload's Simplification options, and run it again.
        </p>
      </template>

      <p v-if="error" class="help is-danger" role="alert">
        {{ error }}
      </p>
    </form>
    <template #footer>
      <div class="buttons">
        <cat-button variant="primary" :loading="saving" :disabled="!ready" @click="save">
          Save
        </cat-button>
        <cat-button @click="emit('update:open', false)">
          Cancel
        </cat-button>
      </div>
    </template>
  </cat-modal>
</template>

<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import {
  jsonByteLength,
  savedQueryDocument,
  USER_ASSET_MAX_BYTES,
  type SavedGeography,
  type SavedQuery,
  type SaveQueryRequest,
} from '~~/src/core'
import { useSavedGeographies } from '~/composables/useSavedGeographies'
import { useSavedQueries } from '~/composables/useSavedQueries'
import { iwaErrorMessage } from '~/composables/useUserAssetAccess'

// Saves a query to the user's Interline account: the caller builds what's
// saved, and the user names it. A query whose area is an uploaded file not
// yet saved saves the file first, as a saved boundary the query names.
const props = defineProps<{
  open: boolean
  // What to save, but its name; null while closed
  request: SaveQueryRequest | null
}>()

const emit = defineEmits<{
  'update:open': [open: boolean]
  // The upload, once saved as a boundary, before the query is saved: the
  // caller's query area can name it from then on
  'boundarySaved': [boundary: SavedGeography]
  'saved': [saved: { query: SavedQuery, boundary?: SavedGeography }]
}>()

const { create: createGeography } = useSavedGeographies()
const { create: createQuery } = useSavedQueries()

const name = ref('')
const boundaryName = ref('')
const saving = ref(false)
const error = ref('')
// The boundary saved for this query, kept so that trying again after the
// query failed to save doesn't save the boundary twice
const savedBoundary = shallowRef<SavedGeography>()

// What's saved, as it was when the modal opened: saving the boundary changes
// the caller's query area, and so its request
const opened = shallowRef<SaveQueryRequest | null>(null)

watch(() => props.open, (open) => {
  if (open) {
    opened.value = props.request
    name.value = props.request?.defaultName ?? ''
    boundaryName.value = props.request?.boundary?.defaultName ?? ''
    savedBoundary.value = undefined
    error.value = ''
  }
})

const boundarySize = computed(() => opened.value?.boundary ? jsonByteLength(opened.value.boundary.geography.content) : 0)
const boundaryTooLarge = computed(() => boundarySize.value > USER_ASSET_MAX_BYTES)
const boundarySizeMb = computed(() => (boundarySize.value / 1024 / 1024).toFixed(1))
const maxMb = (USER_ASSET_MAX_BYTES / 1024 / 1024).toFixed(1)

const ready = computed(() => {
  if (!opened.value || !name.value.trim()) {
    return false
  }
  if (opened.value.boundary && !savedBoundary.value) {
    return !!boundaryName.value.trim() && !boundaryTooLarge.value
  }
  return true
})

async function save () {
  const r = opened.value
  if (!r || !ready.value || saving.value) {
    return
  }
  saving.value = true
  error.value = ''
  try {
    let query = r.query
    let metadata = r.metadata
    if (r.boundary && !savedBoundary.value) {
      savedBoundary.value = await createGeography({ ...r.boundary.geography, name: boundaryName.value.trim() })
      emit('boundarySaved', savedBoundary.value)
    }
    const boundary = savedBoundary.value
    if (boundary) {
      query = { ...query, geomSource: 'custom', savedGeographies: boundary.id }
      metadata = { ...metadata, area_label: boundary.name }
    }
    const saved = await createQuery({ name: name.value.trim(), metadata, content: savedQueryDocument(query) })
    emit('saved', { query: saved, boundary })
    emit('update:open', false)
  } catch (e) {
    error.value = savedBoundary.value
      ? `Saved the boundary "${savedBoundary.value.name}", but couldn't save the query: ${iwaErrorMessage(e)}`
      : `Couldn't save: ${iwaErrorMessage(e)}`
  } finally {
    saving.value = false
  }
}
</script>
