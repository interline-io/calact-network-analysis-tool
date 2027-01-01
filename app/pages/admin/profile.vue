<template>
  <div>
    <cal-title title="Your account" />

    <div v-if="user.loggedIn" class="mb-4">
      <cat-card class="mb-5">
        <div class="level">
          <div class="level-left">
            <div>
              <p class="title is-5">
                {{ user.name }}
              </p>
              <p class="subtitle is-6">
                {{ user.email }}
              </p>
            </div>
          </div>
          <div class="level-right">
            <cat-button icon-left="logout" @click="logout">
              Sign out
            </cat-button>
          </div>
        </div>
      </cat-card>

      <section class="mb-5">
        <h2 class="title is-4">
          Your access
        </h2>
        <ul class="mb-3">
          <li class="is-flex mb-3">
            <cat-icon icon="check-circle" variant="success" class="mr-2" />
            <div>
              <strong>Network Analysis Tool</strong>
              <p class="help">
                Explore and analyze transit service across California, Oregon and Washington.
              </p>
            </div>
          </li>
          <li class="is-flex mb-3">
            <cat-icon :icon="savedBoundaryStatus.icon" :variant="savedBoundaryStatus.variant" class="mr-2" />
            <div>
              <strong>Saved boundaries and queries</strong>
              <p class="help">
                {{ savedBoundaryStatus.text }}
              </p>
            </div>
          </li>
        </ul>
        <p>
          Your Interline account shows your plan and any other Interline products you can use:
          <a :href="accountUrl" target="_blank" rel="noopener">view your Interline account<cat-icon icon="open-in-new" size="small" /><span class="is-sr-only"> (opens in a new tab)</span></a>
        </p>
        <p class="mt-2">
          It also shows your Transitland API usage, which counts toward your monthly limit:
          <a :href="usageUrl" target="_blank" rel="noopener">view your Transitland API usage<cat-icon icon="open-in-new" size="small" /><span class="is-sr-only"> (opens in a new tab)</span></a>
        </p>
      </section>

      <!-- The anchor renders right away, so a link here can scroll to it
           before the access check decides whether the section shows -->
      <div id="saved-boundaries">
        <section v-if="savedGeographyAccess?.list" class="mb-5">
          <h2 class="title is-4">
            Saved boundaries
          </h2>
          <p class="mb-2">
            Boundaries you've saved from the Query tab. Starred ones are listed first when you choose a saved boundary.
          </p>
          <cal-saved-geography-manager />
        </section>
      </div>

      <div id="saved-queries">
        <section v-if="savedGeographyAccess?.list" class="mb-5">
          <h2 class="title is-4">
            Saved queries
          </h2>
          <p class="mb-2">
            Queries you've saved from the Filter tab, to load again or to compare with another query. Starred ones are listed first when you choose a saved query.
          </p>
          <cal-saved-query-manager />
        </section>
      </div>
    </div>
    <div v-else class="mb-5">
      You are not logged in. Click <a href="/auth/login">here</a> to login.
    </div>

    <section class="mb-5">
      <h2 class="title is-4">
        Jobs
      </h2>
      <p>
        Importing or unimporting a feed version runs as a job. See whether recent jobs have finished:
        <nuxt-link to="/job-status">view jobs<template v-if="activeJobCount > 0"> ({{ activeJobCount }} in progress)</template></nuxt-link>
      </p>
    </section>

    <!-- For troubleshooting: the debug menu, what the sign-in carries, and
         whether Interline accepts it. -->
    <cat-card label="Advanced" expandable class="mb-5">
      <h3 class="title is-6">
        Debug menu
      </h3>
      <cat-checkbox v-model="debugMenu">
        Show debug settings on the Query tab and in access analysis
      </cat-checkbox>

      <template v-if="user.loggedIn">
        <h3 class="title is-6 mt-5">
          Sign-in roles
        </h3>
        <div v-if="user.roles.length > 0" class="tags">
          <cat-tag v-for="role in user.roles" :key="role" class="is-family-monospace">
            {{ role }}
          </cat-tag>
        </div>
        <p v-else class="mb-4">
          No roles assigned to your account.
        </p>

        <h3 class="title is-6">
          Interline account
        </h3>
        <p class="mb-2">
          Checks that Interline accepts this app's sign-in, which saved boundaries and queries need.
        </p>
        <cat-button :loading="iwaLoading" class="mb-3" @click="checkIwa">
          Check Interline account
        </cat-button>
        <div v-if="iwaAccount" class="notification is-success is-light">
          Interline account <strong>{{ iwaAccount.id }}</strong> ({{ iwaAccount.email }})
          <div v-for="(roles, product) in iwaAccount.roles" :key="product" class="mt-2">
            <span class="has-text-weight-semibold">{{ product }}:</span>
            <span v-for="role in roles" :key="role" class="tag ml-1">{{ role }}</span>
          </div>
        </div>
        <div v-else-if="iwaError" class="notification is-danger is-light">
          {{ iwaError }}
        </div>
      </template>
    </cat-card>
  </div>
