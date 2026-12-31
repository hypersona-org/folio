<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useEventListener } from '@vueuse/core'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import FolioMark from './FolioMark.vue'
import QuickSwitcher from './QuickSwitcher.vue'
import ShortcutsList from './ShortcutsList.vue'
import Icon from '@/components/Icon.vue'
import type { PartId } from './parts'
import type { StoredDetails } from './stored'
import type { Finder, SwitcherGroup } from './switcher'
import { found } from './switcher'
import { PARTS } from './parts'
import { partHref, useSuite } from './suite'
import PersonaSwitcher from './PersonaSwitcher.vue'
import { returned, withoutOutcome } from '@/sharing/share'
import '@/sharing/share.css'
import docsIcon from './icons/docs.svg'
import folder from './icons/folder.svg'
import info from './icons/info.svg'
import memoriesIcon from './icons/memories.svg'
import slidesIcon from './icons/slides.svg'
import tasksIcon from './icons/tasks.svg'
import userplus from './icons/userplus.svg'

// The Folio sidebar and top bar of the approved frames (v43 Tasks board 372:125, v45 Docs 384:10656, and round v59 for
// the top bar, 497:9228): wordmark, persona, the app switcher and the part's own pages. The part fills the main area.

const props = withDefaults(defineProps<{
  /**
   * Where the open thing is in the persona's storage, shown in the top bar: its folders, and last its own name. A view
   * that is no place in storage, such as Today, gives its name alone and no `details`.
   */
  trail?: string[]
  /** With it the last entry of `trail` opens the details of the stored thing. */
  details?: StoredDetails
  /**
   * What the quick switcher finds in this part for what is typed: its own things and what it can make. The shell adds
   * the other apps.
   */
  finder?: Finder
  /** Shows the persona menu's raw data switch, for a part that has one. */
  rawSwitch?: boolean
  rawData?: boolean
  /** Online state of the part, shown under the persona name. */
  offline?: boolean
  /** On a phone one pane shows at a time: the sidebar or the main area. */
  phonePane?: 'side' | 'main'
}>(), { trail: () => [], rawSwitch: false, rawData: false, offline: false, phonePane: 'main' })

defineEmits<{ 'raw-data': [value: boolean] }>()

const suite = useSuite()

const APPS: { id: PartId, label: string, icon: string, tile: string }[] = [
  { id: 'tasks', label: 'Tasks', icon: tasksIcon, tile: 'purple' },
  { id: 'docs', label: 'Docs', icon: docsIcon, tile: 'green' },
  { id: 'slides', label: 'Slides', icon: slidesIcon, tile: 'pink' },
  { id: 'memories', label: 'Memories', icon: memoriesIcon, tile: 'violet' },
]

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
const apps = computed(() => APPS.map(app => ({
  ...app,
  current: suite.config.part === app.id,
  href: suite.config.part === app.id ? undefined : partHref(suite.config, app.id, suite.persona),
})))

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
defineExpose({ search: () => { if (!suite.lost) searching.value = true } })

const TILE = { tasks: 'purple', docs: 'green', slides: 'pink', memories: 'violet' } as const
function find(query: string): SwitcherGroup[] {
  const others = apps.value
    .filter(app => app.href !== undefined && found(`Open ${app.label}`, query))
    .map(app => ({ id: `app-${app.id}`, title: `Open ${app.label}`, hint: 'App', tile: TILE[app.id as keyof typeof TILE], href: app.href }))
  const keys = !phone() && found('Keyboard shortcuts', query)
    ? [{ id: 'shortcuts', title: 'Keyboard shortcuts', tile: 'plus' as const, keys: '?', run: () => { shortcuts.value = true } }]
    : []
  // The shortcuts row closes the app's own actions, as in the frame; an app without any still gets it.
  const own = (props.finder?.(query) ?? []).map(group => ({ ...group, items: [...group.items] }))
  const actions = own.find(group => group.label === 'Actions')
  if (actions === undefined) own.push({ label: 'Actions', items: keys })
  else actions.items.push(...keys)
  return [...own, { label: 'Apps', items: others }]
}

</script>

