<template>
  <div>
    <div role="group" aria-label="Travel time">
      <cat-field label="Travel time" label-size="small" addons class="cal-access-cutoffs">
        <div v-for="m of cutoffChoices" :key="m" class="control is-expanded">
          <cat-button
            size="small"
            fullwidth
            :style="cutoffStyle(m)"
            v-bind="{ ariaPressed: cutoffs.includes(m), ariaLabel: `${m} minutes` }"
            :disabled="cutoffs.includes(m) ? cutoffs.length === 1 : cutoffsFull"
            @click="toggleCutoff(m)"
          >
            {{ cutoffLabel(m) }}
          </cat-button>
        </div>
        <div class="control">
          <cat-button
            size="small"
            icon-left="plus"
            v-bind="{ ariaLabel: 'Add a travel time', ariaExpanded: addingCutoff }"
            :title="cutoffsFull ? `At most ${ISOCHRONE_MAX_CUTOFFS} travel times` : 'Add a travel time'"
            :disabled="cutoffsFull"
            @click="startAddingCutoff"
          />
        </div>
      </cat-field>
    </div>
    <cat-field v-if="addingCutoff">
      <cat-input
        ref="cutoffInput"
        size="small"
        placeholder="Add a time: 90, 1h30m, 2h"
        :model-value="''"
        :model-modifiers="{ lazy: true, trim: true }"
        :variant="cutoffInvalid ? 'danger' : undefined"
        v-bind="{ ariaLabel: 'Travel time to add' }"
        @update:model-value="addCutoff"
      />
    </cat-field>
    <p v-if="cutoffInvalid" class="cal-access-error">
      A time from 1 minute to 4 hours, such as 90, 1h30m or 2h.
    </p>
  </div>
</template>

<script setup lang="ts">
// The travel times an access analysis draws a band for. Each chosen one wears
// its band's color, so the row keys the map.
import { computed, nextTick, ref, watch } from 'vue'
import { formatDuration } from '~~/src/core'
import {
  ISOCHRONE_CUTOFF_CHOICES,
  ISOCHRONE_MAX_CUTOFFS,
  isochroneCutoffColors,
  parseIsochroneCutoff,
  type IsochroneParams,
} from '~~/src/tl'

const props = defineProps<{ cutoffs: number[] }>()
const emit = defineEmits<{ update: [next: Partial<IsochroneParams>] }>()

// Offered cutoffs, plus any a link asked for that aren't among them.
const cutoffChoices = computed(() => [...new Set([...ISOCHRONE_CUTOFF_CHOICES, ...props.cutoffs])].sort((a, b) => a - b))

// As many as the router takes: none more can be chosen.
const cutoffsFull = computed(() => props.cutoffs.length >= ISOCHRONE_MAX_CUTOFFS)

// Filled while typing one in: there's no room for it.
watch(cutoffsFull, (full) => {
  if (full) {
    addingCutoff.value = false
    cutoffInvalid.value = false
  }
})

// Compact, to fit the row: "1h30m".
function cutoffLabel (m: number): string {
  return formatDuration(m * 60).replace(' ', '')
}

// Typing a travel time in; it joins the row, chosen, and leaves it once
// unchosen, as presets don't.
const addingCutoff = ref(false)
const cutoffInvalid = ref(false)
const cutoffInput = ref<{ focus: () => void } | null>(null)

async function startAddingCutoff () {
  addingCutoff.value = !addingCutoff.value
  cutoffInvalid.value = false
  await nextTick()
  cutoffInput.value?.focus()
}

function addCutoff (text: string | number) {
  if (String(text) === '') {
    addingCutoff.value = false
    cutoffInvalid.value = false
    return
  }
  const m = parseIsochroneCutoff(String(text))
  cutoffInvalid.value = m === undefined
  if (m === undefined) {
    return
  }
  addingCutoff.value = false
  if (!props.cutoffs.includes(m)) {
    toggleCutoff(m)
  }
}

// Never drops one travel time to make room for another: at the limit, a
// new one isn't added.
function toggleCutoff (m: number) {
  const chosen = props.cutoffs.includes(m)
  if (chosen ? props.cutoffs.length === 1 : cutoffsFull.value) {
    return
  }
  emit('update', { cutoffs: chosen ? props.cutoffs.filter(c => c !== m) : [...props.cutoffs, m].sort((a, b) => a - b) })
}

// A chosen travel time wears its band's color, so the row keys the map.
function cutoffStyle (m: number): Record<string, string> | undefined {
  if (!props.cutoffs.includes(m)) {
    return undefined
  }
  const { fill, text } = isochroneCutoffColors(m, props.cutoffs)
  return { background: fill, borderColor: fill, color: text }
}
</script>

<style scoped lang="scss">
// Presets, typed-in times and +: as many as 15 buttons, so they wrap onto
// more lines rather than run off the panel.
.cal-access-cutoffs :deep(.field.has-addons) {
  flex-wrap: wrap;
  row-gap: 4px;
}

.cal-access-error {
  font-size: 12px;
  margin: 6px 0;
  color: var(--bulma-danger);
}
</style>
