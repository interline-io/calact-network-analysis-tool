<template>
  <article class="message is-dark">
    <div class="message-header">
      Share
    </div>
    <div class="message-body">
      <template v-if="!hideLink">
        <cat-button @click="copyUrlToClipboard">
          Copy URL to Clipboard
        </cat-button>
        <br><br>
      </template>
      <cal-geojson-download :data="exportFeatures" />
      <br>
      <template v-if="accessDownload">
        <cal-geojson-download
          :data="accessDownload.features"
          :filename="accessDownload.filename"
          button-text="Download access analysis as GeoJSON"
        />
        <br>
      </template>
      <cal-csv-download :data="routeCsvData" button-text="Download routes as CSV" filename="routes" />
      <br>
      <cal-csv-download :data="stopCsvData" button-text="Download stops as CSV" filename="stops" />
      <br>
      <cal-csv-download :data="agencyCsvData" button-text="Download agencies as CSV" filename="agencies" />
      <br>
    </div>
  </article>
</template>

<script lang="ts" setup>
import { computed } from 'vue'
import { useToastNotification } from '#imports'
import { stopToStopCsv, routeToRouteCsv, agencyToAgencyCsv, routesById } from '~~/src/tl'
import type { CensusGeography, IsochroneDownload } from '~~/src/tl'
import type { Feature } from '~~/src/core'
import type { ScenarioFilterResult } from '~~/src/scenario'

const props = defineProps<{
  scenarioFilterResult?: ScenarioFilterResult
  censusGeographiesSelected: CensusGeography[]
  // From map.vue's exportFeatures computed: marked features from the layers
  // currently displayed (fixed-route and/or flex) and the aggregation areas as
  // drawn, with CSV columns merged in.
  exportFeatures?: Feature[]
  // The open access analysis's bands and place, while there are bands
  accessDownload?: IsochroneDownload
  // The page's link doesn't hold what this map shows
  hideLink?: boolean
  // The link to copy, in place of the page's
  shareUrl?: string
}>()

const routeCsvData = computed(() => {
  const routeBufferGeographies = props.scenarioFilterResult?.routeBufferGeographies
  return props.scenarioFilterResult?.routes
    .filter(s => s.marked)
    .map(r => routeToRouteCsv(r, routeBufferGeographies?.get(r.id)))
})

const stopCsvData = computed(() => {
  const stopBufferGeographies = props.scenarioFilterResult?.stopBufferGeographies
  const routeLookup = routesById(props.scenarioFilterResult?.routes || [])
  return props.scenarioFilterResult?.stops
    .filter(s => s.marked)
    .map(s => stopToStopCsv(s, routeLookup, stopBufferGeographies?.get(s.id)))
})

const agencyCsvData = computed(() => {
  const agencyBufferGeographies = props.scenarioFilterResult?.agencyBufferGeographies
  return props.scenarioFilterResult?.agencies
    .filter(s => s.marked)
    .map(a => agencyToAgencyCsv(a, agencyBufferGeographies?.get(a.id)))
})

function copyUrlToClipboard () {
  navigator.clipboard.writeText(props.shareUrl ?? window.location.href)
  useToastNotification().showToast('Copied to clipboard')
}
</script>
