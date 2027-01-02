<script setup lang="ts">
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import type { Client, OAuthSession } from '@hypersona-org/sdk'
import type { Config, Persona } from '@/session'
import type { SyncOverrides } from '@/memories/memory'
import FolioShell from '@/suite/FolioShell.vue'
import Icon from '@/components/Icon.vue'
import { useSideList } from '@/suite/side'
import { useSuite } from '@/suite/suite'
import { useShared } from './shared'
import type { OpenedShared, SharedEntry } from './withme'
import { LostAccess, NoLongerShared, nameOf } from './withme'
import SharedTodos from './SharedTodos.vue'
import './shared.css'

// A page, a deck or a list that someone else shares with the person, to look at (rounds v235 and v326). It is read from
// the other person's storage each time it opens and is never kept on this device, so a stopped share closes here.

const props = defineProps<{
  config: Config
  session: OAuthSession
  client: Client
  persona: Persona
  /** Replaces where the device copies are kept, for tests. */
  sync?: SyncOverrides
}>()

// The editor and the slides load only for a page or a deck.
const SharedPage = defineAsyncComponent(() => import('./SharedPage.vue'))
const SharedDeck = defineAsyncComponent(() => import('./SharedDeck.vue'))

const side = useSideList(props.client, { todos: true, decks: true, ...(props.sync === undefined ? {} : { sync: props.sync }) })
onMounted(() => side.start())
const phonePane = ref<'side' | 'main'>('main')

const suite = useSuite()
const shared = useShared()
// Nothing of someone else's stays on the screen once Folio may not read it: the person connects again first.
watch(() => shared.value?.state.list.state, (state) => {
  if (state === 'lost') suite.lose(false)
}, { immediate: true })
const address = ref('')
function read() {
  try {
    address.value = decodeURIComponent(window.location.hash.slice(1))
  }
  catch {
    address.value = ''
  }
  phonePane.value = 'main'
}
read()
onMounted(() => window.addEventListener('hashchange', read))
onBeforeUnmount(() => window.removeEventListener('hashchange', read))

const entry = computed(() => shared.value?.entries.find(each => each.key === address.value))
/** It is shared, and Folio could not find out what it is just now. */
const unread = computed(() => {
  const list = shared.value?.state.list
  return list?.state === 'failed' || (list?.state === 'ready' && list.unread?.includes(address.value) === true)
})
const opened = shallowRef<OpenedShared>()
/** `gone`: it is not shared any more. `unread`: it could not be read now, and still may be. */
const trouble = ref<'gone' | 'unread'>()
/** Counts what was asked for, so an answer for the thing before this one shows nothing. */
let asked = 0

async function open(which: SharedEntry) {
  const mine = ++asked
  trouble.value = undefined
  try {
    const read = await shared.value!.open(which)
    // The same words again leave the page as it stands, with its scroll and its open toggles.
    if (mine === asked && JSON.stringify(read) !== JSON.stringify(opened.value)) opened.value = read
  }
  catch (error) {
    if (mine !== asked || error instanceof LostAccess) return
    if (error instanceof NoLongerShared) close('gone')
    // What was read a moment ago stays when a second look fails for want of a network.
    else if (opened.value === undefined) trouble.value = 'unread'
  }
}
function close(why?: 'gone') {
  asked++
  opened.value = undefined
  trouble.value = why
}

watch(address, () => close(), { flush: 'sync' })
watch(() => [address.value, entry.value?.key, shared.value?.state.list.state, unread.value] as const, ([key, found, state, unknown], before) => {
  if (key === '' || state === undefined || state === 'loading' || state === 'lost') return
  if (found === undefined) {
    if (unknown) trouble.value = 'unread'
    else close('gone')
  }
  else if (found !== before?.[1] || opened.value === undefined) void open(entry.value!)
}, { immediate: true })

/** Back on this tab: what the other person changed meanwhile shows. */
function again() {
  if (document.visibilityState === 'visible' && entry.value !== undefined && opened.value !== undefined) void open(entry.value)
}
onMounted(() => document.addEventListener('visibilitychange', again))
onBeforeUnmount(() => document.removeEventListener('visibilitychange', again))

async function retry() {
  trouble.value = undefined
  await shared.value?.refresh()
  if (entry.value !== undefined) await open(entry.value)
  else if (unread.value) trouble.value = 'unread'
}

/** Folio may not see what is shared, so it cannot say whether this still is: where the person turns that on. */
const off = computed(() => shared.value?.state.list.state === 'off' ? shared.value.state.list.turnOn : undefined)
const title = computed(() => {
  const thing = opened.value
  if (thing === undefined) return entry.value === undefined ? undefined : nameOf(entry.value)
  return thing.kind === 'page' ? thing.page.title : thing.title
})
const by = computed(() => entry.value?.from === undefined ? 'Shared with you' : `Shared by ${entry.value.from}`)
const face = computed(() => (entry.value?.from ?? '').slice(1, 2).toUpperCase())
const picture = (iri: string) => shared.value!.picture(opened.value!.entry, iri)
</script>

<template>
  <FolioShell v-model:phone-pane="phonePane" :trail="title === undefined ? ['Shared with you'] : ['Shared with you', title]">
    <template #top>
      <p v-if="entry" class="shared-by">
        <span v-if="face" class="share-face" aria-hidden="true">{{ face }}</span>{{ by }} · You can look
      </p>
    </template>
    <main class="shared">
      <header class="shared-phone">
        <button type="button" @click="phonePane = 'side'">
          <Icon name="chevron-right" class="shared-back" />Pages
        </button>
      </header>
      <div v-if="off !== undefined" class="shared-state">
        <h1>Shared with you</h1>
        <p>See the lists, pages and decks people share with you.</p>
        <a class="shared-again" :href="off" target="_blank" rel="noopener">Turn on in Hypersona</a>
      </div>
      <div v-else-if="trouble === 'gone'" class="shared-state">
        <h1>This is no longer shared with you</h1>
        <p>The person who shared it can share it again.</p>
      </div>
      <div v-else-if="trouble === 'unread'" class="shared-state" role="alert">
        <h1>Folio could not read this</h1>
        <p>It is kept in the other person’s Hypersona, not on this device, so it needs a connection.</p>
        <button type="button" class="shared-again" @click="retry">
          Try again
        </button>
      </div>
      <div v-else-if="address === ''" class="shared-state">
        <h1>Shared with you</h1>
        <p>Pick something from the list to open it.</p>
      </div>
      <p v-else-if="opened === undefined" class="shared-wait" role="status">
        Opening…
      </p>
      <component :is="opened.kind === 'page' ? SharedPage : opened.kind === 'deck' ? SharedDeck : SharedTodos" v-else :key="opened.entry.key" :opened="(opened as never)" :picture="picture" :base="client.base">
        <p class="shared-by">
          <span v-if="face" class="share-face" aria-hidden="true">{{ face }}</span>{{ by }} · You can look
        </p>
      </component>
    </main>
  </FolioShell>
</template>
