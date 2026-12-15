<template>
  <div class="cal-sidebar-panel cal-access-panel">
    <cat-msg
      :title="stopName ? `Access analysis: ${stopName}` : 'Access analysis'"
      expandable
      closable
      :open="true"
      variant="dark"
      @close="requestClose"
    >
      <!-- Toggle buttons bind ariaPressed and ariaLabel in an object: vue-tsc
             reads the hyphenated attributes lint asks for as native ones. -->
      <div class="cal-access-row">
        <div role="group" aria-label="Direction">
          <cat-field addons>
            <div v-for="d of directions" :key="d.label" class="control">
              <cat-button
                size="small"
                :variant="params.arriveBy === d.arriveBy ? 'primary' : undefined"
                v-bind="{ ariaPressed: params.arriveBy === d.arriveBy }"
                @click="update({ arriveBy: d.arriveBy })"
              >
                {{ d.label }}
              </cat-button>
            </div>
          </cat-field>
        </div>
        <!-- Typed, pasted or copied; the icon is the marker's shape. -->
        <cat-input
          class="cal-access-place"
          size="small"
          :model-value="placeText"
          :model-modifiers="{ lazy: true, trim: true }"
          :icon="params.arriveBy ? 'flag-checkered' : 'circle'"
          icon-right="content-copy"
          icon-right-clickable
          icon-right-aria-label="Copy coordinates"
          :variant="placeInvalid ? 'danger' : undefined"
          v-bind="{ ariaLabel: 'Latitude, longitude' }"
          @update:model-value="onPlace"
          @icon-right-click="copyPlace"
        />
      </div>

      <div class="cal-access-row">
        <!-- The loaded browse query's start date, which the analysis runs
             against: shown, not chosen. -->
        <cat-field label-size="small" class="cal-access-date">
          <template #label>
            Date
            <cat-tooltip text="The browse query's start date, which the analysis runs against." position="right">
              <i class="mdi mdi-information-outline" />
            </cat-tooltip>
          </template>
          <cat-input
            size="small"
            readonly
            :model-value="params.date"
            v-bind="{ ariaLabel: 'Date, the browse query\'s start date' }"
          />
        </cat-field>
        <!-- A time left blank shows the one in use again once the field
               loses focus. -->
        <div class="cal-access-time" @focusout="restoreTime">
          <cat-field :label="params.arriveBy ? 'Arrive by' : 'Leave at'" label-size="small">
            <cal-timepicker
              :key="timeKey"
              size="small"
              icon="clock"
              :model-value="parseTime(`${params.time}:00`)"
              @update:model-value="onTime"
            />
          </cat-field>
        </div>
        <cat-field label-size="small" class="cal-access-walk">
          <template #label>
            Max walk
            <cat-tooltip text="The farthest walk to the first stop, or from the last." position="left">
              <i class="mdi mdi-information-outline" />
            </cat-tooltip>
          </template>
          <cat-select
            size="small"
            :model-value="String(params.maxWalk)"
            @update:model-value="update({ maxWalk: Number($event) })"
          >
            <option v-for="m of maxWalkChoices" :key="m" :value="String(m)">
              {{ formatDistance(m) }}
            </option>
          </cat-select>
        </cat-field>
      </div>

      <div role="group" aria-label="Travel time">
        <cat-field label="Travel time" label-size="small" addons class="cal-access-cutoffs">
          <div v-for="m of cutoffChoices" :key="m" class="control is-expanded">
            <cat-button
              size="small"
              fullwidth
              :style="cutoffStyle(m)"
              v-bind="{ ariaPressed: params.cutoffs.includes(m), ariaLabel: `${m} minutes` }"
              :disabled="params.cutoffs.includes(m) ? params.cutoffs.length === 1 : cutoffsFull"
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

      <!-- Walking alone, or transit of the route types beside it. -->
      <cat-field label="Ride" label-size="small" grouped>
        <div class="control" role="group" aria-label="Ride">
          <cat-field addons>
            <div v-for="r of rides" :key="r.label" class="control">
              <cat-button
                size="small"
                :icon-left="r.icon"
                :variant="params.mode.walkOnly === r.walkOnly ? 'primary' : undefined"
                v-bind="{ ariaPressed: params.mode.walkOnly === r.walkOnly }"
                @click="setWalkOnly(r.walkOnly)"
              >
                {{ r.label }}
              </cat-button>
            </div>
          </cat-field>
        </div>
        <div class="control" role="group" aria-label="Route types">
          <cat-field addons>
            <div v-for="rt of ISOCHRONE_ROUTE_TYPES" :key="rt" class="control">
              <cat-button
                size="small"
                :icon-left="routeTypeIcons.get(rt)"
                :variant="selectedRouteTypes.includes(rt) ? 'primary' : undefined"
                v-bind="{ ariaPressed: selectedRouteTypes.includes(rt), ariaLabel: routeTypeNames.get(rt) }"
                :title="routeTypeNames.get(rt)"
                :disabled="params.mode.walkOnly || (selectedRouteTypes.length === 1 && selectedRouteTypes.includes(rt))"
                @click="toggleRouteType(rt, !selectedRouteTypes.includes(rt))"
              />
            </div>
          </cat-field>
        </div>
      </cat-field>

      <!-- The result's status and actions. While a request runs, once it
             has taken a while, they're covered; a click on the cover, or its
             Cancel button, cancels the request, and a change to a setting
             replaces it. -->
      <div class="cal-access-results">
        <cat-loading :active="loading" can-cancel @cancel="$emit('cancel')" />
        <!-- The cover takes a click, not a key: this button gives the
             keyboard a way to cancel too. -->
        <div v-if="loading" class="cal-access-cancel">
          <cat-button size="small" @click="$emit('cancel')">
            Cancel
          </cat-button>
        </div>
        <p class="cal-access-status" aria-live="polite">
          <span v-if="error" class="cal-access-error">Could not run the access analysis: {{ error }}</span>
          <span v-else-if="empty">Nothing reachable within these settings.</span>
          <template v-else-if="cancelled">
            Calculation cancelled.
            <cat-button variant="ghost" size="small" @click="$emit('retry')">
              Retry
            </cat-button>
          </template>
          <span v-else-if="loading" class="is-sr-only">Running the access analysis…</span>
        </p>

        <!-- The result's actions -->
        <div class="buttons cal-access-actions">
          <cat-button
            size="small"
            icon-left="image-filter-center-focus"
            :disabled="!bands.length || empty"
            @click="$emit('zoom')"
          >
            Zoom to access extent
          </cat-button>
          <cal-geojson-download
            size="small"
            button-text="GeoJSON"
            :disabled="!download"
            :filename="download?.filename ?? ''"
            :data="download?.features ?? []"
          />
        </div>
      </div>

      <!-- Contouring knobs, for tuning against the router; blank is the
             router's default. -->
      <details v-if="debug">
        <summary>Rendering (debug)</summary>
        <cat-field label="expansion" label-size="small">
          <cat-select
            size="small"
            :model-value="render.expansion ?? ''"
            @update:model-value="setRender('expansion', $event || undefined)"
          >
            <option value="">
              (default)
            </option>
            <option value="network">
              network
            </option>
            <option value="disk">
              disk
            </option>
          </cat-select>
        </cat-field>
        <cat-field v-for="k of numericRenderKeys" :key="k" :label="k" label-size="small">
          <input
            class="input is-small"
            type="number"
            :value="render[k] ?? ''"
            @change="setRender(k, numberOrUndefined(($event.target as HTMLInputElement).value))"
          >
        </cat-field>
      </details>
    </cat-msg>

    <!-- The panel's close button clears the analysis, so it asks first. -->
    <cat-modal v-model="confirmingClose" size="small" title="Clear?" :closable="false">
      <p>Clear the current access analysis to start over.</p>
      <template #footer>
        <div class="buttons">
          <cat-button @click="confirmingClose = false">
            Cancel
          </cat-button>
          <cat-button variant="primary" @click="confirmClose">
            Clear
          </cat-button>
        </div>
      </template>
    </cat-modal>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { fmtTime, formatDuration, parseTime, routeTypeIcons, routeTypeNames, type Point, type RouteType, type UnitSystem } from '~~/src/core'
