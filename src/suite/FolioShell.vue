<script setup lang="ts">
import { computed, onMounted, onScopeDispose, ref } from 'vue'
import { useEventListener } from '@vueuse/core'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import FolioMark from './FolioMark.vue'
import QuickSwitcher from './QuickSwitcher.vue'
import ShortcutsList from './ShortcutsList.vue'
import Icon from '@/components/Icon.vue'
import type { PartId } from './parts'
import type { StoredDetails } from './stored'
import { night, turn } from './night'
import type { Finder, SwitcherGroup, SwitcherItem } from './switcher'
import { DO, found, shortcutLabel } from './switcher'
import type { Place, Things } from './find'
import { findThings, recentThings } from './find'
import { PARTS } from './parts'
import { partHref, useSuite } from './suite'
import PersonaSwitcher from './PersonaSwitcher.vue'
import { useSide } from './side'
import PageList from '@/docs/PageList.vue'
import type { Page } from '@/docs/pages'
import { newPageHash } from '@/docs/pages'
import { returned, withoutOutcome } from '@/sharing/share'
import SharedList from '@/sharing/SharedList.vue'
import { KIND_ICONS, sharedHref, useShared } from '@/sharing/shared'
import { nameOf } from '@/sharing/withme'
import '@/sharing/share.css'

// The Folio sidebar of round v326 (1550:1208): Find, the places, the pages, and the persona at the bottom. On a phone the
// sidebar is a drawer, and a bar at the bottom holds the places a thumb needs most. The top bar is that of round v59
// (497:9228). The part fills the main area.

/** A step of the trail that can be pressed, such as the page that the open one is in. */
interface Crumb { name: string, icon?: string, open: () => void }

const props = withDefaults(defineProps<{
  /**
   * Where the open thing is in the persona's storage, shown in the top bar: its folders, and last its own name. A view
   * that is no place in storage, such as Today, gives its name alone and no `details`. A `Crumb` opens what it names.
   */
  trail?: (string | Crumb)[]
  /** With it the last entry of `trail` opens the details of the stored thing. */
  details?: StoredDetails
  /**
   * What Find has in this part for what is typed: its own things, which open in place, and what it can make. The shell
   * adds what lives in the other parts.
   */
  finder?: Finder
  /** What Find looks through besides, in a part that reads the other parts' things for itself. */
  things?: Things
  /** Shows the persona menu's raw data switch, for a part that has one. */
  rawSwitch?: boolean
  rawData?: boolean
  /** Online state of the part, shown under the persona name. */
  offline?: boolean
  /** How many to-dos are due today or before, where the part knows it. */
  due?: number
  /** The part has more than its first screen: its own place in the sidebar then goes back there. */
  startable?: boolean
  /** On a phone: whether the sidebar lies over the main area. */
  phonePane?: 'side' | 'main'
}>(), { trail: () => [], rawSwitch: false, rawData: false, offline: false, startable: false, phonePane: 'main' })

const emit = defineEmits<{ 'raw-data': [value: boolean], 'update:phonePane': [pane: 'side' | 'main'], 'new-page': [], 'start': [] }>()

const suite = useSuite()
/** The pages and the count of due to-dos, in a part that does not read them for itself. */
const side = useSide()
/** What other people share with the person. */
const withYou = useShared()
onMounted(() => withYou.value?.start())
const dueNow = computed(() => props.due ?? side?.state.due)

/** The places of the sidebar, in the order of the approved screens (v326). The pages of Docs stand under them. */
const PLACES = [
  { id: 'home', label: 'Home', icon: 'home' },
  { id: 'tasks', label: 'To-dos', icon: 'todos' },
  { id: 'slides', label: 'Slides', icon: 'deck' },
  { id: 'memories', label: 'Memories', icon: 'spark' },
] as const
/** What Find opens from another part. */
const APPS = [
  { id: 'home', label: 'Home', icon: 'home' },
  { id: 'tasks', label: 'To-dos', icon: 'todos' },
  { id: 'docs', label: 'Pages', icon: 'page' },
  { id: 'slides', label: 'Slides', icon: 'deck' },
  { id: 'memories', label: 'Memories', icon: 'spark' },
] as const