</template>

<script setup lang="ts">
import type { IwaMe } from '~~/server/api/iwa/me.get'
import { capitalize, USER_ASSET_ACTIONS, type UserAssetPermission } from '~~/src/core'
import CalSavedGeographyManager from '~/components/cal/saved-geography/manager.vue'
import CalSavedQueryManager from '~/components/cal/saved-query/manager.vue'
import { useInterlineAccountUrl } from '~/composables/useInterlineAccount'
import { iwaErrorMessage, useUserAssetAccess } from '~/composables/useUserAssets'

const user = useUser()
const debugMenu = useDebugMenu()
const { activeCount: activeJobCount, ensureWatching } = useJobTracker()
// Jobs started in another tab, or before a reload, aren't watched here yet
onMounted(() => { ensureWatching() })
const accountUrl = useInterlineAccountUrl()
const usageUrl = useInterlineAccountUrl('usage')

// Saved boundaries and saved queries take the same roles
const { access: savedGeographyAccess, accessError: savedGeographyAccessError, loadAccess } = useUserAssetAccess()
onMounted(() => { void loadAccess() })

// What the user's plan lets them do with saved boundaries and queries ("View,
// save and rename boundaries and queries..."), or why it isn't known
const savedBoundaryStatus = computed((): { icon: string, variant?: 'success', text: string } => {
  const a = savedGeographyAccess.value
  if (!a) {
    return { icon: 'loading', text: 'Checking your Interline account...' }
  }
  if (savedGeographyAccessError.value) {
    return { icon: 'alert-circle-outline', text: `Couldn't check your Interline account: ${savedGeographyAccessError.value}` }
  }
  if (!a.list) {
    return { icon: 'minus-circle-outline', text: 'Not included with your account. To add it, contact the project managers.' }
  }
  const verbs = (Object.keys(USER_ASSET_ACTIONS) as UserAssetPermission[])
    .filter(p => a[p])
    .flatMap(p => USER_ASSET_ACTIONS[p])
  const phrase = new Intl.ListFormat('en', { type: 'conjunction' }).format(verbs)
  return { icon: 'check-circle', variant: 'success', text: `${capitalize(phrase)} boundaries and queries in your Interline account.` }
})

function logout () {
  useLogout()
}

const iwaAccount = ref<IwaMe | null>(null)
const iwaError = ref('')
const iwaLoading = ref(false)

async function checkIwa () {
  iwaLoading.value = true
  iwaAccount.value = null
  iwaError.value = ''
  try {
    iwaAccount.value = await $fetch<IwaMe>('/api/iwa/me')
    // Clears an earlier failed check from Your access
    void loadAccess()
  } catch (e) {
    const err = e as { statusCode?: number, data?: { data?: { error?: string } } }
    iwaError.value = [err.statusCode, err.data?.data?.error, iwaErrorMessage(e)].filter(Boolean).join(' · ')
  } finally {
    iwaLoading.value = false
  }
}
</script>