import {
  ISOCHRONE_CUTOFF_CHOICES,
  ISOCHRONE_MAX_CUTOFFS,
  ISOCHRONE_MAX_WALK_CHOICES,
  ISOCHRONE_ROUTE_TYPES,
  formatIsochronePlace,
  isochroneCutoffColors,
  parseIsochroneCutoff,
  parseIsochronePlace,
  type IsochroneBand,
  type IsochroneMode,
  type IsochroneParams,
  type IsochroneRenderOptions,
  type IsochroneDownload,
} from '~~/src/tl'

const props = defineProps<{
  params: IsochroneParams
  // The stop it was opened from, while the place is still there.
  stopName?: string
  // What Transit returns to after Walk only: the scenario's route types.
  defaultMode: IsochroneMode
  // Max walk's unit
  unitSystem: UnitSystem
  // Shortest time first.
  bands: IsochroneBand[]
  loading: boolean
  error: string | null
  empty: boolean
  // The last request was cancelled before it answered.
  cancelled: boolean
  // Contouring knobs, shown with the debug menu on.
  render: IsochroneRenderOptions
  // The bands and their place, to download, once there are bands
  download?: IsochroneDownload
}>()

const emit = defineEmits<{
  'close': []
  'update': [next: Partial<IsochroneParams>]
  // The place was typed in.
  'move': [place: Point]
  'update:render': [next: IsochroneRenderOptions]
  // Fit the map to the bands.
  'zoom': []
  // Stop the request running.
  'cancel': []
  // Ask again, after a cancel.
  'retry': []
}>()

