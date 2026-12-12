<template>
  <cat-field>
    <template #label>
      <cat-tooltip v-if="props.tooltip" :text="props.tooltip">
        {{ props.label }}
        <cat-icon icon="information" />
      </cat-tooltip>
      <template v-else>
        {{ props.label }}
      </template>
    </template>
    <cat-select v-model="modelValue" :disabled="!!props.lockedReason">
      <option v-if="loading && modelValue" :value="modelValue">
        {{ formatDatasetName(modelValue) }}
      </option>
      <option
        v-for="ds of filteredDatasets"
        :key="ds.name"
        :value="ds.name"
      >
        {{ ds.description || formatDatasetName(ds.name) }}
      </option>
    </cat-select>
    <p v-if="props.lockedReason">
      {{ props.lockedReason }}
    </p>
  </cat-field>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useQuery } from '@vue/apollo-composable'
import { type CensusDataset, censusDatasetListQuery } from '~~/src/tl'

function formatDatasetName (name: string): string {
  return name.replace(/^tiger(\d{4})$/i, 'TIGER $1')
}

const props = defineProps<{
  label?: string
  tooltip?: string
  // Deprecated: client-side prefix filtering by dataset name is not robust.
  // Replace with a server-side filter or dataset type/category field in the future.
  nameFilter?: string
  // Why the dataset can't change, if it can't. The picker is then disabled
  // and shows the reason.
  lockedReason?: string
}>()

const modelValue = defineModel<string>({ required: true })

const { result, loading } = useQuery<{ census_datasets: CensusDataset[] }>(censusDatasetListQuery)

// Deprecated: client-side prefix filtering by dataset name is not robust
// and should be replaced with a server-side filter or dataset type/category field.
const filteredDatasets = computed(() => {
  const datasets = result.value?.census_datasets || []
  if (!props.nameFilter) {
    return datasets
  }
  const prefix = props.nameFilter.toLowerCase()
  return datasets.filter(ds => ds.name.toLowerCase().startsWith(prefix))
})
</script>
