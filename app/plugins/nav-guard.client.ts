// Asks before the user leaves work declared with useNavGuard

import { useEventListener } from '@vueuse/core'
import { confirmDiscard, discardWarning } from '~/composables/useNavGuard'

export default defineNuxtPlugin(() => {
  // Another page of the app. A page's changes to its own URL query stay on it.
  useRouter().beforeEach((to, from) => to.path === from.path || confirmDiscard())

  // Closing or refreshing the tab, or following a link out of the app. The
  // browser words this prompt itself, and shows it only once the user has
  // interacted with the page. Listens only when there's something to lose, as
  // a listener can keep the page out of the browser's back/forward cache.
  useEventListener(() => discardWarning() ? window : undefined, 'beforeunload', (event: BeforeUnloadEvent) => {
    event.preventDefault()
    // For browsers that don't act on preventDefault here
    event.returnValue = true
  })
})
