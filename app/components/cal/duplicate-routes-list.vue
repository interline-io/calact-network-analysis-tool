<template>
  <div class="content is-small">
    <p class="mb-1">
      {{ routes.length }} hidden:
    </p>
    <ul class="mt-0">
      <li v-for="c of routes" :key="c.route.id">
        <strong>{{ c.route.agencyName }}: {{ c.route.name }}</strong>
        from <code>{{ c.route.feedOnestopId }}</code>,
        {{ copyTripsLabel(c) }}
        {{ keptNames(c) }} from <code>{{ c.kept[0]?.feedOnestopId }}</code>
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
import { copyTripsLabel, type CollapsedRouteSummary } from '~~/src/scenario'

// The route copies the duplicate route collapse hid, each with the copy it
// was hidden behind.
defineProps<{
  routes: CollapsedRouteSummary[]
}>()

// The kept copies' names, once each: usually one route, sometimes several
// rows of one route in the kept feed.
function keptNames (c: CollapsedRouteSummary): string {
  return [...new Set(c.kept.map(k => k.name))].join(', ')
}
</script>
