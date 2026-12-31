<script setup lang="ts">
import ShareButton from '@/sharing/ShareButton.vue'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useTemplateRef, watch } from 'vue'
import { useEventListener, useMediaQuery } from '@vueuse/core'
import { useSideList } from '@/suite/side'
import { useSuite } from '@/suite/suite'
import type { Client, OAuthSession } from '@hypersona-org/sdk'
import { bearerFetch } from '@hypersona-org/sdk'
import type { Config, Persona } from '@/session'
import FolioShell from '@/suite/FolioShell.vue'
import type { StoredDetails } from '@/suite/stored'
import { Button } from '@/components/ui/button'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import AddMediaDialog from '@/suite/AddMediaDialog.vue'
import type { Chosen } from '@/suite/AddMediaDialog.vue'
import type { MediaKind } from '@/suite/media'
import { dataUrl } from '@/suite/bytes'
import { withoutLocation } from '@/suite/exif'
import { readableSize } from '@/suite/media'
import { addSlideAfter, appendToSlide, mediaMarkdown, parseDeck, setNotes, slideAt } from './deck'
import type { DecksOptions, DeckSummary } from './decks'
import { DECK_FOLDER } from './access'
import { Decks, LostAccess } from './decks'
import Icon from '@/components/Icon.vue'
import type { Finder } from '@/suite/switcher'
import { addressOf, excerpt, found, recents } from '@/suite/switcher'
import type { ShownMedia } from './render'
import { renderDeck } from './render'
import type { PlacedSuggestion, Suggestion } from './tracked'
import { apply, proposed } from './tracked'
import { printDeck } from './print'
import SlideRail from './SlideRail.vue'
import SlideFrame from './SlideFrame.vue'
import SuggestionBar from './SuggestionBar.vue'
import DeckPanel from './DeckPanel.vue'
import type { Attachment } from './DeckPanel.vue'
import MarkdownEditor from './MarkdownEditor.vue'
import PresentMode from './PresentMode.vue'
import PresenterView from './PresenterView.vue'
import type { Audience } from './audience'
import { openAudience } from './audience'
import PhoneSheet from './PhoneSheet.vue'
import NewDeckDialog from './NewDeckDialog.vue'
import LayoutPicker from './LayoutPicker.vue'
import type { LayoutKey, ThemeKey } from './templates'
import { addLayoutAfter, DECK_THEMES, renameDeck, setTheme, themeOf } from './templates'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { HeldDeletes, UNDO_FOR, heldKey } from '@/suite/held'
import { backdrop } from '@/suite/scrim'
import imageIcon from './icons/image.svg'
import videoIcon from './icons/video.svg'
import fileIcon from './icons/file.svg'
import embedIcon from './icons/embed.svg'
import cameraIcon from './icons/camera.svg'

// Folio Slides, built from the approved frames (Figma v45: Slides 384:10974, add media 386:116). A deck is one Markdown
// file in the Marp format; pictures, videos and PDFs are files of their own next to it, which the Markdown links to.
const props = withDefaults(defineProps<{
  config: Config
  session: OAuthSession
  client: Client
  persona: Persona
  /** The fetch that carries the app's token. Tests pass their own. */
  fetch?: typeof fetch
  /** Where the device copies and the outbox are kept. Tests pass their own. */
  sync?: DecksOptions['sync']
}>(), { fetch: undefined, sync: undefined })

const suite = useSuite()
const authorized = props.fetch ?? bearerFetch(props.session, props.client.base)
// Decks and suggestions are kept on this device by the SDK's sync: a change shows at once and is stored in the
// background, and a deck an agent writes shows without a reload.
const store = new Decks(props.client, authorized, {
  onLost: () => suite.lose(openKey.value !== undefined),
  ...(props.sync === undefined ? {} : { sync: props.sync }),
})
const decks = computed(() => store.state.decks)
/** The open deck's key. */
const openKey = ref<string>()
const deck = computed<DeckSummary | undefined>(() => (openKey.value === undefined ? undefined : store.find(openKey.value)))
/** Where uploads for the open deck go: the deck's own container, once the deck is stored. */
const container = ref<string>()
const text = ref('')
const current = ref(0)
const mode = ref<'slides' | 'markdown'>('slides')
/** Round v129: on a desktop the Markdown and the live slide sit side by side, and a deck opens that way. */
const split = computed(() => !phone.value && mode.value === 'markdown')
const pending = computed<Suggestion[]>(() => store.suggestionsOn(deck.value))
const media = shallowRef(new Map<string, ShownMedia>())
const sizes = ref(new Map<string, number>())
const thumbs = ref(new Map<string, string>())
const adding = ref<MediaKind>()
const presenting = ref(false)
/** The presenter view, while it is open: with the window for the audience, or alone on a phone. */
const presenter = shallowRef<{ audience?: Audience, alone: boolean }>()
const presenterView = ref<InstanceType<typeof PresenterView>>()
const status = ref<'loading' | 'ready' | 'empty' | 'failed'>('loading')
const notice = ref<string>()
const editingNotes = ref(false)
const menuOpen = ref(false)
const viewing = ref<Attachment>()
const viewerScrim = backdrop(() => { viewing.value = undefined })
const editor = ref<InstanceType<typeof MarkdownEditor>>()

let dirty = false
let saveTimer: ReturnType<typeof setTimeout> | undefined

const parsed = computed(() => parseDeck(text.value))
/** Where the open deck is in the persona's storage, for the top bar (round v59, 497:9228). */
const trail = computed(() => deck.value === undefined ? [DECK_FOLDER] : [DECK_FOLDER, parsed.value.title || 'Untitled deck'])
const stored = computed<StoredDetails | undefined>(() => deck.value === undefined
  ? undefined
  : {
      rows: [
        ['Title', parsed.value.title || 'Untitled deck'],
        ['Kind', 'Deck, a Markdown file'],
        ['Folder', `${props.persona.name ?? 'Your persona'} / ${DECK_FOLDER}`],
        ['Slides', String(parsed.value.slides.length)],
      ],
      ...(deck.value.resource === undefined ? {} : { address: deck.value.resource }),
    })
const preview = computed(() => proposed(text.value, pending.value))
const shown = computed(() => renderDeck(preview.value.markdown))
const plain = computed(() => renderDeck(text.value))
const proposedDeck = computed(() => parseDeck(preview.value.markdown))
const slideCount = computed(() => parsed.value.slides.length)
const marks = computed(() => preview.value.placed.filter(p => p.slide === current.value && !p.inNotes).map(p => p.mark))
const suggestedSlides = computed(() => new Set(preview.value.placed.map(p => p.slide)))
/** The suggestions in the order of the slides they are on, the notes last, as the bar under the slide steps through them. */
const inOrder = computed<PlacedSuggestion[]>(() => [...preview.value.placed].sort((a, b) => a.slide - b.slide || Number(a.inNotes) - Number(b.inNotes)))
/** The suggestion the person stepped to. It is the open one only while its slide shows. */
const stepped = ref<string>()
const reviewing = computed(() => {
  const here = inOrder.value.filter(p => p.slide === current.value)
  return here.find(p => p.suggestion.id === stepped.value) ?? here[0]
})
const reviewingAt = computed(() => (reviewing.value === undefined ? undefined : inOrder.value.indexOf(reviewing.value) + 1))

/** Goes to the next or the previous suggestion and shows its slide, and from the last goes on to the first. */
function step(by: 1 | -1) {
  const all = inOrder.value
  if (all.length === 0) return
  // From a slide without a suggestion, next is the first one after it and previous the last one before it.
  const earlier = all.filter(p => p.slide < current.value).length
  const from = reviewingAt.value === undefined ? earlier - (by === 1 ? 1 : 0) : reviewingAt.value - 1
  const next = all[(from + by + all.length) % all.length]!
  stepped.value = next.suggestion.id
  current.value = next.slide
}

/** The panel with the deck's files and every suggestion. It is closed until the person opens it from the deck's menu. */
const panelOpen = ref(false)
const panelShown = computed(() => !phone.value && !split.value && panelOpen.value)

function togglePanel() {
  panelOpen.value = !panelShown.value
  if (panelOpen.value) mode.value = 'slides'
}

/** From the Markdown view: the first suggestion on its slide, or the panel when none fits the deck any more. */
function reviewSuggestions() {
  mode.value = 'slides'
  const first = inOrder.value[0]
  if (first === undefined) panelOpen.value = true
  else current.value = first.slide
}

const author = computed(() => parsed.value.author)
const agentName = computed(() => pending.value.find(s => s.author !== undefined)?.author ?? 'Your assistant')
/**
 * On a phone the shell shows the deck list or the deck, one at a time. Slides opens on the decks
 * (round v59, 496:9228): the first deck opens behind them, and shows once it is tapped or a link names it.
 */
