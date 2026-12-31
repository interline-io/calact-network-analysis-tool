import { ApolloClient, InMemoryCache, HttpLink } from '@apollo/client/core/index.js'
import { onError } from '@apollo/client/link/error/index.js'
import { provideApolloClients } from '@vue/apollo-composable'
import { computed, watch } from 'vue'
import { defineNuxtPlugin, useApiEndpoint, useRouter } from '#imports'
import { fetchModeBackend, parseFetchMode } from '~/composables/scenarioInputs'
import { useUsageLimit } from '~/composables/useUsageLimit'
import { apolloUsageLimit } from '~~/src/core'

export default defineNuxtPlugin((nuxtApp) => {
  const graphqlUrls = {
    default: useApiEndpoint('/query', 'default'),
    hybrid: useApiEndpoint('/query', 'hybrid'),
  }

  // Each query goes to the backend of the fetch mode in the URL.
  const router = useRouter()
  const backend = computed(() => fetchModeBackend(parseFetchMode(router.currentRoute.value.query.fetchMode?.toString())))

  // Callers show their own errors, or none. A usage limit is shown for all of
  // them, in the page's banner.
  const { reportUsageLimit } = useUsageLimit()
  const usageLimitLink = onError(({ networkError }) => {
    const usageLimit = apolloUsageLimit(networkError)
    if (usageLimit) {
      reportUsageLimit(usageLimit)
    }
  })

  const client = new ApolloClient({
    link: usageLimitLink.concat(new HttpLink({ uri: () => graphqlUrls[backend.value] })),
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
