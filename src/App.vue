<script setup lang="ts">
import type { Component } from 'vue'
import { computed, defineAsyncComponent, nextTick, provide, reactive, ref, shallowRef, onBeforeUnmount, onMounted, watch } from 'vue'
import { useOnline } from '@vueuse/core'
import type { OAuthSession, PersonaChangedDetail, Remembered, SessionStore, StartOptions } from '@hypersona-org/sdk'
import { PERSONA_CHANGED_EVENT, bearerFetch } from '@hypersona-org/sdk'
import BoardSkeleton from '@/components/BoardSkeleton.vue'
import type { OpenOptions } from '@/notebook'
import { LostAccess } from '@/notebook'
import type { Config, Persona } from '@/session'
import { clientFor, finish, isCallback, loadConfig, makeSession, persona as personaOf } from '@/session'
import type { FolioPartId } from '@/suite/parts'
import { PARTS, PATHS, isFolioPart, memoriesAccess, partOf } from '@/suite/parts'
import { backTo } from '@/sharing/share'
import { SHARED } from '@/sharing/shared'
import type { SharedWithYou } from '@/sharing/withme'
import { sharedWithYou } from '@/sharing/withme'
import type { Suite } from '@/suite/suite'
import { SUITE } from '@/suite/suite'
import { moveToNewVersion } from '@/suite/version'
import { night, show } from '@/suite/night'
import { forgetMemories } from '@/memories/memory'
import TasksApp from '@/tasks/TasksApp.vue'
import { WRITERS_KEY } from '@/tasks/writers'
import { Device, disconnectsElsewhere } from '@/suite/device'
import type { Left } from '@/suite/last'
import { sendOpen } from '@/suite/copies'
import { LAST_CHANGES, sendLast, unsentOpen, within } from '@/suite/last'
import { Owed } from '@/suite/owed'
import { Tabs } from '@/suite/tabs'
import UnsentDialog from '@/suite/UnsentDialog.vue'
import SignedOut from '@/signed-out/SignedOut.vue'
import { legalName } from '@/legal/path'

/**
 * A part's own chunk, loaded when the part opens. A page kept by an older service worker asks for the chunk of its own
 * build, which a release has removed from the server: the page then moves to the newer build (suite/version.ts)
 * instead of staying blank.
 */
function chunk(loader: () => Promise<Component | { default: Component }>): Component {
  return defineAsyncComponent({
    loader,
    onError(error, _retry, fail) {
      if (!moveToNewVersion()) fail()
      else console.warn('Folio: a part of the app could not load, opening the newer version', error)
    },
  })
}

/** The terms, privacy notice and providers at /legal: loaded only when that address is opened. */
const LegalPage = chunk(() => import('@/legal/LegalPage.vue'))

/** The root component of each part of Folio. */
const ROOTS: Record<FolioPartId, Component> = {
  home: chunk(() => import('@/home/HomeApp.vue')),
  tasks: TasksApp,
  // Loaded only on the docs part, so Tasks does not download the editor.
  docs: chunk(() => import('@/docs/DocsApp.vue')),
  // Marp and CodeMirror load only on the slides host.
  slides: chunk(() => import('@/slides/SlidesApp.vue')),
  memories: chunk(() => import('@/memories/MemoriesApp.vue')),
  shared: chunk(() => import('@/sharing/SharedApp.vue')),
}

const props = withDefaults(defineProps<{
  /** Replace `fetch`, for tests. */
  fetch?: typeof fetch
  /** Where the session is kept between page loads. Default: this tab's session storage. */
  store?: SessionStore
  /** Where the app keeps where the to-dos live, so the next open is quicker. Default: this browser's local storage. */
  remember?: Remembered
  /** Sends the browser to Hypersona. Replaced in tests. */
  go?: (href: string) => void
  /**
   * How often the to-dos are read again while no live stream is open, in milliseconds. 0 turns it off. Default: the
   * SDK's, 30 seconds.
   */
  refreshMs?: number
  /** Replaces where the device copy and the outbox are kept, for tests. */
  sync?: OpenOptions['sync']
  /** Picks the part instead of `/config.json`, for a local run (`?part=docs`, `VITE_PART`) and tests. */
  part?: string
}>(), {
  go: (href: string) => window.location.assign(href),
  refreshMs: undefined,
})