const pane = ref<'side' | 'main'>('side')

// The phone layout of the approved v53 frames (462:8883 and after): the slide first, a strip of slides under it, one
// row of controls at the bottom, and sheets for inserting and for the deck panel.
const phone = useMediaQuery('(max-width: 899px)')
if (!phone.value) mode.value = 'markdown'
const sheet = ref<'insert' | 'deck'>()
const deckTab = ref<'suggestions' | 'attachments' | 'about'>('suggestions')
const phoneMenu = ref(false)
/** The Share sheet of the deck on a phone, opened from the More menu (round v235, 1253:324). */
const phoneShare = useTemplateRef<{ openSheet: () => void }>('phoneShare')
useEventListener(window, 'pointerdown', (event: PointerEvent) => {
  if ((event.target as Element | null)?.closest?.('.more-wrap') == null) phoneMenu.value = false
})
useEventListener(window, 'keydown', (event: KeyboardEvent) => {
  if (event.key === 'Escape') phoneMenu.value = false
})
const addingTab = ref<'hypersona' | 'link'>('hypersona')
/** In the Markdown view on a phone, the small slide above the editor can be hidden while typing. */
const previewHidden = ref(false)
const typing = ref(false)
/**
 * Where the row of Markdown keys starts, from the top of the layout viewport: the bottom of the visible area, which ends
 * at the keyboard, less the row's own height. Only the visual viewport is read. `window.innerHeight` shrinks with the
 * keyboard on some phones (iOS Safari among them), so a distance measured from it put the row behind the keyboard.
 */
const keysTop = ref<number>()
const keysBar = ref<HTMLElement>()
const photoInput = ref<HTMLInputElement>()
const photoBusy = ref(false)

/** The current slide's notes, with what a suggestion adds marked, for the notes box when it is not being edited. */
const notesParts = computed(() => {
  const notes = proposedDeck.value.slides[current.value]?.notes ?? ''
  const inserted = preview.value.placed.filter(p => p.slide === current.value && p.inNotes).map(p => p.mark.inserted).filter(Boolean)
  const parts: { text: string, tracked: boolean }[] = []
  let rest = notes
  for (const mark of inserted) {
    const at = rest.indexOf(mark)
    if (at === -1) continue
    parts.push({ text: rest.slice(0, at), tracked: false }, { text: mark, tracked: true })
    rest = rest.slice(at + mark.length)
  }
  parts.push({ text: rest, tracked: false })
  return parts.filter(p => p.text !== '')
})
const notes = computed(() => parsed.value.slides[current.value]?.notes ?? '')

const attachments = computed<Attachment[]>(() => {
  const seen = new Map<string, Attachment>()
  parsed.value.slides.forEach((slide) => {
    slide.media.forEach((iri) => {
      const known = media.value.get(iri)
      const kind = known?.kind ?? kindInText(slide.text, iri)
      const entry = seen.get(iri) ?? { iri, kind, name: known?.name ?? lastPart(iri), slides: [] }
      if (!entry.slides.includes(slide.index + 1)) entry.slides.push(slide.index + 1)
      const size = sizes.value.get(iri)
      const thumbnail = thumbs.value.get(iri)
      seen.set(iri, { ...entry, ...(size === undefined ? {} : { size: readableSize(size) }), ...(thumbnail === undefined ? {} : { thumbnail }) })
    })
  })
  return [...seen.values()]
})

function lastPart(iri: string): string {
  return decodeURIComponent(new URL(iri).pathname.split('/').filter(Boolean).pop() ?? iri)
}

function kindInText(slideText: string, iri: string): MediaKind {
  const escaped = iri.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const image = new RegExp(`!\\[([^\\]]*)\\]\\(\\s*<?${escaped}`).exec(slideText)
  if (image === null) return 'file'
  return /^video\b/i.test(image[1] ?? '') ? 'video' : 'image'
}

/** Fetches, with the app's token, the media the deck links to that live in this persona's storage. */
async function loadMedia() {
  const wanted = attachments.value.filter(a => a.iri.startsWith(`${props.client.base}/`) && !media.value.has(a.iri))
  for (const attachment of wanted) {
    const next = new Map(media.value)
    next.set(attachment.iri, { kind: attachment.kind, name: attachment.name })
    media.value = next
    const [details, blob] = await Promise.all([
      store.media.details(attachment.iri).catch(() => ({} as { title?: string })),
      attachment.kind === 'file' ? Promise.resolve(undefined) : store.media.bytes(attachment.iri).catch(() => undefined),
    ])
    const url = blob === undefined ? undefined : attachment.kind === 'video' ? URL.createObjectURL(blob) : await dataUrl(blob)
    const done = new Map(media.value)
    done.set(attachment.iri, { kind: attachment.kind, name: details.title ?? attachment.name, ...(url === undefined ? {} : { url }) })
    media.value = done
    if (blob !== undefined) sizes.value = new Map(sizes.value).set(attachment.iri, blob.size)
    if (attachment.kind === 'image' && url !== undefined) thumbs.value = new Map(thumbs.value).set(attachment.iri, url)
  }
}

watch(() => attachments.value.map(a => a.iri).join(' '), () => void loadMedia())

function openDeck(key: string) {
  flush()
  openKey.value = key
  text.value = store.markdown(key)
  current.value = 0
  dirty = false
  status.value = 'ready'
}

/** Resolves once the decks are there. */
let opening: Promise<void> = Promise.resolve()
async function load() {
  try {
    opening = store.open()
    void held.resume(opening)
    await opening
    // Folio Docs links a page to a deck by the deck's address after the #.
    let wanted = ''
    try {
      wanted = typeof window === 'undefined' ? '' : decodeURIComponent(window.location.hash.slice(1))
    }
    catch {
      // A hash that is not a valid address: open the first deck.
    }
    const linked = decks.value.find(d => wanted !== '' && (d.resource === wanted || d.key === wanted))
    // The decks on this device show before the server answers, and the person may already be in one, or have made one.
    // Keep them there: opening the first deck again put them back on slide 1 of another deck while they typed.
    const already = openKey.value === undefined ? undefined : store.find(openKey.value)
    if (already !== undefined && (linked === undefined || linked.key === already.key)) {
      if (linked !== undefined) pane.value = 'main'
      status.value = 'ready'
      return
    }
    const first = linked ?? decks.value[0]
    if (first === undefined) {
      status.value = 'empty'
      return
    }
    // A link from Folio Docs names a deck: show it, as a link to a list does in Tasks.
    if (linked !== undefined) pane.value = 'main'
    openDeck(first.key)
  }
  catch (error) {
    if (error instanceof LostAccess) {
      suite.lose(false)
      status.value = 'failed'
      return
    }
    // The first read failed, as when the browser went offline while it ran (THU-675). A deck the person made or opened
    // in the meantime is on this device: keep it on screen. The sync reads again once the browser is back online.
    const kept = openKey.value === undefined ? decks.value[0] : store.find(openKey.value)
    if (kept === undefined) {
      status.value = 'failed'
      return
    }
    if (openKey.value === undefined) openDeck(kept.key)
    status.value = 'ready'
  }
}

// Templates, themes and the deck menu of Figma v67: a new deck starts from a starter in a theme, a new slide from a
// layout, and the deck can be renamed, given another theme, or deleted.
/** The New deck dialog, with the name the quick switcher typed, while it is open. */
const making = ref<{ name?: string }>()
/** The layout picker, while it is open: after which slide it adds (none: at the end), and the card it sits beside. */
const picking = ref<{ after?: number, anchor?: DOMRect }>()
/** The deck just deleted, while the note at the bottom offers Undo. The delete itself waits as long (THU-1436). */
const deleted = ref<{ key: string, title: string }>()
let deletedTimer: ReturnType<typeof setTimeout> | undefined
const held = new HeldDeletes(heldKey('slides', props.persona.id), store.holder)
/** The name being typed in the top bar, or on a phone in the rename sheet, while the deck is renamed. */
const renaming = ref<string>()
const renameEmpty = ref(false)
const renameField = ref<HTMLInputElement>()
const themeSheet = ref(false)
const theme = computed<ThemeKey>(() => themeOf(text.value))
const deckName = computed(() => parsed.value.title || 'Untitled deck')

/** The pane to go back to when the new-deck sheet closes without a deck. */
let paneBeforeMaking: 'side' | 'main' = 'main'

