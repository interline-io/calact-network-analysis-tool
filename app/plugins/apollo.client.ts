import { ApolloClient, InMemoryCache, HttpLink } from '@apollo/client/core/index.js'
import { provideApolloClients } from '@vue/apollo-composable'
import { computed, watch } from 'vue'
import { defineNuxtPlugin, useApiEndpoint, useRouter } from '#imports'
import { fetchModeBackend, parseFetchMode } from '~/composables/scenarioInputs'

export default defineNuxtPlugin((nuxtApp) => {
  const graphqlUrls = {
    default: useApiEndpoint('/query', 'default'),
    hybrid: useApiEndpoint('/query', 'hybrid'),
  }

  // Each query goes to the backend of the fetch mode in the URL.
  const router = useRouter()
  const backend = computed(() => fetchModeBackend(parseFetchMode(router.currentRoute.value.query.fetchMode?.toString())))

  const client = new ApolloClient({
    link: new HttpLink({ uri: () => graphqlUrls[backend.value] }),
    cache: new InMemoryCache(),
  })

  // The cache must hold one backend's answers only, so a switch empties it
  // and refetches the active queries from the new backend.
  watch(backend, () => {
    client.resetStore().catch((error: unknown) => {
      console.error('[apollo] refetch after a backend switch failed:', error)
    })
  })

  nuxtApp.vueApp.runWithContext(() => {
    provideApolloClients({ default: client })
  })
})
