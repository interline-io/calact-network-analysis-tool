<template>
  <div>
    <cal-title title="Welcome to the Network Analysis Tool" />

    <div class="columns">
      <div class="column">
        <p class="content">
          The Network Analysis Tool (or NAT) is being developed for the California Association for Coordinated Transportation (CALACT) and partner organizations to browse transit networks throughout California, Oregon, and Washington states.
        </p>
      </div>
      <div class="column has-text-right mr-6">
        <img style="max-width: 350px;" src="~assets/odot-logo.svg" alt="Oregon Dept of Transportation">
      </div>
    </div>

    <cat-msg variant="info">
      This tool is currently under active development. To gain access, contact the project managers.
    </cat-msg>
    <nuxt-link class="button is-primary is-large is-fullwidth" :to="{ name: 'tne' }">
      Start Building a Query
    </nuxt-link>
    <!-- The explorer opens on the map, where a click sets the place: tne.vue
         reads start=accessAnalysis once. -->
    <nuxt-link class="button is-primary is-outlined is-large is-fullwidth mt-3" :to="{ name: 'tne', query: { start: 'accessAnalysis' } }">
      Start an Access Analysis
    </nuxt-link>
  </div>
</template>
