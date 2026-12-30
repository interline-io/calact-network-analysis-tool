<template>
  <cal-datagrid
    v-model:view="view"
    :table-report="tableReport"
    caption="Stops, stations, and clusters"
    :downloadable="false"
    :per-page="10"
    :row-key="keyOf"
    :highlight-row-key="current || undefined"
  >
    <!-- The name picks the row; a stop's GTFS id tells apart stops of the same
         name, such as the two sides of a street. The grid's hidden sizing row
         has no key, so picks nothing. -->
    <template #column-name="{ row }">
      <button type="button" class="cal-link-button" @click="pick(row)">
        {{ row.name }}
      </button>
      <span v-if="row.code" class="has-text-grey ml-2">{{ row.code }}</span>
    </template>
    <template #column-routes="{ value }">
      <span class="cal-transfer-picker-clip" :title="value">{{ value }}</span>
    </template>
    <template #column-agencies="{ value }">
      <span class="cal-transfer-picker-clip" :title="value">{{ value }}</span>
    </template>
  </cal-datagrid>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { DatagridView } from '~/components/cal/datagrid.vue'
import type { TransferSubjectOption } from '~/composables/useSubjectTransfers'
import type { TableColumn, TableReport } from '~~/src/core'

// The stops and clusters to analyze, as a table: where several routes meet is
// where there are transfers to see.
const props = defineProps<{
  options: TransferSubjectOption[]
  // The picked one's key, blank for none.
  current: string
}>()

const emit = defineEmits<{
  pick: [key: string]
}>()

// The table's filter, sort, and page, kept by the report while this is closed.
const view = defineModel<DatagridView>('view')

const columns: TableColumn[] = [
  { key: 'name', label: 'Name', sortable: true },
  { key: 'type', label: 'Type', sortable: true },
  { key: 'route_count', label: 'Routes', sortable: true, numeric: true, shrink: true, tooltip: 'Transfers are between different routes, so a stop with one route has none until nearby stops are added.' },
  { key: 'routes', label: 'Route names', sortable: false },
  { key: 'agencies', label: 'Agencies', sortable: true },
]

// Each row's key, kept out of the row, as the filter searches a row's every
// value and would match digits in it.
const rows = computed(() => new Map<Record<string, unknown>, string>(props.options.map(o => [{
  name: o.name,
  code: o.code,
  type: o.type,
  route_count: o.routes.length,
  routes: o.routes.join(', '),
  agencies: o.agencies.join(', '),
}, o.key])))
const tableReport = computed((): TableReport => ({ columns, data: [...rows.value.keys()] }))

function keyOf (row: Record<string, unknown>): string | undefined {
  return rows.value.get(row)
}

function pick (row: Record<string, unknown>) {
  const key = keyOf(row)
  if (key) {
    emit('pick', key)
  }
}
</script>

<style scoped lang="scss">
// Long lists are cut short, whole on hover, so each row stays one line.
.cal-transfer-picker-clip {
  display: inline-block;
  max-width: 16rem;
  overflow: hidden;
  text-overflow: ellipsis;
  vertical-align: bottom;
  white-space: nowrap;
}
</style>