const personaName = computed(() => suite.persona.name ?? 'Your persona')

/**
 * Back from Hypersona's confirm page (round v235, 1253:312): says it was shared, once, and cleans the address bar. The
 * way back does not say with whom (the person may have picked someone else there), so the toast names no one.
 */
const shared = ref(false)
onMounted(() => {
  const back = returned(window.location.href, suite.config.issuer)
  if (new URL(window.location.href).searchParams.has('outcome')) window.history.replaceState(null, '', withoutOutcome(window.location.href))
  if (back?.outcome !== 'sent') return
  shared.value = true
  setTimeout(() => {
    shared.value = false
  }, 6000)
})
const copied = ref(false)

/** Copies the stored thing's address, for a person who wants to find it in Hypersona or hand it to an agent. */
async function copyAddress() {
  if (props.details?.address === undefined) return
  try {
    await navigator.clipboard.writeText(props.details.address)
    copied.value = true
  }
  catch {
    // The browser refused the clipboard, for example without the permission: say nothing was copied by saying nothing.
    copied.value = false
  }
}
/** What a place in the sidebar or the bar of a phone is: a link to another part, or a button back to the start of this one. */
const placeAs = (id: PartId) => hrefOf(id) !== undefined ? 'a' : props.startable && suite.config.part === id ? 'button' : 'span'
function toStart(id: PartId) {
  if (placeAs(id) === 'button') emit('start')
}
const hrefOf = (id: PartId) => suite.config.part === id ? undefined : partHref(suite.config, id, suite.persona)
const places = computed(() => PLACES.map(place => ({ ...place, current: suite.config.part === place.id, href: hrefOf(place.id) })))
const pagesHref = computed(() => hrefOf('docs'))
const pageLink = (page: Page) => `${pagesHref.value}#${encodeURIComponent(page.resource ?? page.key)}`
/** Where a new page starts: Docs opens it at once. In Docs itself the part hears `new-page`. */
const newPageHref = computed(() => pagesHref.value === undefined ? undefined : `${pagesHref.value}${newPageHash()}`)

/** On a wide screen the sidebar can go away, and stays away on this device until the person brings it back. */
const FOLDED_KEY = 'folio.sidebar'
const folded = ref(readFolded())
function readFolded(): boolean {
  try {
    return window.localStorage.getItem(FOLDED_KEY) === 'hidden'
  }
  catch {
    return false
  }
}
function fold(away: boolean) {
  folded.value = away
  try {
    if (away) window.localStorage.setItem(FOLDED_KEY, 'hidden')
    else window.localStorage.removeItem(FOLDED_KEY)
  }
  catch {
    // Storage is full or closed: the sidebar then stays this way for this page only.
  }
}

/** The bar at the bottom of a phone goes while the person types: the keyboard needs the room. */
const typing = ref(false)
const FIELDS = 'input:not([type="checkbox"], [type="radio"], [type="range"]), textarea, [contenteditable="true"], [contenteditable=""]'
let back: ReturnType<typeof setTimeout> | undefined
function typingIn(to: EventTarget | null) {
  clearTimeout(back)
  if ((to as Element | null)?.matches?.(`${FIELDS}, .typing-bar`) === true) typing.value = true
  // A tap on a button ends the typing before the tap lands. The bar comes after that, or it would take the tap itself.
  else if (typing.value) back = setTimeout(() => { typing.value = false }, 150)
}
useEventListener(document, 'focusin', event => typingIn(event.target))
useEventListener(document, 'focusout', event => typingIn(event.relatedTarget))
onScopeDispose(() => clearTimeout(back))

/** Escape puts the drawer of a phone away. What lies over the drawer closes first, so it is looked at before that hears the key. */
useEventListener(document, 'keydown', (event: KeyboardEvent) => {
  if (event.key !== 'Escape' || props.phonePane !== 'side' || (event.target as Element | null)?.matches?.(FIELDS) === true) return
  if (document.querySelector('[role="dialog"], [role="menu"]') === null) emit('update:phonePane', 'main')
}, { capture: true })