<template>
  <div class="folio" :class="[`phone-${phonePane}`, { lost: suite.lost }]">
    <nav class="folio-side" :aria-label="`${PARTS[suite.config.part].name} and your pages`">
      <div class="folio-brand">
        <p class="folio-wordmark">
          <FolioMark />
          <span>folio</span>
        </p>
        <PersonaSwitcher
          app-name="Folio"
          :persona-name="personaName"
          :lost="suite.lost"
          :offline="offline"
          :raw-switch="rawSwitch"
          :raw-data="rawData"
          @another="suite.another()"
          @manage="suite.manage()"
          @raw-data="$emit('raw-data', $event)"
          @disconnect="suite.disconnect()"
        />
      </div>

      <button type="button" class="folio-nav folio-search" :disabled="suite.lost" aria-haspopup="dialog" @click="searching = true">
        <Icon name="search" :size="16" />
        <span class="folio-nav-name">Search</span>
      </button>
      <QuickSwitcher v-model:open="searching" :find="find" />
      <ShortcutsList v-model:open="shortcuts" />

      <p class="folio-label">
        Apps
      </p>
      <ul class="folio-apps">
        <li v-for="app in apps" :key="app.id">
          <span v-if="app.current" class="folio-nav current" aria-current="page">
            <span class="folio-tile" :class="app.tile"><img :src="app.icon" alt="" width="12" height="12"></span>
            <span class="folio-nav-name">{{ app.label }}</span>
          </span>
          <a v-else-if="app.href" class="folio-nav" :href="app.href">
            <span class="folio-tile" :class="app.tile"><img :src="app.icon" alt="" width="12" height="12"></span>
            <span class="folio-nav-name">{{ app.label }}</span>
          </a>
          <span v-else class="folio-nav unavailable" :title="`${app.label} does not run here`">
            <span class="folio-tile" :class="app.tile"><img :src="app.icon" alt="" width="12" height="12"></span>
            <span class="folio-nav-name">{{ app.label }}</span>
          </span>
        </li>
      </ul>

      <template v-if="$slots.pages">
        <p class="folio-label">
          Pages
        </p>
        <slot name="pages" />
      </template>

      <span class="folio-spacer" />
      <p class="folio-nav folio-invite">
        <img :src="userplus" alt="" width="16" height="16">
        <span class="folio-nav-name">Invite people</span>
        <span class="folio-soon">Soon</span>
      </p>
    </nav>

    <Teleport to="body">
      <div v-if="shared" class="share-toast" role="status">
        Shared. They see it once they accept.
      </div>
    </Teleport>

    <div class="folio-main">
      <header class="folio-top">
        <img v-if="details !== undefined || trail.length > 1" :src="folder" alt="" width="14" height="14">
        <template v-for="(step, index) in trail" :key="index">
          <span v-if="index > 0" class="folio-crumb" aria-hidden="true">/</span>
          <!-- A part can draw the last entry itself, such as a name to rename in place (Slides, Figma v67); the
               details then open from the icon beside it. -->
          <slot v-if="$slots.crumb && index === trail.length - 1" name="crumb" :step="step" />
          <Popover v-if="details !== undefined && index === trail.length - 1" @update:open="copied = false">
            <PopoverTrigger v-if="$slots.crumb" class="folio-crumb folio-stored folio-stored-icon" :aria-label="`${step}, details`">
              <img :src="info" alt="" width="14" height="14">
            </PopoverTrigger>
            <PopoverTrigger v-else class="folio-crumb folio-stored" :aria-label="`${step}, details`">
              {{ step }}
              <img :src="info" alt="" width="14" height="14">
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
          <span v-else-if="!($slots.crumb && index === trail.length - 1)" class="folio-crumb" :class="{ 'is-here': index === trail.length - 1 }">{{ step }}</span>
        </template>
        <span class="folio-spacer" />
        <!-- A part's own controls for the open page, such as who is on it and its menu. -->
        <slot name="top" />
        <!-- The persona shows in the sidebar only (round v59): no avatar here. -->
        <slot name="actions" />
      </header>
      <slot />
    </div>
    <!-- A short note at the bottom, such as a delete with Undo. A phone shows one pane at a time: it stands over both. -->
    <slot name="note" />
  </div>
</template>
