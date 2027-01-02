<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import type { ShareThing } from '@hypersona-org/sdk'
import { clientFor } from '@/session'
import { useSuite } from '@/suite/suite'
import type { Lookup, Recipient, Started } from './share'
import { lookup, placeOf, refusal, startShare, startedOf } from './share'

// What Share opens in Folio (round v235, desktop 1253:306 to 310, phone 1253:324): the person types a handle and goes to
// Hypersona to check and confirm. Folio never shares on its own. Hypersona offers looking only for now, so the panel
// says "Can look" where the drawing has the look or change choice; the choice comes back once changing is on.
/** `along`: what goes with it that the person might not expect. */
const props = defineProps<{ title: string, what: string, thing: ShareThing, along?: string, phone?: boolean }>()

const suite = useSuite()
const typed = ref('')
const found = ref<Lookup>({ kind: 'empty' })
const sending = ref(false)
const problem = ref<string>()
/** The shares Folio started of this thing. Empty while unread, and when the server does not answer. */
const started = ref<Started[]>([])

onMounted(async () => {
  try {
    const client = clientFor(suite.config, suite.session, suite.persona)
    started.value = startedOf((await client.sharedByMe()).shared, props.thing)
  }
  catch {
    // Sharing off (404), offline or a lost connection: the panel works without the list.
  }
})

function rightsOf(share: Started): string {
  return share.rights.includes('change') ? 'Can change' : 'Can look'
}

const handle = computed(() => typed.value.trim().replace(/^@/, ''))
const person = computed<Recipient | undefined>(() => {
  if (found.value.kind === 'found') return found.value.found
  // A handle Folio could not look up can still be sent; Hypersona does not say when nobody uses it.
  if (found.value.kind === 'unchecked') return { handle: `@${found.value.typed}`, subject: `@${found.value.typed}` }
  return undefined
})

let asked = 0
let timer: ReturnType<typeof setTimeout> | undefined
watch(handle, (value) => {
  clearTimeout(timer)
  problem.value = undefined
  const mine = ++asked
  // Forget the person found for the earlier name at once, so a quick Share never goes to them.
  found.value = { kind: 'empty' }
  if (value === '') return
  // Ask once the person stops typing; only the answer to the newest name counts.
  timer = setTimeout(() => {
    lookup(suite.config.issuer, value)
      .then((answer) => {
        if (mine === asked) found.value = answer
      })
      .catch(() => {
        if (mine === asked) found.value = { kind: 'unchecked', typed: value }
      })
  }, 300)
})

async function share() {
  if (person.value === undefined || sending.value) return
  sending.value = true
  problem.value = undefined
  try {
    const client = clientFor(suite.config, suite.session, suite.persona)
    window.location.assign(await startShare(client, props.thing, person.value, false, window.location.origin, placeOf(window.location.pathname, props.thing)))
  }
  catch (error) {
    problem.value = refusal(error)
    sending.value = false
  }
}
</script>

<template>
  <form class="share-panel" :class="{ phone }" @submit.prevent="share">
    <header class="share-head">
      <h2>Share {{ title }}</h2>
    </header>
    <div class="share-ask">
      <label class="share-field" :class="{ filled: handle !== '' }">
        <span class="share-at">@</span>
        <input v-model="typed" placeholder="Their handle" aria-label="Their handle" autocomplete="off" autocapitalize="off" spellcheck="false">
        <span class="share-rights">Can look</span>
      </label>
      <button type="submit" class="share-go" :disabled="person === undefined || sending || suite.lost">
        Share
      </button>
    </div>
    <p v-if="found.kind === 'unchecked'" class="share-unchecked">
      Folio could not check @{{ found.typed }}. You can still share, so check the spelling.
    </p>
    <p v-else-if="person" class="share-found">
      <span class="share-face">{{ person.handle.charAt(1).toUpperCase() }}</span>
      <span><strong>{{ person.handle }}</strong> is on Hypersona</span>
    </p>
    <p v-else-if="found.kind === 'missing'" class="share-missing">
      No one uses @{{ found.typed }}. Check the spelling with them.
    </p>
    <p v-if="problem" class="share-missing" role="alert">
      {{ problem }}
    </p>
    <p class="share-note">
      Hypersona asks you to confirm. {{ person ? `${person.handle} accepts` : 'They accept' }} before seeing {{ what }}.
    </p>
    <p v-if="along" class="share-note">
      {{ along }}
    </p>
    <section v-if="started.length > 0" class="share-started" aria-label="Shared from Folio">
      <h3>Shared from Folio</h3>
      <ul>
        <li v-for="(share, index) in started" :key="index">
          <span class="share-face">{{ share.handle ? share.handle.replace(/^@/, '').charAt(0).toUpperCase() : '?' }}</span>
          <span v-if="share.handle" class="share-who">@{{ share.handle.replace(/^@/, '') }}</span>
          <span v-else class="share-who share-other">
            Shared with someone else
            <a class="share-see" :href="`${suite.config.issuer}/admin/shared`" target="_blank" rel="noopener">See who in Hypersona</a>
          </span>
          <span class="share-can">{{ rightsOf(share) }}</span>
        </li>
      </ul>
    </section>
    <footer class="share-foot">
      <a :href="`${suite.config.issuer}/admin/shared`" target="_blank" rel="noopener">Manage sharing in Hypersona</a>
    </footer>
  </form>
</template>