type Phase = 'starting' | 'welcome' | 'ready' | 'lost' | 'legal'

/** How long the app waits before opening again after Hypersona could not be reached. */
const RETRY_MS = 10_000

const phase = ref<Phase>('starting')
/** The legal document the address asks for (/legal/terms). It needs no connection, so nothing below runs for it. */
const legal = typeof window === 'undefined' ? undefined : legalName(window.location.pathname)
/** Back from Hypersona with a code: the part's frame shows while the connection finishes. */
const connecting = typeof window !== 'undefined' && isCallback(window.location.href)
/** Where the part the person connects from is kept during the trip to Hypersona, which sends them back to `/`. */
const FROM_KEY = 'folio.connect.from'
const AT_KEY = 'folio.connect.at'
/** The part this page is about to show, before the config is read: the way back from Hypersona is always the root. */
const going: FolioPartId = connecting ? keptFrom() ?? 'home' : partOf(window.location.pathname)
const note = ref<string>()
const busy = ref(false)
const config = shallowRef<Config>()
const session = shallowRef<OAuthSession>()
const who = shallowRef<Persona>()
/** The persona the person just switched to, for the "Now working in" note. */
const switchedTo = ref<string>()
/** What parts clear on this device before a disconnect. */
const forgets: (() => unknown)[] = []
const finishes: (() => Promise<unknown> | undefined)[] = []
/** The deletes that the parts not on screen left. */
let owed: Owed | undefined

/** What Folio keeps on this device, over all its parts and personas. */
const device = () => new Device(memory(), props.sync)
const here = computed(() => config.value?.part ?? going)
const partInfo = computed(() => PARTS[here.value])
const root = computed(() => ROOTS[here.value])
// The first page and the legal texts are drawn by day only.
watch([night, phase, partInfo], () => show(night.value && legal === undefined && phase.value !== 'welcome', partInfo.value.background), { immediate: true })
const client = computed(() => config.value && session.value && who.value
  ? clientFor(config.value, session.value, who.value, props.fetch)
  : undefined)

/**
 * What other people share with the person, for the sidebar and the page that opens it. It lives as long as the connection
 * in this persona does, in memory only: a disconnect, a lost connection or another persona drops it.
 */
const shared = shallowRef<SharedWithYou>()
provide(SHARED, shared)
watch(() => phase.value === 'ready' ? who.value?.id : undefined, (on) => {
  shared.value?.forget()
  shared.value = on === undefined || config.value === undefined || session.value === undefined || who.value === undefined
    ? undefined
    : sharedWithYou(config.value, session.value, who.value, props.fetch)
}, { flush: 'sync' })
onBeforeUnmount(() => shared.value?.forget())

function storage(): SessionStore | undefined {
  if (props.store !== undefined) return props.store
  try {
    // Local storage keeps the connection when an installed app is closed and opened again, also without a network.
    return window.localStorage
  }
  catch {
    return undefined
  }
}

function memory(): Remembered | undefined {
  if (props.remember !== undefined) return props.remember
  try {
    return window.localStorage
  }
  catch {
    return undefined
  }
}

function override(): string | undefined {
  if (props.part !== undefined) return props.part
  const asked = new URL(window.location.href).searchParams.get('part') ?? import.meta.env.VITE_PART
  return typeof asked === 'string' && asked !== '' ? asked : undefined
}