const debug = useDebugMenu()

// As the URL holds it, so a copy pastes into either.
const placeText = computed(() => formatIsochronePlace(props.params.place))

// Typed coordinates that don't parse stay in the box, flagged, until fixed.
const placeInvalid = ref(false)
// By value: params are rebuilt on any URL change, the place with them.
watch(placeText, () => {
  placeInvalid.value = false
})

function onPlace (text: string | number) {
  const place = parseIsochronePlace(String(text).replace(/\s+/g, ''))
  placeInvalid.value = !place
  if (place) {
    emit('move', place)
  }
}

async function copyPlace () {
  try {
    await navigator.clipboard.writeText(placeText.value)
    useToastNotification().showToast('Copied to clipboard')
  } catch (err) {
    console.warn('clipboard write failed', err)
  }
}

const directions = [
  { label: 'Leaving from', arriveBy: false },
  { label: 'Arriving at', arriveBy: true },
]

function update (next: Partial<IsochroneParams>) {
  emit('update', next)
}

// Undefined while a time is half typed or cleared: wait for the rest, and
// if the field is left that way, show the time in use again.
const timeKey = ref(0)
let timeIncomplete = false
function onTime (d: Date | undefined) {
  timeIncomplete = !d
  if (d) {
    update({ time: fmtTime(d, 'HH:mm') })
  }
}

function restoreTime (e: FocusEvent) {
  const stillInside = (e.currentTarget as HTMLElement).contains(e.relatedTarget as Node | null)
  if (timeIncomplete && !stillInside) {
    timeIncomplete = false
    timeKey.value++
  }
}

// Offered cutoffs, plus any a link asked for that aren't among them.
const cutoffChoices = computed(() => [...new Set([...ISOCHRONE_CUTOFF_CHOICES, ...props.params.cutoffs])].sort((a, b) => a - b))

// As many as the router takes: none more can be chosen.
const cutoffsFull = computed(() => props.params.cutoffs.length >= ISOCHRONE_MAX_CUTOFFS)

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
  if (!props.params.cutoffs.includes(m)) {
    toggleCutoff(m)
  }
}

// Never drops one travel time to make room for another: at the limit, a
// new one isn't added.
function toggleCutoff (m: number) {
  const chosen = props.params.cutoffs.includes(m)
  if (chosen ? props.params.cutoffs.length === 1 : cutoffsFull.value) {
    return
  }
  update({ cutoffs: chosen ? props.params.cutoffs.filter(c => c !== m) : [...props.params.cutoffs, m].sort((a, b) => a - b) })
}