function newDeck(name?: string) {
  menuOpen.value = false
  phoneMenu.value = false
  // The sheet lives with the deck: on a phone, New deck in the deck list shows that pane, or the sheet stays hidden.
  paneBeforeMaking = pane.value
  pane.value = 'main'
  making.value = name === undefined ? {} : { name }
}

function cancelMaking() {
  making.value = undefined
  pane.value = paneBeforeMaking
}

function makeDeck(name: string, markdown: string) {
  making.value = undefined
  pane.value = 'main'
  flush()
  openDeck(store.create(name, markdown).key)
}

function openPicker(after: number | undefined, anchor?: DOMRect) {
  picking.value = { ...(after === undefined ? {} : { after }), ...(anchor === undefined ? {} : { anchor }) }
}

/** Adds the slide picked in the layout picker, and shows it. */
function addPicked(layout: LayoutKey | 'blank') {
  const after = picking.value?.after ?? slideCount.value - 1
  picking.value = undefined
  edit(layout === 'blank' ? addSlideAfter(text.value, after) : addLayoutAfter(text.value, after, layout))
  current.value = Math.min(after + 1, slideCount.value - 1)
}

function startRename() {
  if (deck.value === undefined) return
  menuOpen.value = false
  phoneMenu.value = false
  renaming.value = parsed.value.title
  renameEmpty.value = false
  void nextTick(() => {
    renameField.value?.focus()
    renameField.value?.select()
  })
}

/** Saves the typed name. An empty name is not saved: the field stays, says so, and Esc brings the old name back. */
function saveRename(leaving = false) {
  const name = renaming.value
  if (name === undefined) return
  if (name.trim() === '') {
    if (leaving) renaming.value = undefined
    else renameEmpty.value = true
    return
  }
  renaming.value = undefined
  edit(renameDeck(text.value, name))
  flush()
}

function cancelRename() {
  renaming.value = undefined
  renameEmpty.value = false
}

function chooseTheme(key: ThemeKey) {
  themeSheet.value = false
  edit(setTheme(text.value, key))
  flush()
}

/**
 * Deletes the open deck's file; the pictures and files it links to stay. The list then opens the next deck, or says
 * there are none.
 */
function deleteDeck() {
  menuOpen.value = false
  phoneMenu.value = false
  const gone = deck.value
  if (gone === undefined) return
  // What was typed last is in the deck that Undo brings back.
  flush()
  endDelete()
  deleted.value = { key: gone.key, title: deckName.value }
  deletedTimer = setTimeout(endDelete, UNDO_FOR)
  held.hold(gone.resource ?? gone.key)
}

/** The note goes, and with it the time to undo. */
function endDelete() {
  clearTimeout(deletedTimer)
  deleted.value = undefined
  held.commit()
}

function undoDelete() {
  const last = deleted.value
  clearTimeout(deletedTimer)
  deleted.value = undefined
  if (last !== undefined && held.undo() && store.find(last.key) !== undefined) openDeck(last.key)
}

/** What the quick switcher finds in Folio Slides: the decks by name, and a new deck. */
const recent = recents('slides')
/** What Home offers to go on with: pages and decks together, by address. */
const goOnWith = recents('home')
watch(() => deck.value?.resource, address => { if (address !== undefined) goOnWith.touch(address) }, { immediate: true })

const finder: Finder = (query) => {
  const hits = decks.value
    .map(d => ({ d, named: found(d.title, query), inside: excerpt(store.markdown(d.key), query) }))
    .filter(each => each.named || each.inside !== undefined)
  // Nothing typed: the decks opened last on this device come first, as Recent.
  const matching = (query === '' ? recent.sort(hits, each => each.d.key) : hits).slice(0, 8).map(({ d, named, inside }) => ({
    id: `deck-${d.key}`,
    title: d.title,
    // Found by its title: a deck. Found by the text of a slide: the words around what was typed.
    hint: named ? 'Deck' : inside,
    tile: 'pink' as const,
    address: addressOf(d.resource ?? d.key),
    run: () => {
      pane.value = 'main'
      recent.touch(d.key)
      openDeck(d.key)
    },
  }))
  const make = (title?: string) => () => {
    pane.value = 'main'
    newDeck(title)
  }
  const actions = query === ''
    ? [{ id: 'new-deck', title: 'New deck', tile: 'plus' as const, run: make() }]
    : [{ id: 'new-deck-named', title: `New deck “${query}”`, tile: 'plus' as const, run: make(query) }]
  return [{ label: query === '' ? 'Recent' : 'Decks', items: matching }, { label: 'Actions', items: actions }]
}

function edit(next: string) {
  if (next === text.value) return
  text.value = next
  dirty = true
  clearTimeout(saveTimer)
  saveTimer = setTimeout(flush, 700)
}

/** Hands what the person changed to the sync now, if anything. The SDK stores it in the background. */
function flush() {
  clearTimeout(saveTimer)
  if (!dirty || openKey.value === undefined) return
  dirty = false
  store.save(openKey.value, text.value)
}

// A change made elsewhere, such as an agent writing the deck, shows when the person is not typing.
watch(() => store.state.changes, () => {
  const key = openKey.value
  if (key === undefined) {
    // The first read from the server, or another app, brought a deck: open it.
    const first = decks.value[0]
    if (first !== undefined && status.value !== 'loading') openDeck(first.key)
    return
  }
  if (store.find(key) === undefined) {
    // The deck was deleted elsewhere: open another one.
    const first = decks.value[0]
    if (first === undefined) status.value = 'empty'
    else openDeck(first.key)
    return
  }
  const state = store.state.saves[key]
  if (state === 'conflict') {
    store.keepStored(key)
    notice.value = 'This deck changed somewhere else while you were editing. Folio shows the newest version; your last change was not saved.'
  }
  else if (state === 'failed') {
    notice.value = 'Hypersona did not take your last change to this deck. Folio shows the deck as it is stored.'
    store.keepStored(key)
  }
  const stored = store.markdown(key)
  if (!dirty && stored !== text.value) {
    text.value = stored
    current.value = Math.max(0, Math.min(current.value, parseDeck(stored).slides.length - 1))
  }
})

watch(() => deck.value?.resource, async (resource) => {
  container.value = undefined
  if (resource !== undefined) container.value = await store.containerOf(resource).catch(() => undefined)
}, { immediate: true })

/** Applies the change to the deck, then removes the suggestion: the deck itself never holds one. */
function accept(suggestion: Suggestion) {
  edit(apply(text.value, suggestion))
  flush()
  store.dismiss(suggestion)
}

function reject(suggestion: Suggestion) {
  store.dismiss(suggestion)
}

function acceptAll() {
  const all = [...pending.value]
  edit(proposed(text.value, all).markdown)
  flush()
  all.forEach(s => store.dismiss(s))
}

function onNotes(value: string) {
  edit(setNotes(text.value, current.value, value))
}

function onCursor(position: number) {
  current.value = slideAt(parsed.value, position)
}

function insertMedia(chosen: Chosen) {
  adding.value = undefined
  const line = chosen.kind === 'link' ? `[${chosen.name}](${chosen.iri})` : mediaMarkdown(chosen.kind, chosen.iri, chosen.name, chosen.alt)
  if (chosen.kind !== 'link') {
    const next = new Map(media.value)
    next.delete(chosen.iri)
    media.value = next
  }
  if (mode.value === 'markdown' && editor.value !== undefined) editor.value.insert(`\n${line}\n`)
  else edit(appendToSlide(text.value, current.value, line))
}

function go(step: number) {
  current.value = Math.max(0, Math.min(current.value + step, slideCount.value - 1))
}

function openInsert(kind: MediaKind, tab: 'hypersona' | 'link' = 'hypersona') {
  sheet.value = undefined
  addingTab.value = tab
  adding.value = kind
}

function openDeckSheet(tab: 'suggestions' | 'attachments' | 'about') {
  deckTab.value = tab
  sheet.value = 'deck'
}

/**
 * A photo taken with the phone's camera is stored next to the deck like an upload, then put on the slide. Where it was
 * taken is dropped first: the deck may be shown to others (THU-536).
 */
async function onPhoto(list: FileList | null) {
  const file = list?.[0]
  if (photoInput.value !== undefined) photoInput.value.value = ''
  sheet.value = undefined
  if (file === undefined || container.value === undefined) return
  photoBusy.value = true
  try {
    const photo = await withoutLocation(file)
    const stored = await store.media.upload(container.value, photo, photo.name || 'Photo.jpg')
    insertMedia({ iri: stored.iri, kind: 'image', name: stored.name, alt: '' })
  }
  catch {
    notice.value = 'Folio could not store this photo in your Hypersona.'
  }
  finally {
    photoBusy.value = false
  }
}

let swipeStart: { x: number, y: number } | undefined