/** The persona another part of the suite opened this one with (`?persona=`), taken out of the address. */
function handedOver(): string | undefined {
  const url = new URL(window.location.href)
  const id = url.searchParams.get('persona')
  if (id === null) return undefined
  url.searchParams.delete('persona')
  window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`)
  return /^[a-z0-9-]{1,64}$/.test(id) ? id : undefined
}

onMounted(async () => {
  // Back from Hypersona's share page, which answers on Folio's root: open the part and the thing the share started from.
  const back = backTo(window.location.href)
  if (back !== undefined) window.history.replaceState(null, '', back)
  try {
    config.value = await loadConfig(props.fetch, override(), window.location.pathname)
    if (legal !== undefined) {
      phase.value = 'legal'
      return
    }
    // One page serves every part: the tab takes the part's name. An installed part takes it from its manifest.
    document.title = PARTS[config.value.part].name
    session.value = openSession(config.value)
    await device().finish(config.value.issuer)
    if (isCallback(window.location.href)) {
      const href = window.location.href
      // The code is single use: take it out of the address bar before anything else happens. Hypersona sends every
      // part back to Folio's root; the part the person connected from opens again.
      const from = cameFrom()
      const asked = askedMemoriesIn()
      window.history.replaceState(null, '', from === undefined ? window.location.pathname : `${PATHS[from]}${cameAt()}`)
      if (from !== undefined && props.part === undefined) config.value = { ...config.value, part: from }
      const left = personaOf(session.value)
      if (await finish(session.value, href) === 'denied') {
        note.value = 'Access wasn’t granted. Connect again when you’re ready.'
      }
      else {
        const now = personaOf(session.value)?.id
        keepUnfinished(asked !== undefined && now !== asked ? now : undefined)
        // The memories of the persona Folio leaves go from this device: once Folio works in another one, it cannot find
        // out that the person took the access to them back.
        if (left !== undefined && left.id !== now) void forgetMemories(clientFor(config.value, session.value, left, props.fetch), props.sync).catch(() => undefined)
      }
    }
    else {
      // Opened from another part's switcher: connect to the same persona, unless this one already is.
      const hint = handedOver()
      if (hint !== undefined && personaOf(session.value)?.id !== hint) {
        await connect(undefined, hint)
        return
      }
    }
    open()
  }
  catch (error) {
    // A legal document is the same text whichever part this is, so it shows even when the settings cannot be read.
    if (legal !== undefined) phase.value = 'legal'
    else fail(error)
  }
})

function openSession(to: Config): OAuthSession {
  const opened = makeSession(to, window.location.origin, storage(), props.fetch)
  opened.addEventListener(PERSONA_CHANGED_EVENT, (event) => {
    // A new page loads the new persona's data only, so nothing of the old one is left to clear.
    switchedTo.value = (event as CustomEvent<PersonaChangedDetail>).detail.connection.name ?? 'another persona'
  })
  return opened
}

function open() {
  who.value = session.value ? personaOf(session.value) : undefined
  if (who.value !== undefined && who.value.id === unfinished()) {
    // Offered, not sent on: Back from Hypersona would otherwise bring the person straight there again.
    const { name } = who.value
    note.value ??= `You picked ${name ?? 'another persona'} for your memories. Connect Folio to ${name ?? 'it'} to carry on.`
    phase.value = 'welcome'
    return
  }
  phase.value = config.value && session.value && who.value ? 'ready' : 'welcome'
  if (phase.value === 'ready' && config.value !== undefined) {
    // An address that Folio does not know opens Home, and says so.
    if (config.value.part === 'home' && window.location.pathname !== PATHS.home) window.history.replaceState(null, '', PATHS.home)
    if (who.value !== undefined) device().opened(who.value.id, who.value.name)
    finishOthers()
  }
}

function finishOthers() {
  owed?.close()
  if (client.value === undefined || config.value === undefined || session.value === undefined || who.value === undefined) return
  owed = new Owed(client.value, who.value.id, config.value.part, { fetch: bearerFetch(session.value, config.value.issuer, props.fetch), remember: memory(), sync: props.sync })
  owed.start()
}
onBeforeUnmount(() => owed?.close())

/** Hands over what the person did last in any part, such as words typed just now or a delete that still offers Undo. */
const finishAll = () => Promise.allSettled([owed?.finish(), ...finishes.map(finish => finish())])

/** Sends that before Folio goes to Hypersona for another persona, and waits a few seconds for it. */
const lastChanges = () => within(LAST_CHANGES, finishAll())

/** This tab among the open tabs of Folio: another one that disconnects asks what this one still has. */
const tabs = new Tabs(async () => {
  const on = who.value
  if (on === undefined || !['ready', 'lost'].includes(phase.value)) return []
  // Its answer has to be there before the other tab stops waiting.
  await within(LAST_CHANGES - 500, finishAll().then(() => sendOpen(on.id)))
  return unsentOpen()
})
onBeforeUnmount(() => tabs.close())

/**
 * Set once Connect sent the browser to Hypersona. The pending request it saved must still be there when Hypersona sends
 * the person back, so nothing on this page may end the session after that (THU-586).
 */
let leaving = false

/**
 * The person came back from Hypersona with Back, and the browser showed this page again as it was (back/forward cache).
 * The trip is over, so a lost connection counts again.
 */
function shownAgain(event: PageTransitionEvent) {
  if (event.persisted) leaving = false
}

onMounted(() => window.addEventListener('pageshow', shownAgain))
onBeforeUnmount(() => window.removeEventListener('pageshow', shownAgain))

/**
 * True when what a part reports is about a connection that already ended here: the person disconnected (the part is
 * gone, and its last reads may still come back refused) or Connect is under way. Ending the session then would drop the
 * pending request, and Hypersona's answer would find "No authorization is in progress". Between the press and the trip
 * (`busy`) it would make Connect itself fail.
 */
function pastConnection(): boolean {
  return busy.value || leaving || phase.value === 'welcome'
}

/**
 * Ends a connection Hypersona no longer takes. The person may have turned Folio off there, so the memories kept on this
 * device go, whichever part finds out. A change to one that was still waiting goes with them. Connect again goes back
 * to the same persona.
 */
function endSession() {
  const ending = session.value
  if (config.value === undefined || ending === undefined) return
  const on = who.value ?? personaOf(ending)
  if (on !== undefined) void forgetMemories(clientFor(config.value, ending, on, props.fetch), props.sync).catch(() => undefined)
  ending.disconnect({ keepPersona: true })
}

function lose(onScreen: boolean) {
  if (pastConnection()) return
  owed?.close()
  endSession()
  // With data on screen it stays, dimmed; with nothing to show yet, the person starts again. Memories do not stay: their
  // copy on this device is gone, so the page could not keep a change made on it.
  const stays = onScreen && config.value?.part !== 'memories'
  phase.value = stays ? 'lost' : 'welcome'
  if (!stays) {
    note.value = `${partInfo.value.name} lost its connection. Connect again to carry on.`
  }
}

/**
 * Hypersona could not be reached, or answered that it is busy or restarting: no network, a server going through a
 * rollout, a 5xx or a 429. The connection is still good, so it is kept.
 */
function unreachable(error: unknown): boolean {
  if (error instanceof TypeError) return true
  const status = (error as { status?: unknown } | null)?.status
  return typeof status === 'number' && (status >= 500 || status === 429 || status === 408)
}

/** Where the app counts its tries to open again, so a fault that is not the network does not reload forever. */
const RETRIES_KEY = 'folio.retries'
/** Tries in a row before the app stops and shows the error. About a minute at RETRY_MS. */
const MAX_RETRIES = 6

/** Counts one more try, unless the last one was long ago. False once the tries are used up. */
function mayTryAgain(): boolean {
  try {
    const kept = JSON.parse(window.sessionStorage.getItem(RETRIES_KEY) ?? 'null') as { count?: unknown, at?: unknown } | null
    const recent = typeof kept?.at === 'number' && Date.now() - kept.at < RETRY_MS * MAX_RETRIES * 2
    const count = recent && typeof kept?.count === 'number' ? kept.count : 0
    if (count >= MAX_RETRIES) return false
    window.sessionStorage.setItem(RETRIES_KEY, JSON.stringify({ count: count + 1, at: Date.now() }))
  }
  catch {
    // No session storage: try again; the reload is the browser's to stop.
  }
  return true
}

/** Opens the app again once Hypersona may be back: when the network returns, or after a short wait. */
function tryAgainSoon() {
  if (typeof window === 'undefined') return
  const again = () => window.location.reload()
  if (navigator.onLine === false) window.addEventListener('online', again, { once: true })
  else window.setTimeout(again, RETRY_MS)
}

function fail(error: unknown) {
  if (error instanceof LostAccess) {
    lose(false)
    return
  }
  phase.value = 'welcome'
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false
  if (unreachable(error) && config.value === undefined) {
    // Not even this app's own settings could be read: offline before the app was kept on this device.
    if (offline || mayTryAgain()) {
      note.value = 'This app can’t reach the network right now. It opens again once you’re back online.'
      tryAgainSoon()
      return
    }
  }
  else if (unreachable(error) && session.value !== undefined && personaOf(session.value) !== undefined) {
    // A network blip or a server restart is no reason to make the person connect again.
    if (offline || mayTryAgain()) {
      note.value = `${partInfo.value.name} can’t reach Hypersona right now. You’re still connected; it tries again in a moment.`
      tryAgainSoon()
      return
    }
    // Tried for a while: the fault may be the app's own. Say what it is, and keep the connection.
    note.value = `That didn’t work: ${error instanceof Error ? error.message : String(error)}`
    return
  }
  endSession()
  note.value = `That didn’t work: ${error instanceof Error ? error.message : String(error)}`
}

function rememberPart() {
  try {
    if (config.value !== undefined) window.sessionStorage.setItem(FROM_KEY, config.value.part)
    window.sessionStorage.setItem(AT_KEY, window.location.hash)
  }
  catch {
    // No session storage: the person comes back to Home.
  }
}

/** The part Connect started from, once: the key is cleared as it is read. */
function cameFrom(): FolioPartId | undefined {
  const from = keptFrom()
  try {
    window.sessionStorage.removeItem(FROM_KEY)
  }
  catch {
    // Nothing was kept then either.
  }
  return from
}

/** The page, list or deck that a link named when it was opened before Folio was connected, once. */
function cameAt(): string {
  try {
    const at = window.sessionStorage.getItem(AT_KEY)
    window.sessionStorage.removeItem(AT_KEY)
    return at ?? ''
  }
  catch {
    return ''
  }
}

function keptFrom(): FolioPartId | undefined {
  try {
    const from = window.sessionStorage.getItem(FROM_KEY)
    return isFolioPart(from) ? from : undefined
  }
  catch {
    return undefined
  }
}

/** The persona a trip that asks for memories alone started in, kept as FROM_KEY is. */
const ASKED_KEY = 'folio.connect.memories'

function rememberAsk(personaId: string | undefined) {
  try {
    if (personaId === undefined) window.sessionStorage.removeItem(ASKED_KEY)
    else window.sessionStorage.setItem(ASKED_KEY, personaId)
  }
  catch {
    // No session storage: another persona picked there is not noticed, and Connect puts it right.
  }
}

function askedMemoriesIn(): string | undefined {
  try {
    const asked = window.sessionStorage.getItem(ASKED_KEY) ?? undefined
    window.sessionStorage.removeItem(ASKED_KEY)
    return asked
  }
  catch {
    return undefined
  }
}

/**
 * The approval page for memories lets the person pick another persona. Folio may then use memories there and nothing
 * else, so no part opens until Connect has asked for the rest. Kept beside the session, for a reload and other tabs.
 */
const UNFINISHED_KEY = 'folio.connect.unfinished'

function unfinished(): string | undefined {
  try {
    return storage()?.getItem(UNFINISHED_KEY) ?? undefined
  }
  catch {
    return undefined
  }
}

function keepUnfinished(personaId: string | undefined) {
  try {
    if (personaId === undefined) storage()?.removeItem(UNFINISHED_KEY)
    else storage()?.setItem(UNFINISHED_KEY, personaId)
  }
  catch {
    // Not kept: the parts say what they miss, and Connect puts it right.
  }
}

/** `ask` is Switch persona: Hypersona asks which persona, with the current one marked. */
const connect = (persona?: 'ask', loginHint?: string) =>
  leave(session.value, persona === 'ask' ? { persona } : loginHint === undefined ? {} : { loginHint })

/**
 * Asks for memories alone, in the persona in use. The connection stays as it is until Hypersona answers, and after a no.
 */
async function allowMemories() {
  if (config.value === undefined) return
  // Both sessions keep one record: a refresh of the tokens that ends after the ask could drop the ask from it.
  await session.value?.fresh().catch(() => undefined)
  const asking = makeSession(config.value, window.location.origin, storage(), props.fetch, memoriesAccess())
  await leave(asking, {}, who.value?.id)
}

/**
 * Sends the browser to Hypersona, which sends the person back to this part. `memoriesIn` is the persona in use when the
 * trip asks for memories alone.
 */
async function leave(from: OAuthSession | undefined, how: StartOptions, memoriesIn?: string) {
  if (!from || busy.value) return
  busy.value = true
  note.value = undefined
  try {
    rememberPart()
    rememberAsk(memoriesIn)
    // The person may pick another persona there, and Folio can then change nothing in this one.
    if (phase.value === 'ready') await lastChanges()
    const request = await from.start(how)
    leaving = true
    props.go(request.href)
  }
  catch (error) {
    fail(error)
  }
  finally {
    busy.value = false
  }
}

/** True while a disconnect sends what Folio still has. */
const sending = ref(false)
/** What a disconnect would lose, while Folio asks about it. */
const left = shallowRef<Left>()
const online = useOnline()
const offline = computed(() => !online.value)

/** Set when the person chose to stay: a disconnect that still sends ends nothing after that. */
let stays = false
/** How long Folio waits before it tries again while it asks, in ms. Each time twice as long, up to the last one. */
const AGAIN = [1000, 30_000] as const
let wait: number = AGAIN[0]
let retry: ReturnType<typeof setTimeout> | undefined
onBeforeUnmount(() => clearTimeout(retry))

/** The person presses Disconnect. */
function pressed() {
  stays = false
  wait = AGAIN[0]
  void disconnect()
}

/** The person chose to stay connected, here or in the other persona. */
function stay() {
  stays = true
  clearTimeout(retry)
  left.value = undefined
}

/** Sends what can still be sent, and asks only when something is left (HYP-442). */
async function disconnect() {
  const on = client.value
  clearTimeout(retry)
  if (sending.value || on === undefined || config.value === undefined || session.value === undefined) return
  sending.value = true
  try {
    const last = await sendLast({
      client: on, device: device(), tabs, finish: finishAll, connected: phase.value === 'ready',
      fetch: bearerFetch(session.value, config.value.issuer, props.fetch), remember: memory(), sync: props.sync,
    })
    // The connection ended meanwhile, here or in another tab.
    if (client.value !== on || phase.value === 'welcome' || stays) return
    if (last.unsent.length === 0 && last.silent === 0) return end()
    left.value = last
    // On a slow line it is only late: Folio goes on sending, and disconnects once all is stored.
    if (offline.value || phase.value !== 'ready' || !last.unsent.some(each => !each.refused && !each.stays && each.persona === on.persona)) return
    retry = setTimeout(() => void disconnect(), wait)
    wait = Math.min(wait * 2, AGAIN[1])
  }
  catch (error) {
    // The person can always disconnect, and hears that Folio does not know what is lost.
    console.warn('Folio could not look for what is not sent yet', error)
    if (!stays) left.value = { unsent: [], silent: 0 }
  }
  finally {
    sending.value = false
  }
}
// The network came back while Folio asks: it sends what waited, and disconnects as the person wanted.
watch(offline, (now) => {
  if (!now && left.value !== undefined) void disconnect()
})

/** Changes wait in another persona only: Hypersona is asked for that one. */
function switchToLeft() {
  const there = left.value?.unsent[0]?.persona
  stay()
  if (there !== undefined && config.value !== undefined) void connect(undefined, `${config.value.issuer}/p/${there}/storage`)
}

/** Ends the connection and takes everything of Folio off this device. */
function end() {
  clearTimeout(retry)
  left.value = undefined
  finishes.length = 0
  owed?.close()
  // Whichever part this is, nothing of any part stays on this device, and changes that still wait go too. The open part
  // clears its own first; the others are not loaded, so Folio clears them.
  const own = Promise.allSettled(forgets.splice(0).map(async forget => forget()))
  const ended = client.value
  // Before the other tabs hear of it: they look whether there is a connection (`endedElsewhere`).
  session.value?.disconnect()
  if (ended !== undefined && config.value !== undefined) void device().forget(ended.base, ended.persona, config.value.part, own)
  // Tasks and Docs keep these, and Folio may have opened on another part.
  memory()?.removeItem(WRITERS_KEY)
  showWelcome()
}

function showWelcome() {
  who.value = undefined
  note.value = undefined
  phase.value = 'welcome'
}

/**
 * The person disconnected in another tab: this one stops too, and keeps nothing here again. A tab that slept hears it
 * late, and the person may have connected again since: what that connection keeps on this device stays, and is shown.
 */
async function endedElsewhere(event: StorageEvent) {
  const on = who.value
  if (on === undefined || config.value === undefined || !disconnectsElsewhere(event)) return
  const since = openSession(config.value)
  const again = personaOf(since) !== undefined
  const own = forgets.splice(0)
  finishes.length = 0
  clearTimeout(retry)
  left.value = undefined
  owed?.close()
  if (!again) own.forEach(forget => void forget())
  session.value = since
  showWelcome()
  await nextTick()
  // A page that closes can leave its last words.
  device().forgetNotes([on.id])
  if (again) open()
}
onMounted(() => window.addEventListener('storage', endedElsewhere))
onBeforeUnmount(() => window.removeEventListener('storage', endedElsewhere))

function manage() {
  window.open(`${config.value?.issuer}/admin/apps`, '_blank', 'noopener')
}

const suite = reactive({
  config: computed(() => config.value!),
  session: computed(() => session.value!),
  persona: computed(() => who.value!),
  part: partInfo,
  lost: computed(() => phase.value === 'lost'),
  busy,
  switchedTo,
  sending,
  lose: (onScreen: boolean) => lose(onScreen),
  // A part's error after its connection ended here is not shown, and does not end the session again.
  fail: (error: unknown) => {
    if (!pastConnection()) fail(error)
  },
  connect: () => void connect(),
  allowMemories: () => void allowMemories(),
  another: () => void connect('ask'),
  manage,
  disconnect: pressed,
  onDisconnect: (forget: () => unknown) => { forgets.push(forget) },
  beforeDisconnect: (finish: () => Promise<unknown> | undefined) => { finishes.push(finish) },
}) as unknown as Suite
provide(SUITE, suite)

/** Passed on to Folio Tasks, for tests. */
const tasksOptions = computed(() => ({ remember: memory(), refreshMs: props.refreshMs, sync: props.sync, fetch: props.fetch }))
</script>

<template>
  <div class="app" :class="[`part-${here}`, { 'folio-part': phase !== 'welcome' && (config === undefined ? connecting : partInfo.folio) }]">
    <LegalPage v-if="phase === 'legal'" :name="legal ?? ''" :part="config?.part ?? 'home'" :config="config" />
    <SignedOut v-else-if="phase === 'welcome'" :config="config" :part="config === undefined || config.part === 'memories' || config.part === 'shared' ? 'home' : config.part" :note="note" :busy="busy" @connect="connect()" />
    <component
      :is="root"
      v-else-if="(phase === 'ready' || phase === 'lost') && config && session && who && client"
      :key="who.id"
      :config="config"
      :session="session"
      :client="client"
      :persona="who"
      v-bind="config.part === 'tasks' ? tasksOptions : { sync: props.sync }"
    />
    <BoardSkeleton v-else-if="connecting && here === 'tasks'" />
    <p v-else class="starting" role="status" :aria-label="`Opening ${partInfo.name}`" />
    <UnsentDialog
      v-if="left !== undefined && who !== undefined"
      :left="left"
      :persona="who.id"
      :name-of="id => device().nameOf(id)"
      :offline="offline"
      :lost="phase === 'lost'"
      :sending="sending"
      @keep="stay"
      @another="switchToLeft"
      @disconnect="end"
    />
  </div>
</template>
