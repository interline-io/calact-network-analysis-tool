<template>
  <cat-modal v-model="open" title="Cluster name calculation">
    <template v-if="cluster">
      <p class="mb-3">
        <strong>{{ cluster.name }}</strong>: {{ explainClusterName(cluster.names) }}
      </p>
      <table class="table is-narrow is-fullwidth">
        <caption class="is-sr-only">
          Names this cluster's stops use, the chosen one first
        </caption>
        <thead>
          <tr>
            <th scope="col">
              Name
            </th>
            <th scope="col" class="has-text-right">
              Feeds
            </th>
            <th scope="col" class="has-text-right">
              Routes
            </th>
            <th scope="col" class="has-text-right">
              Stops
            </th>
            <th scope="col" class="has-text-right">
              From center
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(n, i) of cluster.names" :key="n.name" :class="{ 'has-text-weight-semibold': i === 0 }">
            <td>{{ n.name }}</td>
            <td class="has-text-right">
              {{ n.feeds }}
            </td>
            <td class="has-text-right">
              {{ n.routes }}
            </td>
            <td class="has-text-right">
              {{ n.stops }}
            </td>
            <td class="has-text-right">
              {{ n.meters }} m
            </td>
          </tr>
        </tbody>
      </table>
      <p class="has-text-grey">
        {{ CLUSTER_NAMING_RULE }} Counts and distances are from when the query
        ran, before filters.
      </p>
    </template>
  </cat-modal>
</template>

<script setup lang="ts">
import { CLUSTER_NAMING_RULE, explainClusterName, type StopCluster } from '~~/src/scenario'

// The names a stop cluster's stops use, and why it took the one it did.
defineProps<{
  cluster?: StopCluster
}>()

const open = defineModel<boolean>({ required: true })
</script>