function onSlideTouchStart(event: TouchEvent) {
  const touch = event.touches[0]
  swipeStart = touch === undefined ? undefined : { x: touch.clientX, y: touch.clientY }
}

/** A sideways swipe of 40 px or more on the slide moves one slide, as in present mode. */
function onSlideTouchEnd(event: TouchEvent) {
  const touch = event.changedTouches[0]
  if (swipeStart === undefined || touch === undefined) return
  const dx = touch.clientX - swipeStart.x
  const dy = touch.clientY - swipeStart.y
  swipeStart = undefined
  if (Math.abs(dx) >= 40 && Math.abs(dx) > Math.abs(dy)) go(dx < 0 ? 1 : -1)
}

function onViewport() {
  const viewport = window.visualViewport
  const height = keysBar.value?.offsetHeight ?? 0
  keysTop.value = viewport === null || viewport === undefined ? undefined : Math.max(0, viewport.offsetTop + viewport.height - height)
}

// The row appears when typing starts, before the keyboard's resize may arrive: place it at once.
watch(typing, () => void nextTick(onViewport))

const subtitle = computed(() => {
  if (offline.value) return 'Offline · saved on this phone'
  if (pending.value.length > 0) return `${agentName.value} suggested ${pending.value.length} ${pending.value.length === 1 ? 'change' : 'changes'}`
  return 'Saved'
})

function view(attachment: Attachment) {
  const shownMedia = media.value.get(attachment.iri)
  if (attachment.kind === 'file') {
    // A PDF opens in the browser's own viewer, from bytes fetched with the app's token.
    void store.media.bytes(attachment.iri).then((blob) => {
      const url = URL.createObjectURL(blob)
      window.open(url, '_blank', 'noopener')
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
    }).catch(() => {
      notice.value = 'Folio could not open this file.'
    })
    return
  }
  if (shownMedia?.url !== undefined) viewing.value = attachment
  current.value = (attachment.slides[0] ?? 1) - 1
}

function savePdf() {
  menuOpen.value = false
  phoneMenu.value = false
  printDeck(plain.value.css, plain.value.slides, media.value, parsed.value.title || 'Deck')
}

function present() {
  flush()
  presenting.value = true
}

/** The menu gives the focus back to its button when it closes, where space would open it again over the slides. */
function keepPresenting(event: Event) {
  if (!presenting.value && presenter.value === undefined) return
  event.preventDefault()
  presenterView.value?.focus()
}

function openPresenter() {
  phoneMenu.value = false
  flush()
  // The window opens here, in the click itself, or the browser blocks it.
  presenter.value = phone.value ? { alone: true } : { alone: false, audience: openAudience(deckName.value) }
}

function onKey(event: KeyboardEvent) {
  // The Markdown editor is in a shadow root, so the event's target is its host: look along the whole path.
  const inField = event.composedPath().some(node => node instanceof Element && node.matches('input, textarea, [contenteditable], .cm-editor'))
  if (presenting.value || presenter.value !== undefined || adding.value !== undefined || sheet.value !== undefined || inField) return
  if (making.value !== undefined || picking.value !== undefined || renaming.value !== undefined || themeSheet.value) return
  if (event.key === 'F2' && !phone.value) {
    event.preventDefault()
    startRename()
    return
  }
  if (event.altKey && event.code === 'KeyN' && !event.metaKey && !event.ctrlKey) {
    event.preventDefault()
    newDeck()
    return
  }
  if (event.key === 'ArrowDown' || event.key === 'ArrowRight') current.value = Math.min(current.value + 1, slideCount.value - 1)
  if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') current.value = Math.max(current.value - 1, 0)
}

const offline = computed(() => store.state.offline)
const side = useSideList(props.client, { todos: true, ...(props.sync === undefined ? {} : { sync: props.sync }) })
suite.beforeDisconnect(() => held.owes ? held.finish(opening).then(() => store.flush()) : undefined)
suite.onDisconnect(() => {
  held.forget()
  return store.forget()
})

onMounted(() => {
  void load().finally(() => side.start())
  window.addEventListener('keydown', onKey)
  window.addEventListener('beforeunload', flush)
  window.addEventListener('pagehide', endDelete)
  window.visualViewport?.addEventListener('resize', onViewport)
  window.visualViewport?.addEventListener('scroll', onViewport)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey)
  window.removeEventListener('beforeunload', flush)
  window.removeEventListener('pagehide', endDelete)
  window.visualViewport?.removeEventListener('resize', onViewport)
  window.visualViewport?.removeEventListener('scroll', onViewport)
  flush()
  clearTimeout(deletedTimer)
  held.close()
  store.close()
  media.value.forEach(m => m.url?.startsWith('blob:') && URL.revokeObjectURL(m.url))
})

/** Hands the open change to the sync and waits until the server has it, for tests. */
async function settle() {
  flush()
  await store.flush()
}

defineExpose({ flush, settle, refresh: () => store.refresh() })
</script>

