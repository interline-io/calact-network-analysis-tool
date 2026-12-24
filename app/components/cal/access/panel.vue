<template>
  <div class="cal-sidebar-panel cal-access-panel">
    <cat-msg
      :title="title"
      expandable
      :closable="!mapLabel"
      :open="true"
      variant="dark"
      @close="requestClose"
    >
      <!-- Toggle buttons bind ariaPressed and ariaLabel in an object: vue-tsc
             reads the hyphenated attributes lint asks for as native ones. -->
      <div class="cal-access-row">
        <cal-access-direction-field v-if="!mapLabel" :arrive-by="params.arriveBy" @update="update" />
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
        <!-- While comparing, any day of the loaded browse query. -->
        <cat-field v-if="dates" label="Date" label-size="small" class="cal-access-date">
          <cat-select
            size="small"
            :model-value="params.date"
            v-bind="{ ariaLabel: 'Date' }"
            @update:model-value="update({ date: String($event) })"
          >
            <option v-for="d of dates" :key="d" :value="d">
              {{ fmtDate(parseDate(d), 'EEE, MMM d') }}
            </option>
          </cat-select>
        </cat-field>
        <!-- Otherwise the query's start date, which the analysis runs
             against: shown, not chosen. -->
        <cat-field v-else label-size="small" class="cal-access-date">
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
        <cal-access-max-walk-field
          v-if="!mapLabel"
          class="cal-access-walk"
          :max-walk="params.maxWalk"
          :unit-system="unitSystem"
          @update="update"
        />
      </div>

      <cal-access-cutoffs-field v-if="!mapLabel" :cutoffs="params.cutoffs" @update="update" />

      <!-- Walking alone, or transit of the route types beside it. -->
      <cat-field label="Ride" label-size="small" grouped class="cal-access-ride">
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
          <cat-button
            v-if="canCompare"
            size="small"
            icon-left="compare"
            title="Split the map to compare places, days, times or ride types"
            @click="$emit('compare')"
          >
            Compare
          </cat-button>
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
import { computed, ref, watch } from 'vue'
import { fmtDate, fmtTime, parseDate, parseTime, routeTypeIcons, routeTypeNames, type Point, type RouteType, type UnitSystem } from '~~/src/core'
import {
  ISOCHRONE_ROUTE_TYPES,
  formatIsochronePlace,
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
  // Which map of a comparison this is, as "Map A". The settings both maps
  // share are in the comparison's drawer, so the panel leaves them out.
  mapLabel?: string
  // The days to choose from, while comparing (yyyy-MM-dd)
  dates?: string[]
  // Offer to compare this analysis with another
  canCompare?: boolean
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
  // Split the map to compare this analysis with another
  'compare': []
}>()

const title = computed(() => [props.mapLabel ?? 'Access analysis', props.stopName].filter(Boolean).join(': '))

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

// The route types wrap under the rides in a comparison's narrower panel
.cal-access-ride :deep(.is-grouped) {
  flex-wrap: wrap;
  row-gap: 6px;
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