// Unlimited transit is every type the panel offers.
const selectedRouteTypes = computed((): RouteType[] => {
  const mode = props.params.mode
  return mode.walkOnly ? [] : (mode.routeTypes ?? ISOCHRONE_ROUTE_TYPES)
})

function toggleRouteType (rt: RouteType, on: boolean) {
  const current = selectedRouteTypes.value
  update({ mode: { walkOnly: false, routeTypes: on ? [...current, rt] : current.filter(t => t !== rt) } })
}

// Transit last, beside the route types it rides.
const rides = [
  { label: 'Walk only', icon: 'walk', walkOnly: true },
  { label: 'Transit', icon: 'bus-multiple', walkOnly: false },
]

// Transit returns to what the scenario rides, or all of it if the scenario
// rides nothing.
function setWalkOnly (walkOnly: boolean) {
  if (walkOnly === props.params.mode.walkOnly) {
    return
  }
  if (walkOnly) {
    update({ mode: { walkOnly: true } })
  } else {
    update({ mode: props.defaultMode.walkOnly ? { walkOnly: false } : props.defaultMode })
  }
}

// A chosen travel time wears its band's color, so the row keys the map.
function cutoffStyle (m: number): Record<string, string> | undefined {
  if (!props.params.cutoffs.includes(m)) {
    return undefined
  }
  const { fill, text } = isochroneCutoffColors(m, props.params.cutoffs)
  return { background: fill, borderColor: fill, color: text }
}

const maxWalkChoices = computed(() => [...new Set([...ISOCHRONE_MAX_WALK_CHOICES, props.params.maxWalk])].sort((a, b) => a - b))

function formatDistance (m: number): string {
  if (props.unitSystem === 'us') {
    return `${(m / 1609.344).toLocaleString(undefined, { maximumFractionDigits: 2 })} mi`
  }
  return m >= 1000 ? `${(m / 1000).toLocaleString(undefined, { maximumFractionDigits: 1 })} km` : `${m} m`
}

// The close button clears the analysis, its place, bands and settings, so it
// asks first.
const confirmingClose = ref(false)
function requestClose () {
  confirmingClose.value = true
}
function confirmClose () {
  confirmingClose.value = false
  emit('close')
}

const numericRenderKeys = ['buffer', 'cellSize', 'generalize', 'denoise', 'smooth'] as const

function numberOrUndefined (v: string): number | undefined {
  const n = Number(v)
  return v.trim() !== '' && Number.isFinite(n) ? n : undefined
}

function setRender<K extends keyof IsochroneRenderOptions> (k: K, v: IsochroneRenderOptions[K] | string | undefined) {
  emit('update:render', { ...props.render, [k]: v })
}
</script>

<style scoped lang="scss">
// Fields side by side; Bulma spaces fields one under another.
.cal-access-row {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 8px;
  margin-bottom: 0.75rem;

  > .field {
    margin-bottom: 0;
  }
}

// The loading cover sits over these, tall enough for its spinner.
.cal-access-results {
  position: relative;
  min-height: 3.5rem;
}

// Over the loading cover (Catenary's sits at z-index 29), clear of its
// spinner.
.cal-access-cancel {
  position: absolute;
  right: 0;
  top: 50%;
  transform: translateY(-50%);
  z-index: 30;
}

// Holds the status line, empty while there's nothing to say.
.cal-access-status:empty {
  display: none;
}

// Presets, typed-in times and +: as many as 15 buttons, so they wrap onto
// more lines rather than run off the panel.
.cal-access-cutoffs :deep(.field.has-addons) {
  flex-wrap: wrap;
  row-gap: 4px;
}

.cal-access-place {
  flex: 1;
  min-width: 0;
}

.cal-access-date {
  flex: 1.3;
}

.cal-access-time {
  flex: 1;
}

.cal-access-walk {
  flex: 0.9;
}

// As the trip panel's empty and error notes.
.cal-access-status,
.cal-access-error {
  font-size: 12px;
  margin: 6px 0;
}

.cal-access-error {
  color: var(--bulma-danger);
}
</style>