<template>
  <FolioShell :trail="trail" :details="stored" :finder="finder" v-model:phone-pane="pane" :offline="offline">
    <template #own>
      <ul class="folio-pages" aria-label="Decks">
        <li v-for="d in decks" :key="d.key">
          <button type="button" class="folio-nav" :class="{ current: d.key === openKey }" :aria-current="d.key === openKey ? 'page' : undefined" @click="pane = 'main'; openDeck(d.key)">
            <Icon name="deck" :size="16" />
            <span class="folio-nav-name">{{ d.title }}</span>
          </button>
        </li>
        <li>
          <button type="button" class="folio-nav folio-new" @click="newDeck()">
            <Icon name="plus" :size="16" />
            <span class="folio-nav-name">New deck</span>
          </button>
        </li>
      </ul>
    </template>

    <template v-if="deck" #crumb>
      <span v-if="renaming !== undefined && !phone" class="rename-wrap">
        <input
          ref="renameField"
          v-model="renaming"
          class="rename-field top"
          :class="{ invalid: renameEmpty }"
          type="text"
          aria-label="Deck name"
          :aria-invalid="renameEmpty"
          maxlength="200"
          @input="renameEmpty = false"
          @keydown.enter.prevent="saveRename()"
          @keydown.esc.prevent="cancelRename"
          @blur="saveRename(true)"
        >
        <span v-if="renameEmpty" class="rename-error" role="alert">A deck needs a name</span>
        <span v-else class="rename-hint">Enter saves · Esc keeps the old name</span>
      </span>
      <button v-else type="button" class="folio-crumb deck-name" :title="deck ? 'Click the name to rename' : undefined" :disabled="deck === undefined" @click="startRename">
        {{ deckName }}
      </button>
    </template>

    <template #actions>
      <ShareButton :title="deckName" what="the deck" :thing="deck?.resource === undefined ? undefined : { item: deck.resource }" />
      <DropdownMenu v-model:open="menuOpen">
        <DropdownMenuTrigger as-child>
          <Button variant="ghost" size="icon-sm" class="more" aria-label="More">
            <span /><span /><span />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" class="deck-menu">
          <DropdownMenuItem :disabled="deck === undefined" @select="togglePanel">
            {{ panelShown ? 'Hide files and suggestions' : 'Files and suggestions' }}
          </DropdownMenuItem>
          <DropdownMenuItem :disabled="deck === undefined" @select="startRename">
            Rename<kbd class="menu-key">F2</kbd>
          </DropdownMenuItem>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger :disabled="deck === undefined" class="theme-trigger">
              Theme<span class="menu-key">{{ DECK_THEMES.find(t => t.key === theme)?.name }} ›</span>
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent class="theme-menu">
              <DropdownMenuRadioGroup :model-value="theme" @update:model-value="chooseTheme($event as ThemeKey)">
                <DropdownMenuRadioItem v-for="t in DECK_THEMES" :key="t.key" :value="t.key" class="theme-item">
                  <span class="slides-theme-chip" :class="t.key" aria-hidden="true"><span /></span>
                  <span class="theme-text"><span class="theme-label">{{ t.name }}</span><span class="theme-note">{{ t.note }}</span></span>
                </DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
              <p class="theme-foot">
                Changes every slide. Stored as one line, theme: {{ theme }}, in the Markdown.
              </p>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          <DropdownMenuItem :disabled="status !== 'ready'" @select="savePdf">
            Save as PDF
          </DropdownMenuItem>
          <DropdownMenuItem @select="newDeck()">
            New deck<kbd class="menu-key">⌥N</kbd>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem :disabled="deck === undefined" class="menu-danger" @select="deleteDeck">
            Delete deck
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </template>

    <div class="slides-root">
      <div class="slides-main">
        <header class="slides-phone-bar">
          <Button variant="ghost" size="sm" class="slides-phone-back" @click="pane = 'side'">
            ‹ Decks
          </Button>
          <span class="slides-phone-title">
            <button v-if="deck" type="button" class="slides-phone-name" :aria-label="`${deckName}, rename`" @click="startRename">{{ deckName }}</button>
            <span v-if="status === 'ready'" class="slides-phone-sub">{{ subtitle }}</span>
          </span>
          <ShareButton ref="phoneShare" sheet-only :title="deckName" what="the deck" :thing="deck?.resource === undefined ? undefined : { item: deck.resource }" />
          <div class="more-wrap">
            <Button variant="ghost" size="icon" class="more slides-phone-more" aria-label="More" :aria-expanded="phoneMenu" @click="phoneMenu = !phoneMenu">
              <span /><span /><span />
            </Button>
            <ul v-if="phoneMenu" class="menu" role="menu">
              <li><Button variant="ghost" class="w-full justify-start" role="menuitem" :disabled="status !== 'ready'" @click="openPresenter">Presenter view</Button></li>
              <li><Button variant="ghost" class="w-full justify-start menu-share" role="menuitem" :disabled="deck?.resource === undefined" @click="phoneMenu = false; phoneShare?.openSheet()">Share</Button></li>
              <li><Button variant="ghost" class="w-full justify-start" role="menuitem" :disabled="deck === undefined" @click="startRename">Rename</Button></li>
              <li><Button variant="ghost" class="w-full justify-start" role="menuitem" :disabled="deck === undefined" @click="phoneMenu = false; themeSheet = true">Theme</Button></li>
              <li><Button variant="ghost" class="w-full justify-start" role="menuitem" :disabled="status !== 'ready'" @click="savePdf">Save as PDF</Button></li>
              <li><Button variant="ghost" class="w-full justify-start" role="menuitem" @click="newDeck()">New deck</Button></li>
              <li><Button variant="ghost" class="w-full justify-start" role="menuitem" :disabled="status !== 'ready'" @click="phoneMenu = false; openDeckSheet('about')">About this deck</Button></li>
              <li><Button variant="ghost" class="w-full justify-start menu-danger" role="menuitem" :disabled="deck === undefined" @click="deleteDeck">Delete deck</Button></li>
            </ul>
          </div>
        </header>

        <p v-if="notice" class="slides-notice" role="status">
          {{ notice }}
          <Button variant="ghost" size="icon-xs" class="slides-notice-close" aria-label="Dismiss" @click="notice = undefined">×</Button>
        </p>

        <div v-if="status === 'loading'" class="state">
          Opening your decks…
        </div>
        <div v-else-if="status === 'failed'" class="state">
          Folio could not read your decks just now. Check your connection and reload.
        </div>
        <div v-else-if="status === 'empty'" class="state">
          <h2>No decks yet</h2>
          <p>Start from a ready-made deck, or write your own in Markdown.</p>
          <Button class="primary" @click="newDeck()">
            Make a deck
          </Button>
        </div>

        <div v-else class="body">
          <SlideRail v-if="!phone && !split" :slides="parsed.slides" :current="current" :suggested="suggestedSlides" :css="plain.css" :drawn="plain.slides" :media="media" @select="current = $event" @add="openPicker(undefined, $event)" />

          <section class="stage" :aria-label="phone && mode === 'slides' ? undefined : 'Slide'">
            <div v-if="!phone" class="toolbar">
              <Tabs v-model="mode" class="segmented">
                <TabsList aria-label="View" class="bg-[#e9e8e4]">
                  <TabsTrigger value="slides" class="px-3 text-xs">
                    Slides
                  </TabsTrigger>
                  <TabsTrigger value="markdown" class="px-3 text-xs">
                    Markdown
                  </TabsTrigger>
                </TabsList>
              </Tabs>
              <div class="insert" role="group" aria-label="Insert">
                <Button variant="outline" size="sm" class="text-xs" @click="adding = 'image'">
                  <img :src="imageIcon" alt="" width="14" height="14">Image
                </Button>
                <Button variant="outline" size="sm" class="text-xs" @click="adding = 'video'">
                  <img :src="videoIcon" alt="" width="14" height="14">Video
                </Button>
                <Button variant="outline" size="sm" class="text-xs" @click="adding = 'file'">
                  <img :src="fileIcon" alt="" width="14" height="14">File
                </Button>
                <Button variant="outline" size="sm" class="text-xs" @click="openInsert('image', 'link')">
                  <img :src="embedIcon" alt="" width="14" height="14">Embed
                </Button>
              </div>
              <span class="grow" />
              <div class="present-split">
                <Button size="sm" class="present text-xs rounded-r-none" @click="present">
                  Present
                </Button>
                <DropdownMenu>
                  <DropdownMenuTrigger as-child>
                    <Button size="sm" class="present-more rounded-l-none px-1.5" aria-label="Choose how to show it">
                      <Icon name="chevron-down" :size="16" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" class="present-menu" @close-auto-focus="keepPresenting">
                    <DropdownMenuItem @select="present">
                      <span class="way"><span class="way-name">Full screen</span><span class="way-note">The slides, on this screen</span></span>
                    </DropdownMenuItem>
                    <DropdownMenuItem @select="openPresenter">
                      <span class="way"><span class="way-name">Presenter view</span><span class="way-note">Notes, next slide and a timer here. The slides open in a window for the big screen.</span></span>
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </div>

            <template v-if="mode === 'slides'">
              <!-- On a phone the strip stands under the slide with small slides of its own, so the region "Slide" ends before it. -->
              <div class="shown-slide" :role="phone ? 'region' : undefined" :aria-label="phone ? 'Slide' : undefined">
                <div class="slide-room">
                  <div class="slide-card" @touchstart.passive="onSlideTouchStart" @touchend.passive="onSlideTouchEnd">
                    <SlideFrame :css="shown.css" :slide="shown.slides[current]" :media="media" :marks="marks" :label="`Slide ${current + 1}`" />
                  </div>
                </div>
                <SuggestionBar
                  v-if="!phone && pending.length > 0"
                  :item="reviewing"
                  :at="reviewingAt"
                  :count="inOrder.length"
                  :stale="preview.stale.length"
                  :agent="agentName"
                  @accept="reviewing && accept(reviewing.suggestion)"
                  @reject="reviewing && reject(reviewing.suggestion)"
                  @step="step"
                  @open="panelOpen = true"
                />
                <div v-if="phone" class="pager">
                  <Button variant="outline" size="icon-lg" class="pager-step" aria-label="Previous slide" :disabled="current === 0" @click="go(-1)">
                    ‹
                  </Button>
                  <p class="pager-where" aria-live="polite">
                    <span class="pager-main">Slide {{ current + 1 }} of {{ slideCount }}</span>
                    <span class="pager-sub">Swipe the slide to move</span>
                  </p>
                  <Button variant="outline" size="icon-lg" class="pager-step" aria-label="Next slide" :disabled="current >= slideCount - 1" @click="go(1)">
                    ›
                  </Button>
                </div>
              </div>
              <SlideRail v-if="phone" strip :slides="parsed.slides" :current="current" :suggested="suggestedSlides" :css="plain.css" :drawn="plain.slides" :media="media" @select="current = $event" @add="openPicker(current)" />
              <div class="notes">
                <label class="notes-label" for="speaker-notes">Speaker notes</label>
                <textarea
                  v-if="editingNotes || notesParts.length === 0 || !notesParts.some(p => p.tracked)"
                  id="speaker-notes"
                  class="notes-text"
                  :value="notes"
                  rows="2"
                  placeholder="What to say on this slide"
                  @input="onNotes(($event.target as HTMLTextAreaElement).value)"
                  @focus="editingNotes = true"
                  @blur="editingNotes = false"
                />
                <p v-else id="speaker-notes" class="notes-text tracked" role="button" tabindex="0" @click="editingNotes = true" @focus="editingNotes = true">
                  <template v-for="(part, i) in notesParts" :key="i">
                    <ins v-if="part.tracked" class="tracked-ins">{{ part.text }}</ins>
                    <template v-else>
                      {{ part.text }}
                    </template>
                  </template>
                </p>
              </div>
            </template>
            <template v-else>
              <button v-if="phone" type="button" class="preview-strip" :class="{ folded: previewHidden }" :aria-expanded="!previewHidden" @click="previewHidden = !previewHidden">
                <span v-if="!previewHidden" class="preview-slide">
                  <SlideFrame :css="shown.css" :slide="shown.slides[current]" :media="media" :marks="marks" :label="`Slide ${current + 1}`" />
                </span>
                <span class="preview-text">
                  <span class="pager-main">Slide {{ current + 1 }} of {{ slideCount }}</span>
                  <span class="pager-sub">{{ previewHidden ? 'Tap to show the slide' : 'Follows the cursor. Tap to hide while typing.' }}</span>
                </span>
              </button>
              <div :class="{ split }">
                <MarkdownEditor ref="editor" :model-value="text" @update:model-value="edit" @cursor="onCursor" @focus="typing = $event" />
                <div v-if="!phone" class="split-preview">
                  <div class="slide-card">
                    <SlideFrame :css="shown.css" :slide="shown.slides[current]" :media="media" :marks="marks" :label="`Slide ${current + 1}`" />
                  </div>
                  <div class="pager split-pager">
                    <Button variant="outline" size="icon" class="pager-step" aria-label="Previous slide" :disabled="current === 0" @click="go(-1)">
                      ‹
                    </Button>
                    <p class="pager-where" aria-live="polite">
                      <span class="pager-main">Slide {{ current + 1 }} of {{ slideCount }}</span>
                      <span class="pager-sub">Follows the cursor</span>
                    </p>
                    <Button variant="outline" size="icon" class="pager-step" aria-label="Next slide" :disabled="current >= slideCount - 1" @click="go(1)">
                      ›
                    </Button>
                  </div>
                  <button v-if="pending.length > 0" type="button" class="split-suggest" @click="reviewSuggestions">
                    <img src="./icons/agent.svg" alt="" width="20" height="20">
                    <span>{{ agentName }} suggested {{ pending.length }} {{ pending.length === 1 ? 'change' : 'changes' }}</span>
                    <span class="split-suggest-go">Review in Slides ›</span>
                  </button>
                </div>
              </div>
            </template>
            <button v-if="phone && mode === 'slides' && pending.length > 0" type="button" class="suggest-chip" @click="openDeckSheet('suggestions')">
              <img src="./icons/agent.svg" alt="" width="24" height="24">
              <span class="suggest-text">{{ agentName }} suggested {{ pending.length }} {{ pending.length === 1 ? 'change' : 'changes' }}</span>
              <span class="suggest-go">Review ›</span>
            </button>
          </section>

          <DeckPanel
            v-if="panelShown"
            :placed="preview.placed"
            :stale="preview.stale"
            :attachments="attachments"
            :slide-count="slideCount"
            :author="author"
            :busy="false"
            @accept="accept"
            @reject="reject"
            @accept-all="acceptAll"
            @focus="current = $event"
            @view="view"
          />
        </div>

        <footer v-if="phone && status === 'ready' && !(mode === 'markdown' && typing)" class="phone-bottom">
          <Tabs v-model="mode" class="segmented">
            <TabsList aria-label="View" class="h-11 bg-[#e9e8e4]">
              <TabsTrigger value="slides" class="px-3 text-[13px]">
                Slides
              </TabsTrigger>
              <TabsTrigger value="markdown" class="px-3 text-[13px]">
                Markdown
              </TabsTrigger>
            </TabsList>
          </Tabs>
          <Button variant="outline" size="lg" class="phone-insert" :disabled="photoBusy" @click="sheet = 'insert'">
            {{ photoBusy ? 'Adding…' : '+ Insert' }}
          </Button>
          <span class="grow" />
          <Button size="lg" class="present phone-present" @click="present">
            ▶ Present
          </Button>
        </footer>
      </div>

      <!-- `mousedown.prevent` keeps the editor focused, so the keyboard stays up. Not `pointerdown.prevent`: iPhone Safari
           then sends no click, and no key of the row did anything. -->
      <div v-if="phone && mode === 'markdown' && typing" ref="keysBar" class="keys-bar" :style="keysTop === undefined ? { bottom: '0px' } : { top: `${keysTop}px`, bottom: 'auto' }" @mousedown.prevent>
        <Button variant="outline" size="sm" @click="editor?.insertLine('\n---\n\n## ', 9)">
          New slide ---
        </Button>
        <Button variant="outline" size="sm" @click="openInsert('image')">
          Image
        </Button>
        <Button variant="outline" size="sm" @click="editor?.insertLine('<!--  -->', 5)">
          Notes
        </Button>
        <Button variant="outline" size="sm" @click="editor?.wrap('**', '**')">
          Bold
        </Button>
        <span class="grow" />
        <Button variant="link" size="sm" class="keys-done" @click="editor?.blur()">
          Done
        </Button>
      </div>

      <PhoneSheet v-if="sheet === 'insert'" :label="`Add to slide ${current + 1}`" @close="sheet = undefined">
        <h2 class="sheet-title">
          Add to slide {{ current + 1 }}
        </h2>
        <ul class="insert-rows">
          <li v-for="row in [
            { kind: 'image', name: 'Image', note: 'A picture from your Hypersona, or a new one', icon: imageIcon },
            { kind: 'video', name: 'Video', note: 'An mp4 or webm, played on the slide', icon: videoIcon },
            { kind: 'file', name: 'File', note: 'A PDF, listed under In this deck', icon: fileIcon },
          ] as const" :key="row.kind">
            <button type="button" class="insert-row" @click="openInsert(row.kind)">
              <span class="insert-tile"><img :src="row.icon" alt="" width="18" height="18"></span>
              <span class="insert-text"><span class="insert-name">{{ row.name }}</span><span class="insert-note">{{ row.note }}</span></span>
              <span class="insert-go" aria-hidden="true">›</span>
            </button>
          </li>
          <li>
            <button type="button" class="insert-row" @click="openInsert('image', 'link')">
              <span class="insert-tile"><img :src="embedIcon" alt="" width="18" height="18"></span>
              <span class="insert-text"><span class="insert-name">Link or embed</span><span class="insert-note">An address, shown as a link</span></span>
              <span class="insert-go" aria-hidden="true">›</span>
            </button>
          </li>
          <li v-if="container">
            <label class="insert-row">
              <span class="insert-tile"><img :src="cameraIcon" alt="" width="18" height="18"></span>
              <span class="insert-text"><span class="insert-name">Take a photo</span><span class="insert-note">Opens the camera, then saves it to your Hypersona</span></span>
              <span class="insert-go" aria-hidden="true">›</span>
              <input ref="photoInput" type="file" accept="image/*" capture="environment" class="photo-input" @change="onPhoto(($event.target as HTMLInputElement).files)">
            </label>
          </li>
        </ul>
        <Button variant="outline" size="lg" class="w-full" @click="sheet = undefined">
          Cancel
        </Button>
      </PhoneSheet>

      <PhoneSheet v-if="sheet === 'deck'" label="About this deck" @close="sheet = undefined">
        <Tabs v-model="deckTab">
          <TabsList variant="line" aria-label="Deck" class="w-full justify-start gap-5 border-b border-[#e9e9e7]">
            <TabsTrigger value="suggestions" class="flex-none px-0 text-sm">
              Suggestions {{ preview.placed.length }}
            </TabsTrigger>
            <TabsTrigger value="attachments" class="flex-none px-0 text-sm">
              In this deck {{ attachments.length }}
            </TabsTrigger>
            <TabsTrigger value="about" class="flex-none px-0 text-sm">
              About
            </TabsTrigger>
          </TabsList>
        </Tabs>
        <p v-if="deckTab === 'suggestions' && pending.length > 0" class="sheet-note">
          {{ agentName }} suggested {{ pending.length }} {{ pending.length === 1 ? 'change' : 'changes' }}
        </p>
        <DeckPanel
          :only="deckTab"
          :placed="preview.placed"
          :stale="preview.stale"
          :attachments="attachments"
          :slide-count="slideCount"
          :author="author"
          :busy="false"
          @accept="accept"
          @reject="reject"
          @accept-all="acceptAll(); sheet = undefined"
          @focus="current = $event"
          @view="sheet = undefined; view($event)"
        />
        <p v-if="deckTab === 'suggestions'" class="sheet-hint">
          Tapping a card shows its slide behind the sheet.
        </p>
      </PhoneSheet>

      <AddMediaDialog
        v-if="adding !== undefined && deck"
        :title="`Add to slide ${current + 1}`"
        :insert-label="`Insert on slide ${current + 1}`"
        :store="store.media"
        :upload-to="container"
        :start="adding"
        :start-tab="addingTab"
        @choose="insertMedia"
        @close="adding = undefined; addingTab = 'hypersona'"
      />

      <NewDeckDialog v-if="making" :phone="phone" :name="making.name" @make="makeDeck" @close="cancelMaking" />

      <LayoutPicker v-if="picking" :phone="phone" :theme="theme" :after="picking.after" :anchor="picking.anchor" @pick="addPicked" @close="picking = undefined" />

      <PhoneSheet v-if="phone && renaming !== undefined" label="Rename deck" @close="cancelRename">
        <form class="rename-sheet" @submit.prevent="saveRename()">
          <h2 class="sheet-title">
            Rename deck
          </h2>
          <input ref="renameField" v-model="renaming" class="rename-field" :class="{ invalid: renameEmpty }" type="text" aria-label="Deck name" maxlength="200" @input="renameEmpty = false">
          <p v-if="renameEmpty" class="rename-error" role="alert">
            A deck needs a name
          </p>
          <p v-else class="rename-hint">
            The new name goes on the cover and in the footer where they still show the old one.
          </p>
          <Button type="submit" size="lg" class="w-full">
            Save
          </Button>
          <Button type="button" variant="outline" size="lg" class="w-full" @click="cancelRename">
            Cancel
          </Button>
        </form>
      </PhoneSheet>

      <PhoneSheet v-if="themeSheet" label="Theme" @close="themeSheet = false">
        <h2 class="sheet-title">
          Theme
        </h2>
        <ul class="insert-rows" role="radiogroup" aria-label="Theme">
          <li v-for="t in DECK_THEMES" :key="t.key">
            <button type="button" role="radio" class="insert-row" :aria-checked="theme === t.key" @click="chooseTheme(t.key)">
              <span class="slides-theme-chip" :class="t.key" aria-hidden="true"><span /></span>
              <span class="insert-text"><span class="insert-name">{{ t.name }}</span><span class="insert-note">{{ t.note }}</span></span>
              <span v-if="theme === t.key" class="theme-check" aria-hidden="true">✓</span>
            </button>
          </li>
        </ul>
        <p class="rename-hint">
          Changes every slide. Stored as one line, theme: {{ theme }}, in the Markdown.
        </p>
        <Button variant="outline" size="lg" class="w-full" @click="themeSheet = false">
          Cancel
        </Button>
      </PhoneSheet>

      <PresentMode
        v-if="presenting"
        :css="plain.css"
        :slides="plain.slides"
        :media="media"
        :start="current"
        @close="presenting = false; current = $event"
      />

      <PresenterView
        v-if="presenter"
        ref="presenterView"
        :css="plain.css"
        :drawn="plain.slides"
        :slides="parsed.slides"
        :title="deckName"
        :media="media"
        :start="current"
        :audience="presenter.audience"
        :alone="presenter.alone"
        @close="presenter = undefined; current = $event"
      />

      <div v-if="viewing" class="viewer-scrim" role="dialog" aria-modal="true" :aria-label="viewing.name" @pointerdown="viewerScrim.onPointerdown" @click="viewerScrim.onClick" @keydown.esc="viewing = undefined">
        <div class="viewer">
          <video v-if="viewing.kind === 'video'" :src="media.get(viewing.iri)?.url" controls />
          <img v-else :src="media.get(viewing.iri)?.url" :alt="viewing.name">
          <p>{{ viewing.name }}</p>
          <Button class="primary" @click="viewing = undefined">
            Close
          </Button>
        </div>
      </div>
    </div>

    <template #note>
      <p v-if="deleted" class="switch-note move-note deck-note" role="status">
        <span>Deleted “{{ deleted.title }}”</span>
        <button type="button" @click="undoDelete">
          Undo
        </button>
      </p>
    </template>
  </FolioShell>