/** The quick switcher: the Search row or Ctrl or Cmd K opens it, from anywhere in the app, also from a text field. */
const searching = ref(false)
useEventListener(window, 'keydown', (event: KeyboardEvent) => {
  if (event.key.toLowerCase() !== 'k' || !(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return
  // An editor that took the keys keeps them: in a Docs page Ctrl K opens the link field (v54), not this box too.
  if (event.defaultPrevented) return
  if (suite.lost) return
  event.preventDefault()
  searching.value = !searching.value
})

/** The list of keyboard shortcuts (v60): the switcher's last action opens it, and so does ? when nobody is typing. */
const shortcuts = ref(false)
/** A phone has no keys: its switcher leaves the hints for keys out (496:9288), and so the list of them. */
const phone = () => globalThis.matchMedia?.('(max-width: 899px)').matches === true
useEventListener(window, 'keydown', (event: KeyboardEvent) => {
  if (event.key !== '?' || event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) return
  const target = event.target as HTMLElement | null
  if (target?.closest?.('input, textarea, select, [contenteditable=""], [contenteditable="true"], [role="dialog"], [role="menu"]')) return
  if (document.querySelector('[role="dialog"]') !== null || phone()) return
  event.preventDefault()
  shortcuts.value = true
})

// A part's own phone header opens the switcher too (496:9228): a phone shows no sidebar with its Search row.
// Home's own find field opens it as well.
defineExpose({ search: () => { if (!suite.lost) searching.value = true } })

const placeOf: Place = (part, id) => {
  const base = hrefOf(part)
  return base === undefined ? undefined : `${base}#${encodeURIComponent(id)}`
}

const turnTo = computed(() => night.value ? 'Light colours' : 'Dark colours')

/** What can be done from anywhere: a new page, light or dark, and on a computer the list of keys. */
function doable(own: readonly SwitcherItem[], query: string): SwitcherItem[] {
  const items: SwitcherItem[] = [...own]
  if (newPageHref.value !== undefined) items.push({ id: 'new-page', title: query === '' ? 'New page' : `New page “${query}”`, icon: 'plus', href: query === '' ? newPageHref.value : `${pagesHref.value}${newPageHash(query)}` })
  if (found(`Light or dark ${turnTo.value}`, query)) items.push({ id: 'look', title: turnTo.value, icon: night.value ? 'sun' : 'moon', run: turn })
  if (!phone() && found('Keyboard shortcuts', query)) items.push({ id: 'shortcuts', title: 'Keyboard shortcuts', icon: 'keys', keys: '?', run: () => { shortcuts.value = true } })
  return items
}

/** Things of other parts that stand under Recent, after those of this part. */
const RECENT_ELSEWHERE = 4

function find(query: string): SwitcherGroup[] {
  const own = props.finder?.(query) ?? []
  const groups = own.filter(group => group.label !== DO).map(group => ({ ...group, items: [...group.items] }))
  const things = props.things ?? side?.things
  if (things !== undefined && query !== '') groups.push(...findThings(things, query, placeOf))
  else if (things !== undefined) {
    const recent = groups.find(group => group.label === 'Recent')
    if (recent === undefined) groups.push({ label: 'Recent', items: recentThings(things, placeOf, 8, true) })
    else recent.items.push(...recentThings(things, placeOf, RECENT_ELSEWHERE))
  }
  if (query !== '') {
    const items = (withYou.value?.entries ?? [])
      .filter(entry => found(`${nameOf(entry)} ${entry.from ?? ''}`, query))
      .map(entry => ({ id: `shared-${entry.key}`, title: nameOf(entry), hint: entry.from, icon: KIND_ICONS[entry.kind], href: sharedHref(entry) }))
    groups.push({ label: 'Shared with you', items })
  }
  const others = APPS
    .map(app => ({ id: `app-${app.id}`, title: `Open ${app.label}`, icon: app.icon, href: hrefOf(app.id) }))
    .filter(app => app.href !== undefined && found(app.title, query))
  return [...groups, { label: DO, items: doable(own.find(group => group.label === DO)?.items ?? [], query) }, { label: 'Go to', items: others }]
}

</script>

<template>
  <div class="folio" :class="[`phone-${phonePane}`, { 'lost': suite.lost, 'no-side': folded, typing }]">
    <nav class="folio-side" :aria-label="`${PARTS[suite.config.part].name} and your pages`">
      <div class="folio-brand">
        <p class="folio-wordmark">
          <FolioMark :size="24" />
          <span>folio</span>
        </p>
        <button type="button" class="folio-tool folio-fold" aria-label="Hide the sidebar" title="Hide the sidebar" @click="fold(true)">
          <Icon name="sidebar" />
        </button>
      </div>

      <div class="folio-list">
        <button type="button" class="folio-nav folio-search" :disabled="suite.lost" aria-haspopup="dialog" @click="searching = true">
          <Icon name="search" />
          <span class="folio-nav-name">Find</span>
          <kbd aria-hidden="true">{{ shortcutLabel() }}</kbd>
        </button>
        <QuickSwitcher v-model:open="searching" :find="find" />
        <ShortcutsList v-model:open="shortcuts" />

        <ul class="folio-apps">
          <li v-for="place in places" :key="place.id">
            <component
              :is="placeAs(place.id)"
              :type="placeAs(place.id) === 'button' ? 'button' : undefined"
              class="folio-nav"
              :class="{ current: place.current, unavailable: !place.current && place.href === undefined }"
              :href="place.href"
              :aria-current="place.current ? 'page' : undefined"
              :title="!place.current && place.href === undefined ? `${place.label} does not run here` : undefined"
              @click="toStart(place.id)"
            >
              <Icon :name="place.icon" />
              <span class="folio-nav-name">{{ place.label }}</span>
              <span v-if="place.id === 'tasks' && dueNow" class="folio-due">{{ dueNow }}<span class="switcher-hidden"> due</span></span>
            </component>
            <div v-if="place.current && $slots.own" class="folio-own">
              <slot name="own" />
            </div>
          </li>
        </ul>

        <div class="folio-label">
          <a v-if="pagesHref !== undefined" :href="pagesHref">Pages</a>
          <span v-else>Pages</span>
          <button v-if="suite.config.part === 'docs'" type="button" class="folio-tool folio-add" aria-label="New page" title="New page" @click="emit('new-page')">
            <Icon name="plus" :size="16" />
          </button>
          <a v-else-if="newPageHref !== undefined" class="folio-tool folio-add" :href="newPageHref" aria-label="New page" title="New page">
            <Icon name="plus" :size="16" />
          </a>
        </div>
        <slot name="pages">
          <PageList v-if="side !== undefined && pagesHref !== undefined && side.state.pages.length > 0" :folders="side.state.folders" :pages="side.state.pages" :home="side.state.home" :link="pageLink" />
          <a v-else-if="pagesHref !== undefined" class="folio-nav" :href="pagesHref">
            <Icon name="page" />
            <span class="folio-nav-name">All pages</span>
          </a>
        </slot>
        <SharedList />
      </div>

      <div class="folio-me">
        <PersonaSwitcher
          app-name="Folio"
          :persona-name="personaName"
          :lost="suite.lost"
          :offline="offline"
          :sending="suite.sending"
          :raw-switch="rawSwitch"
          :raw-data="rawData"
          @another="suite.another()"
          @manage="suite.manage()"
          @raw-data="emit('raw-data', $event)"
          @disconnect="suite.disconnect()"
        />
        <button type="button" class="folio-tool" :aria-label="turnTo" :title="turnTo" @click="turn">
          <Icon :name="night ? 'sun' : 'moon'" />
        </button>
      </div>
    </nav>
    <button v-if="phonePane === 'side'" type="button" class="folio-away" aria-label="Close the sidebar" @click="emit('update:phonePane', 'main')" />

    <Teleport to="body">
      <div v-if="shared" class="share-toast" role="status">
        Shared. They see it once they accept.
      </div>
    </Teleport>

    <div class="folio-main">
      <header class="folio-top">
        <button v-if="folded" type="button" class="folio-tool folio-unfold" aria-label="Show the sidebar" title="Show the sidebar" @click="fold(false)">
          <Icon name="sidebar" />
        </button>
        <Icon v-if="details !== undefined || trail.length > 1" name="folder" :size="14" />
        <template v-for="(step, index) in trail" :key="index">
          <span v-if="index > 0" class="folio-crumb" aria-hidden="true">/</span>
          <!-- A part can draw the last entry itself, such as a name to rename in place (Slides, Figma v67); the
               details then open from the icon beside it. -->
          <button v-if="typeof step !== 'string'" type="button" class="folio-crumb folio-crumb-open" @click="step.open()">
            <span v-if="step.icon" aria-hidden="true">{{ step.icon }} </span>{{ step.name }}
          </button>
          <slot v-else-if="$slots.crumb && index === trail.length - 1" name="crumb" :step="step" />
          <Popover v-if="details !== undefined && index === trail.length - 1" @update:open="copied = false">
            <PopoverTrigger v-if="$slots.crumb" class="folio-crumb folio-stored folio-stored-icon" :aria-label="`${step}, details`">
              <Icon name="info" :size="14" />
            </PopoverTrigger>
            <PopoverTrigger v-else class="folio-crumb folio-stored" :aria-label="`${step}, details`">
              {{ step }}
              <Icon name="info" :size="14" />
            </PopoverTrigger>
            <PopoverContent class="folio-details" aria-label="Details">
              <h2>Details</h2>
              <dl>
                <template v-for="[label, value] in details.rows" :key="label">
                  <dt>{{ label }}</dt>
                  <dd>{{ value }}</dd>
                </template>
              </dl>
              <p v-if="details.address !== undefined" class="folio-details-actions">
                <button type="button" @click="copyAddress">
                  Copy address
                </button>
                <span v-if="copied" role="status">Copied</span>
              </p>
            </PopoverContent>
          </Popover>
          <span v-else-if="typeof step === 'string' && !($slots.crumb && index === trail.length - 1)" class="folio-crumb" :class="{ 'is-here': index === trail.length - 1 }">{{ step }}</span>
        </template>
        <span class="folio-spacer" />
        <!-- A part's own controls for the open page, such as who is on it and its menu. -->
        <slot name="top" />
        <!-- The persona shows in the sidebar only (round v59): no avatar here. -->
        <slot name="actions" />
      </header>
      <slot />
    </div>
    <nav v-show="!typing" class="folio-tabs" aria-label="Folio">
      <component :is="hrefOf('home') === undefined ? 'span' : 'a'" class="folio-tab" :class="{ current: suite.config.part === 'home' }" :href="hrefOf('home')" :aria-current="suite.config.part === 'home' ? 'page' : undefined">
        <Icon name="home" :size="21" />Home
      </component>
      <button type="button" class="folio-tab" :class="{ current: suite.config.part === 'docs' }" :aria-expanded="phonePane === 'side'" @click="emit('update:phonePane', 'side')">
        <Icon name="page" :size="21" />Pages
      </button>
      <button v-if="suite.config.part === 'docs'" type="button" class="folio-tab folio-tab-new" aria-label="New page" @click="emit('new-page')">
        <Icon name="plus" :size="22" />
      </button>
      <a v-else class="folio-tab folio-tab-new" :href="newPageHref" aria-label="New page">
        <Icon name="plus" :size="22" />
      </a>
      <component :is="placeAs('tasks')" :type="placeAs('tasks') === 'button' ? 'button' : undefined" class="folio-tab" :class="{ current: suite.config.part === 'tasks' }" :href="hrefOf('tasks')" :aria-current="suite.config.part === 'tasks' ? 'page' : undefined" @click="toStart('tasks')">
        <Icon name="todos" :size="21" />To-dos
      </component>
      <component :is="placeAs('slides')" :type="placeAs('slides') === 'button' ? 'button' : undefined" class="folio-tab" :class="{ current: suite.config.part === 'slides' }" :href="hrefOf('slides')" :aria-current="suite.config.part === 'slides' ? 'page' : undefined" @click="toStart('slides')">
        <Icon name="deck" :size="21" />Slides
      </component>
    </nav>
    <!-- A short note at the bottom, such as a delete with Undo. A phone shows one pane at a time: it stands over both. -->
    <slot name="note" />
  </div>
</template>
