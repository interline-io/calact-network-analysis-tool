<template>
  <cat-modal v-model="open" :title="`Save ${props.singular} to your profile`" size="small" :closable="!saving">
    <form @submit.prevent="save">
      <cat-field label="Name">
        <cat-input
          v-model="name"
          :maxlength="USER_ASSET_NAME_MAX"
          v-bind="{ ariaLabel: `Name for the saved ${props.singular}` }"
          expanded
        />
      </cat-field>
      <ul>
        <li v-for="line of props.request?.summary" :key="line">
          {{ line }}
        </li>
      </ul>
      <p v-if="tooLarge" class="has-text-danger" role="alert">
        This {{ props.singular }} is {{ sizeMb }} MB, more than the {{ maxMb }} MB that can be saved. {{ props.request?.tooLargeAdvice }}
      </p>
      <p v-if="error" class="has-text-danger" role="alert">
        {{ error }}
      </p>
    </form>
    <template #footer>
      <div class="buttons">
        <cat-button variant="primary" :loading="saving" :disabled="!name.trim() || tooLarge" @click="save">
          Save
        </cat-button>
        <cat-button :disabled="saving" @click="open = false">
          Cancel
        </cat-button>
      </div>
    </template>
  </cat-modal>
</template>

<script setup lang="ts" generic="M extends UserAssetMetadata, C">
import { computed, ref, watch } from 'vue'
import { fitAssetName, jsonByteLength, USER_ASSET_MAX_BYTES, USER_ASSET_NAME_MAX, type SaveAssetRequest, type UserAssetMetadata, type UserAssetSummary } from '~~/src/core'
import { iwaErrorMessage, useUserAssets, type UserAssetRoute } from '~/composables/useUserAssets'

// Saves an asset to the user's Interline account: the caller builds what's
// saved, and the user chooses the name. A save can't be canceled once it has
// started, so the modal stays open until the save finishes.
const open = defineModel<boolean>('open', { required: true })

const props = defineProps<{
  // The kind of asset
  route: UserAssetRoute
  // What the asset is called, as in "Save query to your profile"
  singular: string
  // What to save, except the name; null while closed
  request: SaveAssetRequest<M, C> | null
}>()

const emit = defineEmits<{
  saved: [asset: UserAssetSummary<M>]
}>()

const { create } = useUserAssets<UserAssetSummary<M>>(props.route)

const name = ref('')
const saving = ref(false)
const error = ref('')

watch(open, (isOpen) => {
  if (isOpen) {
    name.value = fitAssetName(props.request?.defaultName ?? '')
    error.value = ''
  }
})

const size = computed(() => props.request ? jsonByteLength(props.request.content) : 0)
const tooLarge = computed(() => size.value > USER_ASSET_MAX_BYTES)
const sizeMb = computed(() => (size.value / 1024 / 1024).toFixed(1))
const maxMb = (USER_ASSET_MAX_BYTES / 1024 / 1024).toFixed(1)

async function save () {
  const r = props.request
  if (!r || !name.value.trim() || tooLarge.value || saving.value) {
    return
  }
  saving.value = true
  error.value = ''
  try {
    const saved = await create({ name: name.value.trim(), metadata: r.metadata, content: r.content })
    emit('saved', saved)
    open.value = false
  } catch (e) {
    error.value = `Couldn't save: ${iwaErrorMessage(e)}`
  } finally {
    saving.value = false
  }
}
</script>
