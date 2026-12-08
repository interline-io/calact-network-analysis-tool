import { watch } from 'vue'
import { ApolloClient, InMemoryCache, HttpLink } from '@apollo/client/core/index.js'
import { provideApolloClients } from '@vue/apollo-composable'
import { defineNuxtPlugin } from '#imports'
import { useApiBackend, useGraphqlUrls } from '~/composables/useApiBackend'

export default defineNuxtPlugin((nuxtApp) => {
  const graphqlUrls = useGraphqlUrls()
  const backend = useApiBackend()

  const httpLink = new HttpLink({
    // Read per request, so a backend change applies to the next query.
    uri: () => graphqlUrls[backend.value],
  })

  const client = new ApolloClient({
    link: httpLink,
    cache: new InMemoryCache(),
  })

  // The cache holds the old backend's answers: drop them, and refetch the
  // active queries from the new one.
  watch(backend, () => {
    client.resetStore().catch((err: unknown) => {
      console.warn('[apollo] refetch after API backend change failed:', err)
    })
  })

  nuxtApp.vueApp.runWithContext(() => {
    provideApolloClients({ default: client })
  })
})
