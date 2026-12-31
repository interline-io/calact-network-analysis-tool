<template>
  <cal-user-asset-manager
    route="geographies"
    singular="boundary"
    plural="boundaries"
    empty-text="You haven't saved any boundaries yet. On the Transit Network Explorer's Query tab, upload a GeoJSON file or select administrative boundaries, then save them."
    delete-note="Any saved query that uses the boundary stops working. Download the boundary first to keep a copy."
    :describe="describe"
    :open-query="openQuery"
  >
    <template #actions="{ asset, busy, act }">
      <cat-button
        v-if="access?.download"
        icon-left="download"
        :loading="busy"
        @click="act(asset, 'download', () => download(asset))"
      >
        Download
      </cat-button>
    </template>
  </cal-user-asset-manager>
</template>

<script setup lang="ts">
import { useApolloClient } from '@vue/apollo-composable'
import { useDownload } from '@interline-io/catenary'
import { censusGeographyName, isAdminBoundaryDocument, type SavedGeography } from '~~/src/core'
import { geographyLayerQuery, type CensusDataset } from '~~/src/tl/census'
import CalUserAssetManager from '~/components/cal/user-asset/manager.vue'
import { useSavedGeographies } from '~/composables/useUserAssets'

// The user's saved geographies, to star, rename, load into a query, download
// or delete.
const { access, get } = useSavedGeographies()

function describe (g: SavedGeography): string {
  const n = g.metadata.feature_count
  return g.metadata.source === 'admin_boundary'
    ? `${n ?? 'Some'} administrative ${n === 1 ? 'boundary' : 'boundaries'}`
    : `${n ?? 'Some'} ${n === 1 ? 'feature' : 'features'} uploaded${g.metadata.filename ? ` from ${g.metadata.filename}` : ''}`
}

function openQuery (g: SavedGeography) {
  return { geomSource: 'custom', savedGeographies: g.id }
}

// A saved boundary set is kept as references, so its download fetches the
// boundaries' outlines to make a file anyone can upload
const { resolveClient } = useApolloClient()
async function download (g: SavedGeography) {
  const saved = await get(g.id)
  let geojson: unknown = saved.content
  if (isAdminBoundaryDocument(saved.content)) {
    const doc = saved.content
    const resp = await resolveClient().query<{ census_datasets: CensusDataset[] }>({
      query: geographyLayerQuery,
      variables: { geography_ids: doc.geographies.map(x => x.id), include_geographies: true, dataset_name: doc.dataset },
    })
    const found = resp.data?.census_datasets?.[0]?.geographies || []
    geojson = {
      type: 'FeatureCollection',
      features: found.map(x => ({
        type: 'Feature',
        properties: { name: censusGeographyName(x.layer?.name, x.geoid, x.name), geoid: x.geoid, layer: x.layer?.name, dataset: doc.dataset },
        geometry: x.geometry,
      })),
    }
  }
  // The download makes the name safe for a file
  useDownload().download({ filename: `${g.name}.geojson`, data: JSON.stringify(geojson), mimeType: 'application/geo+json' })
}
</script>