</template>

<style>
/* The ways to present, of Figma v290 (1349:3025). Drawn outside the app too. */
.present-menu {
  width: 300px;
  padding: 6px;
}

.way {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 5px 4px;
}

.way-name {
  font: 500 14px/20px var(--f2-ui-font);
}

.way-note {
  font: 400 13px/18px var(--f2-ui-font);
  color: #6f6d68;
}

/* The deck menu of Figma v67 (525:10103). Its content is drawn outside the app, so these styles are not scoped. */
.deck-menu {
  min-width: 228px;
}

.deck-menu .menu-key {
  margin-left: auto;
  padding-left: 16px;
  font: 12px var(--folio-sans, system-ui);
  color: #6f6d68;
}

.menu-danger,
.deck-menu .menu-danger {
  color: #d9483b;
}

.theme-menu {
  width: 232px;
}

.theme-menu .theme-item {
  gap: 10px;
  padding-top: 6px;
  padding-bottom: 6px;
}

.theme-text {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.theme-label {
  font-size: 13.5px;
  color: #37352f;
}

.theme-note {
  font-size: 11.5px;
  color: #5f5e5a;
}

.theme-foot {
  margin: 4px 8px 6px;
  padding-top: 8px;
  border-top: 1px solid #efeeec;
  font-size: 11.5px;
  line-height: 1.35;
  color: #6f6d68;
}

/* A small cover in the theme's colours: the slide colour, a bar of text, and the sun. */
.slides-theme-chip {
  position: relative;
  flex: none;
  width: 36px;
  height: 22px;
  border-radius: 4px;
  background: #23202e;
}

.slides-theme-chip::before {
  content: '';
  position: absolute;
  left: 5px;
  bottom: 5px;
  width: 14px;
  height: 3px;
  border-radius: 2px;
  background: #fff;
}

.slides-theme-chip > span {
  position: absolute;
  right: 5px;
  top: 4px;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #f2b84b;
}

.slides-theme-chip.night {
  background: #12101b;
}

.slides-theme-chip.studio {
  background: #0b6e99;
}

.slides-theme-chip.studio > span {
  background: #fff;
}

.folio-print-frame {
  position: fixed;
  width: 0;
  height: 0;
  border: 0;
  visibility: hidden;
}
</style>

<style scoped>
.slides-root {
  --folio-sans: 'Inter Variable', Inter, system-ui, sans-serif;
  --folio-display: 'Bricolage Grotesque Variable', 'Bricolage Grotesque', var(--folio-sans);
  --folio-mono: 'JetBrains Mono Variable', ui-monospace, monospace;
  height: calc(100% - 46px);
  font-family: var(--folio-sans);
}

.slides-main {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-width: 0;
  background: #fff;
  color: #37352f;
  font-family: var(--folio-sans);
}

.grow {
  flex: 1;
}

.share {
  color: #5f5e5a;
}


.more-wrap {
  position: relative;
}

/* The deck's name in the top bar: a click renames it in place (Figma v67, 525:10893). */
.deck-name {
  padding: 2px 4px;
  border: 0;
  border-radius: 4px;
  background: none;
  font: inherit;
  color: #37352f;
  cursor: text;
}

.deck-name:hover {
  background: #f1f1ef;
}

.rename-wrap {
  display: inline-flex;
  align-items: center;
  gap: 10px;
}

.rename-field {
  height: 30px;
  padding: 0 8px;
  border: 1.5px solid #5b4fe0;
  border-radius: 6px;
  font: 14px var(--folio-sans);
  color: #37352f;
  outline: none;
}

.rename-field.top {
  width: 240px;
}

.rename-field.invalid {
  border-color: #d9483b;
}

.rename-hint {
  margin: 0;
  font-size: 12px;
  color: #6f6d68;
}

.rename-error {
  margin: 0;
  font-size: 12px;
  color: #d9483b;
}

.rename-sheet {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.rename-sheet .rename-field {
  height: 44px;
  font-size: 16px;
}

.theme-check {
  margin-left: auto;
  color: #b4295f;
}

.slides-phone-name {
  padding: 0;
  border: 0;
  background: none;
}

.more {
  gap: 3px;
}

.more span {
  width: 3px;
  height: 3px;
  border-radius: 50%;
  background: #5f5e5a;
}

.menu {
  position: absolute;
  right: 0;
  top: 30px;
  z-index: 10;
  min-width: 160px;
  margin: 0;
  padding: 6px;
  list-style: none;
  border: 1px solid #e9e9e7;
  border-radius: 10px;
  background: #fff;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.1);
}



.slides-notice {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  padding: 8px 16px;
  background: #fff7e6;
  font-size: 13px;
  color: #6b4e00;
}

.slides-notice-close {
  margin-left: auto;
  font-size: 16px;
}

.state {
  margin: 80px auto;
  max-width: 420px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  text-align: center;
  align-items: center;
  font-size: 14px;
  color: #5f5e5a;
}

.state h2 {
  margin: 0;
  font: 800 28px/32px var(--folio-display);
  color: #37352f;
}

.state p {
  margin: 0;
}


.body {
  display: flex;
  flex: 1;
  min-height: 0;
}

.stage {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 20px 28px;
  overflow-y: auto;
  background: #f3f2ef;
}

.present-split {
  display: flex;
  gap: 1px;
}

.toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.segmented {
  gap: 0;
}



.insert {
  display: flex;
  gap: 4px;
}


.present,
.primary {
  font-weight: 600;
}

.slide-card {
  width: 100%;
  max-width: 660px;
  border-radius: 10px;
  overflow: hidden;
  background: #fbf8f3;
  filter: drop-shadow(0 6px 10px rgba(0, 0, 0, 0.08));
}

.split {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 24px;
  flex: 1;
  min-height: 0;
}

.split > .editor {
  min-height: 0;
}

.split-preview {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
}

.split-pager {
  justify-content: center;
}

.split-suggest {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 14px;
  border: 1px solid #e9e9e7;
  border-radius: 10px;
  background: #fff;
  font-size: 13px;
  color: #37352f;
  text-align: left;
  cursor: pointer;
}

.split-suggest-go {
  margin-left: auto;
  color: #5b4fe0;
  font-weight: 500;
}

.notes {
  width: 100%;
  max-width: 660px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 14px;
  border: 1px solid #e9e9e7;
  border-radius: 10px;
  background: #fff;
}

.notes-label {
  font: 600 10px/12px var(--folio-sans);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: #6f6d68;
}

.notes-text {
  margin: 0;
  width: 100%;
  min-height: 40px;
  padding: 0;
  border: 0;
  resize: vertical;
  background: none;
  font: 400 13px/20px var(--folio-sans);
  color: #37352f;
  outline: none;
}

.notes-text.tracked {
  cursor: text;
}

.tracked-ins {
  color: #5b4fe0;
  text-decoration: underline;
  text-decoration-skip-ink: none;
}

.slides-phone-bar {
  display: none;
}

/* The phone layout of the approved v53 frames. These elements only render on a phone. */
.pager {
  display: flex;
  align-items: center;
  gap: 8px;
}

.pager-step {
  width: 44px;
  height: 44px;
  border-radius: 10px;
  background: #fff;
  font-size: 18px;
}

.pager-where,
.preview-text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1px;
  margin: 0;
}

.pager-main {
  font: 500 13px/17px var(--folio-sans);
  color: #37352f;
}

.pager-sub {
  font: 400 11px/14px var(--folio-sans);
  color: #6f6d68;
}

.suggest-chip {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 52px;
  padding: 0 12px 0 14px;
  border: 0;
  border-radius: 12px;
  background: #efedfc;
  text-align: left;
}

.suggest-chip img {
  border-radius: 7px;
}

.suggest-text {
  flex: 1;
  font: 500 14px/18px var(--folio-sans);
  color: #3b32a8;
}

.suggest-go {
  font: 600 14px/18px var(--folio-sans);
  color: #5b4fe0;
}

.phone-bottom {
  display: flex;
  flex: none;
  align-items: center;
  gap: 8px;
  padding: 8px 12px calc(12px + env(safe-area-inset-bottom));
  border-top: 1px solid #e9e9e7;
  background: #fff;
}

.phone-insert,
.phone-present {
  height: 44px;
  padding: 0 14px;
  border-radius: 10px;
  font: 600 14px/1 var(--folio-sans);
}

.preview-strip {
  position: sticky;
  top: -16px;
  z-index: 2;
  display: flex;
  align-items: center;
  gap: 12px;
  margin: -16px -16px 0;
  padding: 10px 16px;
  border: 0;
  border-bottom: 1px solid #e9e9e7;
  background: #f3f2ef;
  text-align: left;
}

.preview-strip:not(.folded) {
  /* Round v129: the slide fills the width of the phone, its caption under it. */
  flex-direction: column;
  align-items: stretch;
  gap: 8px;
}

.preview-strip.folded .preview-text {
  align-items: flex-start;
}

.preview-slide {
  width: 100%;
  flex: none;
  border-radius: 8px;
  filter: drop-shadow(0 4px 8px rgba(0, 0, 0, 0.06));
  overflow: hidden;
  background: #fbf8f3;
}

.keys-bar {
  position: fixed;
  left: 0;
  right: 0;
  z-index: 30;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 8px;
  border-top: 1px solid #e9e9e7;
  background: #f7f7f5;
}

.keys-bar :deep(button) {
  height: 36px;
  color: #37352f;
  font: 500 13px/1 var(--folio-sans);
}

.keys-bar :deep(.keys-done) {
  color: #5b4fe0;
  font-weight: 600;
}

.sheet-title {
  margin: 0;
  font: 800 20px/26px var(--folio-display);
}

.sheet-note,
.sheet-hint {
  margin: 0;
  font-size: 13px;
  color: #5f5e5a;
}

.sheet-hint {
  font-size: 12px;
  color: #6f6d68;
}

.insert-rows {
  margin: 0;
  padding: 0;
  list-style: none;
}

.insert-row {
  position: relative;
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  min-height: 56px;
  padding: 10px 0;
  border: 0;
  background: none;
  text-align: left;
  cursor: pointer;
}

.insert-tile {
  width: 36px;
  height: 36px;
  flex: none;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 9px;
  background: #fbeef3;
}

/* The row icons are the toolbar's ink icons, shown in the Slides colour as in the frame. */
.insert-tile img {
  filter: invert(27%) sepia(52%) saturate(1960%) hue-rotate(310deg) brightness(88%);
}

.insert-text {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.insert-name {
  font: 500 15px/20px var(--folio-sans);
}

.insert-note {
  font: 400 12px/16px var(--folio-sans);
  color: #5f5e5a;
}

.insert-go {
  font-size: 18px;
  color: #6f6d68;
}

.photo-input {
  position: absolute;
  inset: 0;
  opacity: 0;
  cursor: pointer;
}

.viewer-scrim {
  position: fixed;
  inset: 0;
  z-index: 45;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  background: rgba(31, 27, 46, 0.6);
}

.viewer {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  max-width: min(960px, 100%);
  padding: 16px;
  border-radius: 14px;
  background: #fff;
}

.viewer img,
.viewer video {
  max-width: 100%;
  max-height: 70vh;
  border-radius: 8px;
}

.viewer p {
  margin: 0;
  font-size: 13px;
  color: #5f5e5a;
}

/* On a desktop the slide takes the room there is, and the notes are docked under it. */
@media (min-width: 900px) {
  .stage {
    gap: 14px;
    padding: 16px 28px 0;
  }

  .slide-room {
    flex: 1;
    min-height: 240px;
    display: grid;
    place-items: center;
    container-type: size;
  }

  .slide-room .slide-card {
    width: min(100cqw, 100cqh * 16 / 9);
    max-width: none;
  }

  .shown-slide {
    display: contents;
  }

  .stage > .notes {
    flex: none;
    width: auto;
    max-width: none;
    margin: 4px -28px 0;
    padding: 14px 28px 18px;
    border-width: 1px 0 0;
    border-radius: 0;
  }

  .split {
    margin-bottom: 20px;
  }
}

@media (max-width: 899px) {
  .slides-root {
    height: 100%;
  }

  .slides-phone-bar {
    display: flex;
    align-items: center;
    gap: 10px;
    height: 48px;
    flex: none;
    padding: 0 12px;
    border-bottom: 1px solid #f1f1ef;
    font: 500 14px/20px var(--folio-sans);
  }

  .slides-phone-back {
    height: 44px;
    padding: 6px 8px;
    border-radius: 7px;
    color: #5f5e5a;
    font: 500 14px/20px var(--folio-sans);
  }

  .slides-phone-title {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
  }

  .slides-phone-name,
  .slides-phone-sub {
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .slides-phone-name {
    font: 600 15px/19px var(--folio-sans);
    color: #37352f;
  }

  .slides-phone-sub {
    font: 400 11px/14px var(--folio-sans);
    color: #6f6d68;
  }

  .slides-phone-more {
    width: 44px;
    height: 44px;
  }

  .slides-phone-bar .menu {
    top: 44px;
    min-width: 190px;
  }

  .slides-phone-bar {
    height: 52px;
    padding: 0 8px;
  }

  .slide-card {
    max-width: none;
  }

  .body {
    flex-direction: column;
    overflow-y: auto;
  }

  .stage {
    flex: 1 0 auto;
    overflow: visible;
    gap: 14px;
    padding: 16px;
  }

  .shown-slide {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  /* In the Markdown view the slide being edited shows above the editor, not a long scroll below it. */
  .toolbar {
    order: -2;
  }

  /* Above the bar with the views and Present. */
  .folio .deck-note {
    bottom: calc(88px + var(--bar));
  }

  .slide-card.compact {
    order: -1;
    align-self: center;
    max-width: 320px;
  }

  /* Safari on iPhone zooms the page into a field whose text is smaller than 16 px, and leaves it zoomed. */
  .notes-text {
    font-size: 16px;
    line-height: 24px;
  }
}
</style>
