<script setup lang="ts">
import ShareButton from '@/sharing/ShareButton.vue'
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, shallowRef, useTemplateRef, watch } from 'vue'
import { createReusableTemplate, useEventListener, useMediaQuery } from '@vueuse/core'
import type { Client, OAuthSession } from '@hypersona-org/sdk'
import { bearerFetch } from '@hypersona-org/sdk'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import AddMediaDialog from '@/suite/AddMediaDialog.vue'
import type { Chosen } from '@/suite/AddMediaDialog.vue'
import { KIND_OF, MediaStore } from '@/suite/media'
import SuggestionPopover from '@/suite/SuggestionPopover.vue'
import type { Config, Persona } from '@/session'
import Editor from './Editor.vue'
import PageMenu from './PageMenu.vue'
import type { PageAction } from './PageMenu.vue'
import PeoplePicker from './PeoplePicker.vue'
import AtMenu from './AtMenu.vue'
import type { MenuKey } from './linemenu'
import type { AtChoice } from './pagelinks'
import { addressIn, atChoices, linkTo, linkable, namedIn, ofSomeoneElse } from './pagelinks'
import LinkDialog from './LinkDialog.vue'
import ReviewBar from './ReviewBar.vue'
import FormatBar from './FormatBar.vue'
import PhoneBar from './PhoneBar.vue'
import SlashMenu from './SlashMenu.vue'
import CoverPicker from './CoverPicker.vue'
import IconPicker from './IconPicker.vue'
import { pageCover } from './covers'
import type { Formatting, SlashItem } from './format'
import { SLASH_ITEMS, slashMatches } from './format'
import BlockMenu from './BlockMenu.vue'
import type { BlockMenuFor } from './BlockMenu.vue'
import type { BlockAction } from './blocks'
import PageOutline from './PageOutline.vue'
import type { Part } from './PageOutline.vue'
import { dueTag, linkedLists, listTitle, sortMentions, dueTodos } from './links'
import FolioShell from '@/suite/FolioShell.vue'
import PageList from './PageList.vue'
import { pictureLoader } from './pictures'
import { openCopies } from '@/suite/copies'
import { HeldDeletes, UNDO_FOR, heldKey, heldNames } from '@/suite/held'
import type { Things } from '@/suite/find'
import type { StoredDetails } from '@/suite/stored'
import type { Finder } from '@/suite/switcher'
import { DO, MOST, addressOf, matches, recents } from '@/suite/switcher'
import Icon from '@/components/Icon.vue'
import { PATHS } from '@/suite/parts'
import { partHref, useSuite } from '@/suite/suite'
import { held as heldLocks, hold } from '@/suite/tabs'
import type { LibraryOptions, Opened, Person } from './library'
import { Library, LostAccess } from './library'
import { NO_TITLE } from './details'
import type { Page } from './pages'
import { blankPage, isBlank, newPageHash, newPageIn } from './pages'
import { treeOf } from './tree'
import type { Words } from './left'
import { DEVICE_TIME, leftWords } from './left'
import type { WaitingLine } from './lines'
import { waitingLines } from './lines'
import type { Merged, Offer } from './merge'
import { joined, merge, unseen, withOthers } from './merge'
import { HOME, IMAGE } from './vocab'
import type { Suggestion } from './suggestions'
import { lineTodos, linkedLine, typedOn } from './todolines'
import './docs.css'

const props = defineProps<{
  config: Config
  session: OAuthSession
  client: Client
  persona: Persona
  /** Replaces `fetch`, for tests and the preview. */
  fetch?: typeof fetch
  /** Replaces where the device copies and the outbox are kept, for tests. */
  sync?: LibraryOptions['sync']
}>()
const suite = useSuite()

/** Reads with the app's token, only from the Hypersona service. */
const authed = bearerFetch(props.session, props.config.issuer, props.fetch)

const opened = shallowRef<Opened>()
// Pages, suggestions and people are kept on this device by the SDK's sync: a change shows at once and is stored in
// the background, and a change waits on this device while the connection is gone.
const library = new Library(props.client, {
  onLost: () => suite.lose(opened.value !== undefined),
  ...(props.sync === undefined ? {} : { sync: props.sync }),
})
const state = library.state
const due = computed(() => dueTodos(state.todos).length)
/** What To-dos and Slides deleted a moment ago, while its Undo still counts: read again when the person comes back to this tab. */
const heldElsewhere = () => new Set((['tasks', 'slides'] as const).flatMap(part => heldNames(heldKey(part, props.persona.id))))
const gone = ref(heldElsewhere())
useEventListener(document, 'visibilitychange', () => { gone.value = heldElsewhere() })
/** What Find looks through besides the pages, which it opens in place. */
const things = computed<Things>(() => ({
  todos: state.todos.filter(todo => !gone.value.has(todo.id)), lists: state.lists,
  decks: state.decks.filter(deck => !gone.value.has(deck.id)), text: id => library.text(id),
}))
const left = leftWords(props.persona.id)
/** The to-do lines that wait for the address of their to-do. */
const lines = waitingLines(props.persona.id)
/** This Docs, for the other tabs: it links the lines typed in it itself. */
const docs = hold(`folio-docs ${crypto.randomUUID()}`)
let closed = false
/** A deleted page waits here while the note offers Undo. */
const held = new HeldDeletes(heldKey('docs', props.persona.id), library.holder)
suite.beforeDisconnect(async () => {
  await held.finish(opening)
  await storeAll()
})
/** Resolves once the pages are there. */
let opening: Promise<void> = Promise.resolve()
suite.onDisconnect(() => {
  handed = undefined
  left.forget()
  lines.forget()
  held.forget()
  return library.forget()
})

/** Bumped to make the editor start over, when another page opens or the page is read again. */
const generation = ref(0)
const editor = ref<InstanceType<typeof Editor>>()
/** The editor that shows the open page. Until the new one is made, `editor` is still the one of the page before. */
const editorOfPage = () => editor.value?.$props.turn === generation.value ? editor.value : undefined
const note = ref<string>()
const busy = ref(false)
const popover = shallowRef<{ suggestion: Suggestion, at: DOMRect }>()
const picker = shallowRef<DOMRect>()
const stale = reactive(new Set<string>())
/** Pictures the page can show: files of the base Image kind, which Docs may only read. */
const media = new MediaStore(props.client, authed, { ...KIND_OF, image: IMAGE })
const addingPicture = ref(false)
const renaming = ref(false)
const titleDraft = ref('')
/** The page that began blank, while it stays open: its title stays a field, also when it got words before a title. */
const begun = ref<string>()
const menuOpen = ref(false)
const typing = ref(false)
const keyOf = (s: Suggestion) => s.id

const personaName = computed(() => props.persona.name ?? 'Your persona')
const page = computed(() => opened.value?.page)
/** What the sidebar lists: the stored pages, and a blank one while it is open. */
const listed = computed(() => page.value !== undefined && isBlank(page.value) ? [...state.pages, page.value] : state.pages)
const folderOf = (p: Page) => state.folders.find(f => f.container === p.folder)
/** Which page is in which, also for a page that is not made yet. */
const tree = computed(() => treeOf(listed.value))
const tops = computed(() => state.pages.filter(p => tree.value.above(p) === undefined))
const elsewhere = computed(() => tops.value.filter(p => p.folder === undefined))
const loose = computed(() => tops.value.filter(p => p.folder === state.home))
/** The pages as the sidebar lists them: folder by folder, then the ones in no folder, each with the pages in it. */
const inOrder = computed(() => [...state.folders.flatMap(folder => tops.value.filter(p => p.folder === folder.container)), ...loose.value, ...elsewhere.value].flatMap(p => [p, ...tree.value.below(p).filter(each => !isBlank(each))]))
/** The pages in the open page, which stand under its title. */
const inside = computed(() => page.value === undefined ? [] : tree.value.within(page.value))
const agents = computed(() => [...new Set(state.suggestions.map(s => s.author ?? 'Your assistant'))])
/** The page's mentions, split into people, to-dos and its deck. Each is read live from where it is kept. */
const sorted = computed(() => sortMentions(page.value?.details.mentions ?? [], { people: new Set(state.people.map(p => p.id)), todos: state.todos, decks: state.decks }))
const mentioned = computed(() => [
  ...sorted.value.people.map(id => state.people.find(p => p.id === id)!),
  // Until the to-dos and decks are read, a mention Docs does not know yet may be one of them: it waits.
  ...(state.linksRead ? sorted.value.unknown : []).map(id => ({ id, resource: id, name: 'Not shared with Folio' })),
])
/** True for a link to a to-do in the person's Hypersona: and not to a person or a page, deleted or not. */
function isTodo(href: string): boolean {
  return library.isTodo(href)
}
/** The to-dos that have a line in the open page (round v56). They show there, not again after the page. */
const lineIds = ref<string[]>([])
/** The page's to-dos that have no line in it: linked from the page menu, they show after the text (THU-527). */
const linkedTodos = computed(() => sorted.value.todos.filter(todo => !lineIds.value.includes(todo.id)))
const taskLists = computed(() => linkedLists(sorted.value.todos, state.lists))
/** A page that names no one and links to nothing has no rows between its title and its text. */
const hasProperties = computed(() => mentioned.value.length > 0 || (taskLists.value.length > 0 && state.linksRead) || sorted.value.deck !== undefined)
const listTitles = computed(() => new Map(state.lists.map(list => [list.container, list.title])))
const linkedIds = computed(() => new Set(page.value?.details.mentions ?? []))
const linking = ref<'todos' | 'deck'>()
/** Folio Tasks, opened on the to-do's list when this copy serves Tasks. */
function tasksHref(list?: string): string | undefined {
  const base = partHref(props.config, 'tasks', props.persona)
  return base === undefined ? undefined : list === undefined ? base : `${base}#${encodeURIComponent(list)}`
}
function slidesHref(deck: string): string | undefined {
  const base = partHref(props.config, 'slides', props.persona)
  return base === undefined ? undefined : `${base}#${encodeURIComponent(deck)}`
}
/** What the selection is, while the page has the focus: the formatting controls follow it. */
const formatting = shallowRef<Formatting>()
/** The `/` line the slash menu belongs to, and whether the person closed the menu with Esc on it. */
const slash = shallowRef<{ rect: DOMRect, query: string }>()
const slashClosed = ref(false)
/** The block whose menu is open, and the headings of the page. */
const blockMenu = shallowRef<BlockMenuFor>()
const outline = shallowRef<Part[]>([])
const menuPressed = shallowRef<{ key: MenuKey, n: number }>()
/** What the slash menu offers: a link to a page once there is another page. */
const slashItems = computed(() => others.value.length > 0 ? SLASH_ITEMS : SLASH_ITEMS.filter(item => item.id !== 'page-link'))
const slashOpen = computed(() => slash.value !== undefined && !slashClosed.value && slashMatches(slash.value.query, slashItems.value).length > 0)
/** The `@` the person types after, and the pages the open one can link to, the ones opened last first. */
const typedAt = shallowRef<{ rect: DOMRect, query: string }>()
const latestFirst = () => recent.sort(state.pages, p => p.key)
const links = computed(() => linkable(latestFirst(), state.folders))
const others = computed(() => links.value.filter(link => link.id !== page.value?.resource))
const atOpen = computed(() => {
  if (typedAt.value === undefined || picker.value !== undefined) return false
  const found = atChoices(typedAt.value.query, others.value, state.people)
  return found.pages.length + found.people.length > 0
})
/** Folio Docs itself: a link to a page starts with it. */
const docsAddress = typeof window === 'undefined' ? '' : `${window.location.origin}${window.location.pathname}`
/** Phones get a bar above the keyboard instead of one over the selection (round v336). */
const phone = ref(false)
/** The caret stands in a link to a web or email address, not in a mention or a to-do line: its card shows (v66). */
const linkCard = computed(() => {
  const f = formatting.value
  return f !== undefined && f.empty && !phone.value && f.href !== undefined && /^(https?:|mailto:)/i.test(f.href)
    && !f.href.startsWith(`${props.client.base}/`) && pageLeft(addressIn(f.href, docsAddress)) === undefined
})
const showBar = computed(() => formatting.value !== undefined && !slashOpen.value && !atOpen.value && picker.value === undefined
  && (phone.value || !formatting.value.empty || formatting.value.askLink === true || linkCard.value))

/** The link field that Cmd or Ctrl and K opened is done: the bar goes back to following the selection. */
function asked() {
  if (formatting.value?.askLink === true) formatting.value = { ...formatting.value, askLink: false }
}

function onSlash(at: { rect: DOMRect, query: string } | undefined) {
  if (at === undefined) slashClosed.value = false
  slash.value = at
}

function onMenuKey(key: MenuKey) {
  menuPressed.value = { key, n: (menuPressed.value?.n ?? 0) + 1 }
}

/** A page of the list becomes a link to it, and a person a mention, in place of the `@`. */
function pickAt(choice: AtChoice) {
  typedAt.value = undefined
  if ('person' in choice) mention(choice.person)
  else editor.value?.insertPage(choice.page)
}

/** A link to another page opens it here. Back comes back to this one, so it gets a place of its own in the history. */
function openLinked(address: string, aside: boolean) {
  const to = pageLeft(address)
  if (to === undefined) return
  if (aside) {
    window.open(linkTo(docsAddress, address), '_blank', 'noopener')
    return
  }
  window.history.pushState(null, '', window.location.href)
  open(to)
}

/** Copies the address of the open page, to paste in an email or in another page. */
async function copyLink() {
  menuOpen.value = false
  const address = page.value?.resource
  if (address === undefined) return
  try {
    await navigator.clipboard.writeText(linkTo(docsAddress, address))
    showToast({ text: 'Link copied' })
  }
  catch {
    // The browser refused the clipboard: say nothing was copied by saying nothing.
  }
}

/** Does what the person picked in the page's menu. */
function onPage(action: PageAction) {
  if (action === 'delete') return remove()
  menuOpen.value = false
  if (action === 'share') phoneShare.value?.openSheet()
  else if (action === 'link') void copyLink()
  else if (action === 'rename') startRename()
  else if (action === 'picture') addingPicture.value = true
  else if (action === 'todos') linkTodos()
  else linking.value = 'deck'
}

/** Does what the menu of a block says. A block that is deleted can come back from the note, where a person looks for it. */
function onBlock(action: BlockAction, pos?: number, away = false) {
  blockMenu.value = undefined
  if (editor.value?.onBlock(action, pos, away) !== true || action !== 'delete') return
  unblocked = editor.value.text()
  showToast({ text: 'Deleted this block', action: 'Undo', run: undoHere })
}
/** The page right after a block was deleted: Undo in the note is for that, not for what is typed later. */
let unblocked: string | undefined

/** Runs what the person picked in the slash menu, on the line the `/` was typed on. */
function pickSlash(item: SlashItem) {
  const at = slash.value?.rect
  editor.value?.clearSlash()
  slash.value = undefined
  const action = item.action
  if ('block' in action) {
    editor.value?.format(action.block)
    return
  }
  if ('insert' in action) {
    editor.value?.insertBlock(action.insert)
    return
  }
  if (action.hypersona === 'page') startInside()
  else if (action.hypersona === 'page-link') editor.value?.typeAt()
  else if (action.hypersona === 'mention') picker.value = at
  else if (action.hypersona === 'picture') addingPicture.value = true
  else linkTodos()
}

function linkTodos() {
  linking.value = 'todos'
  void library.refreshTodos().catch(() => undefined)
}

/** Where the bar above a phone's keyboard starts. The line that is typed on stays above it. */
let barTop: number | undefined
const keepInView = () => void nextTick(() => { if (barTop !== undefined) editor.value?.keepAbove(barTop) })
function placed(top: number) {
  barTop = top
  keepInView()
}
watch(formatting, (now) => {
  if (now === undefined) barTop = undefined
  else if (phone.value) keepInView()
})

const manage = computed(() => `${props.config.issuer}/admin/apps`)
/** Where the open page is in the persona's storage, for the top bar (round v59, 497:9228). */
const trail = computed(() => {
  const p = page.value
  if (p === undefined) return [HOME]
  const path = tree.value.path(p)
  const folder = folderOf(path[0] ?? p)?.title
  return [HOME, ...(folder === undefined ? [] : [folder]), ...path.map(up => ({ name: up.title, icon: up.details.icon, open: () => open(up) })), p.title]
})
const stored = computed<StoredDetails | undefined>(() => page.value === undefined
  ? undefined
  : {
      rows: [
        ['Title', page.value.title],
        ['Kind', 'Document, a Markdown file'],
        ['Folder', [personaName.value, HOME, folderOf(page.value)?.title].filter(Boolean).join(' / ')],
      ],
      ...(page.value.resource === undefined ? {} : { address: page.value.resource }),
    })
/**
 * On a phone the shell shows the pages or the open page, one at a time. Docs opens on the pages
 * (round v59, 496:9228): a page opens behind them, and shows once it is tapped or a link names it.
 */
const phonePane = ref<'side' | 'main'>('side')
/**
 * Below 900 px the shell hides its top bar and shows one pane at a time, so Docs shows its own bar over the page (the
 * phone frame of round v54, 467:8946): back to the pages, the save state, and the page menu, or Done while typing.
 */
const narrowShell = useMediaQuery('(max-width: 899px)')
/** The Share sheet of a page on a phone, opened from the More menu (round v235, 1253:324). */
const phoneShare = useTemplateRef<{ openSheet: () => void }>('phoneShare')
const parent = computed(() => page.value === undefined ? undefined : tree.value.above(page.value))
const backLabel = computed(() => parent.value?.title ?? (page.value === undefined ? undefined : folderOf(page.value)?.title) ?? 'Pages')
/** On a phone, where the trail does not show: back to the page this one is in, or else to the list. */
function goBack() {
  if (parent.value === undefined) phonePane.value = 'side'
  else open(parent.value)
}
/** The page menu shows in the shell's top bar or in the phone bar: one template for both places. */
const [DefineMore, UseMore] = createReusableTemplate()

/** Done on the phone bar: leaves the page, which closes the keyboard, and stores what was typed. */
function doneTyping() {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  formatting.value = undefined
  saveNow()
}
const saved = computed(() => page.value === undefined ? undefined : state.saves[page.value.key])
const saveText = computed(() => {
  if (typing.value || saved.value === 'saving') return 'Saving…'
  if (saved.value === 'waiting') return 'Saved on this device'
  if (saved.value === 'failed' || saved.value === 'conflict') return 'Not saved'
  return saved.value === 'saved' && wrote.value ? 'Saved' : ''
})
/** True once the person changed the open page, so opening a page does not say Saved. */
const wrote = ref(false)

function failed(error: unknown, what: string) {
  if (error instanceof LostAccess) {
    suite.lose(opened.value !== undefined)
    return
  }
  note.value = `Could not ${what}. Try again.`
  console.error(error)
}

/** The page's text as it was stored, or handed over to be stored, when the editor last had all of it. */
let known: string | undefined
/** The text Hypersona last had for sure. A refused save falls back on it, so another app's change shows against it. */
let settled: string | undefined

/**
 * Puts the caret in the next editor once it is made: for a new page, and for a page shown again (as stored, or as
 * another app wrote it) while its editor had the caret. Showing a page makes a new editor, which has no focus.
 */
let caretNext = false

function show(p: Page) {
  caretNext ||= editor.value?.hasFocus() === true
  // The menu and the Undo of a block are for the editor that goes now.
  blockMenu.value = undefined
  unblocked = undefined
  if (toast.value?.run === undoHere) endToast()
  const read = library.read(p)
  opened.value = read
  known = read.markdown
  settled = ['saving', 'waiting'].includes(library.status(p)) ? undefined : read.markdown
  reconciled = read.markdown
  lineIds.value = lineTodos(read.markdown, isTodo)
  generation.value++
}

const recent = recents('docs')
/** What Home offers to go on with: pages and decks together, by address. */
const goOnWith = recents('home')

function open(p: Page) {
  if (!isBlank(p)) recent.touch(p.key)
  // A to-do line they were in is left now: its editor goes away.
  editorOfPage()?.leaveLine()
  saveNow()
  leaveUnsaved()
  renaming.value = false
  titleDraft.value = p.details.title ?? ''
  titleTyped = false
  titleTouched = false
  begun.value = isBlank(p) ? p.key : undefined
  phonePane.value = 'main'
  note.value = undefined
  refusal.value = undefined
  popover.value = undefined
  menuOpen.value = false
  choosing.value = undefined
  stale.clear()
  wrote.value = false
  show(p)
  // Offline the suggestions kept on this device show, and there is nothing to try again.
  void library.refreshSuggestions(p.resource).catch((error) => {
    if (error instanceof LostAccess || !state.offline) failed(error, 'read the suggestions')
  })
  goingTo = undefined
  named(p)
}

/** A press on a page in the sidebar. The blank one is open already. */
function pick(p: Page) {
  if (isBlank(p)) phonePane.value = 'main'
  else open(p)
}

/** The address of the tab names the open page, so Back and a reload show it. */
function named(p: Page) {
  if (!isBlank(p)) goOnWith.touch(nameOf(p))
  if (typeof window !== 'undefined') window.history.replaceState(null, '', isBlank(p) ? newPageHash() : `#${encodeURIComponent(nameOf(p))}`)
}

let timer: ReturnType<typeof setTimeout> | undefined
let pending: string | undefined
/** The Markdown the to-do lines were last compared with: what was opened, or what was last stored. */
let reconciled: string | undefined
/** Saves a little after the person stops typing. Opening a page never saves. */
function changed(markdown: string) {
  if (unblocked !== undefined && markdown !== unblocked) {
    unblocked = undefined
    if (toast.value?.text === 'Deleted this block') endToast()
  }
  pending = markdown
  typing.value = true
  wrote.value = true
  if (timer !== undefined) clearTimeout(timer)
  timer = setTimeout(saveNow, 700)
}

/**
 * The first words on a blank page make it at once. The Markdown comes at a pause (`changed`), and a page that is made
 * only when the tab goes away is not on this device in time (THU-1437).
 */
function firstWords() {
  if (page.value === undefined || !isBlank(page.value) || !editorOfPage()?.text()?.trim()) return
  try {
    begin()
  }
  catch (error) {
    failed(error, 'add the page')
  }
}

/** Keeps what the lines that wait say by now. */
function noteLines() {
  for (const [line, text, markdown] of editorOfPage()?.addingLines() ?? []) lines.says(line, text, markdown)
}

function saveNow() {
  // What was typed a moment ago, and what another app stored meanwhile, go along.
  editorOfPage()?.flush()
  noteLines()
  saveTitle()
  if (pending !== undefined) catchUp()
  if (timer !== undefined) clearTimeout(timer)
  timer = undefined
  typing.value = false
  const markdown = pending
  pending = undefined
  if (opened.value === undefined || markdown === undefined) return
  // A blank page someone typed in and emptied again is still blank.
  if (isBlank(opened.value.page) && markdown.trim() === '') return
  try {
    begin()
    const current = opened.value
    reconcile(current.page, markdown)
    library.save(current.page, markdown)
    reconciled = markdown
    if (handed?.page.key !== current.page.key || handed.texts.at(-1)!.text !== known) handed = { page: current.page, texts: [{ text: known ?? '', at: 0 }] }
    handed.texts.push({ text: markdown, at: Date.now() })
    onlyRecent()
    known = markdown
    // The words that were put back are the page's to keep from here on, or the person changed them.
    const name = putBack.get(current.page.key)
    if (name !== undefined) dropping = setTimeout(() => deviceHas(name), KEPT_AFTER)
  }
  catch (error) {
    failed(error, 'save the page')
  }
}

/** How long the device may need to keep a change, in ms. */
const KEPT_AFTER = DEVICE_TIME
/**
 * The texts of the open page handed over last, oldest first: the first one is surely kept, the ones after it may not be
 * yet. What another app stored meanwhile is not the person's: once it came in (`bringIn`), the next change starts from it.
 */
let handed: { page: Page, texts: { text: string, at: number }[] } | undefined
function onlyRecent() {
  while (handed !== undefined && handed.texts.length > 1 && Date.now() - handed.texts[1]!.at >= KEPT_AFTER) handed.texts.shift()
}
const nameOf = (p: Page) => p.resource ?? p.key

// The tab is closed, or goes away before all is stored: what was typed a moment ago is left in a note, as the device's
// copy needs more time than there is. What Hypersona has needs none: it could be taken out elsewhere before this device
// opens the page again.
useEventListener(window, 'pagehide', () => {
  saveNow()
  endToast()
  onlyRecent()
  if (handed === undefined || handed.texts.length === 1) return leaveUnsaved()
  const { page: { key }, texts } = handed
  const p = state.pages.find(each => each.key === key) ?? handed.page
  if (library.status(p) === 'saved') return left.drop(nameOf(p))
  // The person can have opened another page since. The note they left the page with says what Hypersona had.
  const stored = opened.value?.page.key === key ? settled : noteOf(p)?.[1].stored
  left.leave(nameOf(p), { from: texts.slice(0, -1).map(each => each.text), mine: texts.at(-1)!.text, stored })
})
// The browser shows the tab as it was: nothing was lost, and the words are still in the page.
useEventListener(window, 'pageshow', (event) => {
  if (event.persisted && opened.value !== undefined) left.drop(nameOf(opened.value.page))
})
// A phone can end an app that is out of sight without saying so.
useEventListener(document, 'visibilitychange', () => {
  if (document.visibilityState === 'hidden') saveNow()
})

/** Leaves the open page's words in a note while they are not stored: a refused save keeps them on the open page only. */
function leaveUnsaved() {
  const current = opened.value
  const mine = editorOfPage()?.text()
  if (current === undefined || mine === undefined || library.status(current.page) === 'saved') return
  // The tab went away with the same words in a note that does not count on the device having them.
  if (left.all().some(([name, words]) => name === nameOf(current.page) && words.unsaved !== true && words.mine === mine)) return
  left.leave(nameOf(current.page), { from: [], mine, stored: settled, unsaved: true })
}

/** The page a note is of: by its address, or by the key it had before it was stored. */
const pageLeft = (name: string) => state.pages.find(p => p.resource === name || p.key === name || p.key === library.keyOf(name))
/** The note of a page, with its name. */
const noteOf = (p: Page) => left.all().find(([name]) => pageLeft(name)?.key === p.key)

/**
 * The device has had the time to keep the words that were put back, so their note goes, unless their save can still be
 * refused, or was: then it stays until they are stored, with what the page says by now when it is still open.
 */
function deviceHas(name: string) {
  const p = pageLeft(name)
  // A page that waits to be deleted is not among the pages, and Undo brings it back.
  if (p === undefined && held.waiting) return
  const words = p === undefined ? undefined : noteOf(p)?.[1]
  if (p === undefined || words === undefined || library.status(p) === 'saved') return left.drop(name)
  if (words.unsaved) return
  left.leave(name, { ...words, unsaved: true })
  if (opened.value?.page.key === p.key) leaveUnsaved()
}

/** The notes of pages that are no longer there, once all pages were read, go too: they hold a page's text. */
async function dropGone() {
  if (left.all().length === 0) return
  await library.refresh()
  if (held.waiting) return
  for (const [name] of left.all()) if (pageLeft(name) === undefined) left.drop(name)
}

/** The pages whose words were put back, by key, with the name of the note, which stays until they are saved. */
const putBack = new Map<string, string>()
let dropping: ReturnType<typeof setTimeout> | undefined
/** The words of pages that the person does not open are stored a little later. */
let bringing: ReturnType<typeof setTimeout> | undefined

/**
 * Puts back the words that were typed just before the page was left. Where the page changed since, it stays as it is
 * and the words it does not have are offered: they may have been stored and taken out elsewhere.
 */
function bringBack() {
  const current = opened.value
  const page = editorOfPage()
  const now = page?.text()
  if (current === undefined || page === undefined || now === undefined) return
  const [name, words] = noteOf(current.page) ?? []
  if (name === undefined || words === undefined) return
  if (library.status(current.page) === 'failed') {
    if (!words.unsaved) left.leave(name, { ...words, unsaved: true })
    bringRefused(current.page, words, now)
    return
  }
  // A save is still under way: when it is refused, the page has to know what was stored before these words.
  settled ??= words.stored
  if (words.unsaved) return
  if (putBack.has(current.page.key)) return
  const from = words.from.map(text => page.normal(text))
  const mine = page.normal(words.mine)
  if (now !== mine && from.includes(now)) {
    putBack.set(current.page.key, name)
    page.become(mine, true)
    changed(mine)
    return
  }
  left.drop(name)
  offer(current.page, { text: now, clashes: unseen(from[0]!, now, mine) }, 'This page changed in another app. Folio read it again.')
}

/**
 * Puts refused words back, as if the page had stayed open, with what another app stored since, and saves them once more.
 * The to-dos on the page had them already. The note stays until they are stored.
 */
function bringRefused(p: Page, words: Words, now: string) {
  const page = editorOfPage()!
  const back = merge(words.stored === undefined ? undefined : page.normal(words.stored), page.normal(words.mine), now)
  offer(p, back)
  if (back.text === now) return
  page.become(back.text, true)
  reconciled = back.text
  lineIds.value = lineTodos(back.text, isTodo)
  changed(back.text)
}

/** Hypersona's reason for not storing the open page, until a later save is stored. */
const refusal = ref<string>()

/**
 * For each page what another app wrote in the blocks where the person's own text stayed, until the person adds it or
 * closes the note, and what the note says of it. It waits with its page while another one is open.
 */
const offers = reactive(new Map<string, Offer & { why: string[] }>())
const CHANGED = 'This page changed in another app while you were writing. Where you both changed the same text, yours is on the page.'
const offered = computed(() => opened.value === undefined ? undefined : offers.get(opened.value.page.key))
/** All the note says about the open page. */
const notes = computed(() => [
  refusal.value,
  note.value,
  ...(offered.value?.why ?? []),
].filter(Boolean).join(' '))

/**
 * Brings what another app stored into the open page, block by block, and keeps what the person wrote (THU-1434).
 * `base` is the text both started from.
 */
function bringIn(p: Page, base: string | undefined, mine: string, stored: string) {
  const page = editorOfPage()!
  const theirs = page.normal(stored)
  const merged = merge(base === undefined ? undefined : page.normal(base), mine, theirs)
  // The person's own ticks and names go to the to-dos first: those the other app wrote never do.
  if (pending !== undefined || mine !== page.normal(known ?? '')) reconcile(p, mine)
  page.become(merged.text, true)
  known = stored
  settled = stored
  handed = undefined
  reconciled = merged.text
  lineIds.value = lineTodos(merged.text, isTodo)
  offer(p, merged)
  if (merged.text === theirs) pending = undefined
  else changed(merged.text)
}

function offer(p: Page, { text, clashes }: Merged, why = CHANGED) {
  if (clashes.length === 0) return
  const earlier = offers.get(p.key)
  offers.set(p.key, { ...joined(earlier, { page: text, clashes }), why: [...new Set([...(earlier?.why ?? []), why])] })
}

/** Puts what the other app wrote below the person's own text, also when that was typed on since. Undo takes it away. */
function addOthers() {
  const now = editorOfPage()?.text()
  if (now !== undefined && offered.value !== undefined) editorOfPage()!.become(withOthers(now, offered.value), false)
  closeNote()
}

function closeNote() {
  note.value = undefined
  refusal.value = undefined
  if (opened.value !== undefined) offers.delete(opened.value.page.key)
}

/** Follows what is stored: another app changed the page, a write clashed with one, or the page got its address. */
function catchUp() {
  const current = opened.value
  if (current === undefined || isBlank(current.page)) return
  const now = state.pages.find(p => p.key === current.page.key)
  if (now === undefined) {
    opened.value = undefined
    return
  }
  const stored = library.read(now).markdown
  // The editor is still being made, so nothing is written in it yet. `editorReady` comes back here.
  const page = editorOfPage()
  const mine = page?.text()
  if (page === undefined || mine === undefined) {
    if (stored !== known) show(now)
    else if (now !== current.page) opened.value = { ...current, page: now }
    if (now.resource !== current.page.resource) named(now)
    return
  }
  if (now !== current.page) opened.value = { ...current, page: now }
  if (now.resource !== current.page.resource) named(now)
  if (library.clashing(now)) return
  const status = library.status(now)
  if (status === 'conflict') {
    const clash = library.clash(now)
    library.keepStored(now)
    if (clash === undefined) {
      note.value = 'This page changed in another app. Folio read it again.'
      if (stored !== known) bringIn(now, known, mine, stored)
      return
    }
    // A page opened after the clash shows what is stored: what this device had goes back into it.
    if (stored === known) {
      const back = merge(clash.base === undefined ? undefined : page.normal(clash.base), page.normal(clash.mine), mine)
      page.become(back.text, true)
      if (back.text !== mine) changed(back.text)
      offer(now, back)
      return
    }
    bringIn(now, clash.base, mine, stored)
    return
  }
  // The write was refused: what the person wrote stays on the page, though it is not stored. What another app wrote
  // since comes in all the same, or the next save would write over it.
  if (status === 'failed' && (settled === undefined || stored === settled)) {
    // Shown again before the refusal: what is stored still is the refused text. What Hypersona has comes in next.
    if (settled === undefined && stored === known) return
    known = stored
    settled = stored
    return
  }
  if (stored !== known) bringIn(now, status === 'failed' ? settled : known, mine, stored)
  else if (status === 'saved') settled = stored
}

// The pages change when a write is stored, when another app changes them, or when the page gets its address.
watch([() => state.pages, saved], catchUp)
watch(saved, (status) => {
  const current = opened.value
  if (current !== undefined && status === 'failed') refusal.value = `Could not save the page: ${library.failure(current.page) ?? 'the server refused it'}.`
  else if (status === 'saved') refusal.value = undefined
})

/** A short note at the bottom with one action, as Folio Tasks shows a move (round v56). */
const toast = shallowRef<{ text: string, action?: string, href?: string, run?: () => void }>()
/** Undo on the open page, which a note about that page offers. */
const undoHere = () => editor.value?.undo()
let toastTimer: ReturnType<typeof setTimeout> | undefined
function showToast(next: { text: string, action?: string, href?: string, run?: () => void }) {
  // Undo of a delete stays for its whole time: only another note to undo something takes its place.
  if (held.waiting && next.run === undefined) return
  endToast()
  toast.value = next
  toastTimer = setTimeout(endToast, UNDO_FOR)
}
/** The note goes, and with it the time to undo a delete. */
function endToast() {
  clearTimeout(toastTimer)
  toast.value = undefined
  forgetRemoved(held.commit())
}

/** The page that waits to be deleted, and those in it. */
let removed: Page[] = []
/** The words of a page that is deleted for good go too: a note would keep its text on this device. */
function forgetRemoved(gone: readonly string[]) {
  if (gone.length === 0) return
  // One that another device took out of the page meanwhile is not deleted, and keeps its words.
  const pages = removed.filter(page => gone.includes(nameOf(page)))
  removed = []
  const isIt = (name: string) => pages.some(page => name === page.resource || library.keyOf(name) === page.key)
  for (const [name] of left.all()) if (isIt(name)) left.drop(name)
  if (handed !== undefined && isIt(nameOf(handed.page))) handed = undefined
}

/**
 * Carries what the person changed on the page's to-do lines to the to-dos, when the page is stored: a new name or a
 * tick goes to the to-do, a line that is gone unlinks its to-do, which stays in Folio Tasks, and a line that came back
 * links it again.
 */
function reconcile(p: Page, markdown: string) {
  const before = reconciled ?? markdown
  lineIds.value = lineTodos(markdown, isTodo)
  for (const line of library.followLines(p, before, markdown, editorOfPage()?.todoNames() ?? new Map())) {
    showToast({ text: `Removed “${line.text}” from this page. It stays in Folio Tasks.`, action: 'Undo', run: undoHere })
  }
}

/**
 * The person typed a to-do line and left it: it becomes a to-do in the Folio Tasks Inbox, and the line links to it.
 * The editor finds the line again by `line`, so a line changed while the to-do was being added still links to it and
 * the to-do takes its new text (THU-549). Leaving the line again meanwhile adds nothing more.
 */
function typedTodo(text: string, line: string) {
  const on = page.value
  if (on === undefined) return
  try {
    const todo = library.addTodo(text)
    lines.add(line, { page: nameOf(on), todo, name: text.trim(), text: text.trim(), tab: docs.name })
    noteLines()
  }
  catch (error) {
    editor.value?.forgetLine(line)
    failed(error, 'add the to-do to Folio Tasks')
  }
}

/** Every to-do and page that a closed tab left is taken over by another one within this time, in ms (the SDK looks every ten seconds). */
const TAKEN_OVER = 15000
/** How often the lines of other tabs are looked at again, in ms, while there are any. */
const LOOK_AGAIN = 3000
/** Since when the to-do, the page or the line of a note is not to be found here. */
const missing = new Map<string, number>()
let again: ReturnType<typeof setTimeout> | undefined
let looking = false

/**
 * Links each line that waits to its to-do, once that is stored (HYP-472). The line can have changed since: the to-do
 * takes its text and its tick. The page can be another one than the open one, or Folio was closed meanwhile.
 */
function linkLines() {
  for (const [line, waiting] of lines.all()) if (waiting.tab === docs.name) linkWaiting(line, waiting, true)
  void linkTheirs()
}
watch([() => state.todos, () => state.pages, () => state.linksRead], linkLines)

/** Links the lines of a tab that is closed. One that is open links its own, and knows first what became of their to-dos. */
async function linkTheirs() {
  const theirs = () => lines.all().filter(([, waiting]) => waiting.tab !== docs.name)
  if (looking || theirs().length === 0) return
  looking = true
  const { names, tabs } = await heldLocks()
  looking = false
  if (closed) return
  // No other tab, and no other copy in this one, can have what is not to be found here.
  const alone = tabs <= 1 && openCopies().every(copy => copy.synced.pending() === 0)
  for (const [line, waiting] of theirs()) {
    if (waiting.tab === undefined || !names.includes(waiting.tab)) linkWaiting(line, waiting, alone && Date.now() - (missing.get(line) ?? Date.now()) >= TAKEN_OVER)
  }
  clearTimeout(again)
  if (theirs().length > 0 && !state.offline) again = setTimeout(() => void linkTheirs(), LOOK_AGAIN)
}

/** `sure`: what is not to be found here is gone, and not in the hands of another tab. The line waits no longer then. */
function linkWaiting(line: string, waiting: WaitingLine, sure: boolean) {
  const lost = () => {
    if (!missing.has(line)) missing.set(line, Date.now())
    if (!sure) return
    drop(line)
    editor.value?.forgetLine(line)
  }
  const added = library.addedTodo(waiting.todo)
  if (added === undefined) {
    missing.delete(line)
    return
  }
  if (added === 'gone') {
    lost()
    return
  }
  if (added === 'refused') {
    drop(line)
    editor.value?.forgetLine(line)
    library.dropTodo(waiting.todo)
    note.value = 'Folio could not add the to-do to Folio Tasks. Connect Docs again in Hypersona to allow it.'
    return
  }
  const on = pageLeft(waiting.page)
  if (on === undefined) {
    // The page is gone. One that waits to be deleted comes back with Undo.
    if (state.loaded && !state.offline && !held.waiting) lost()
    return
  }
  const open = page.value?.key === on.key
  // `editorReady` comes back here.
  if (open && editorOfPage()?.text() === undefined) return
  if (open) editorOfPage()!.stillAdding([[line, waiting.text]])
  const now = open ? editorOfPage()!.linkLine(line, added.address) : linkLeft(on, waiting, added.address)
  if (now === undefined) {
    lost()
    return
  }
  drop(line)
  if (now.text !== waiting.name) library.renameTodo(added.address, now.text)
  // A line that is not ticked says nothing: the to-do can have been done in Folio Tasks meanwhile.
  if (now.checked) library.setTodoDone(added.address, true)
  if (open) {
    // The stored page has the link from here on, so what the person types on in the line counts as theirs.
    saveNow()
    followTodos()
  }
  const href = tasksHref()
  showToast({ text: `Added “${now.text}” to Folio Tasks, Inbox`, action: 'Open', ...(href === undefined ? {} : { href }) })
}

function drop(line: string) {
  missing.delete(line)
  lines.drop(line)
}

/** Links the line of a page that is not open, and answers what it says. Undefined when it is not there any more. */
function linkLeft(on: Page, says: WaitingLine, iri: string): { text: string, checked: boolean } | undefined {
  const linked = linkedLine(library.read(on).markdown, says, iri, isTodo, href => library.isPage(addressIn(href, docsAddress)))
  if (linked === undefined) return undefined
  library.save(on, linked.markdown)
  library.linkTodo(on, iri, true)
  return { text: says.text, checked: linked.checked }
}

/** How long a link waits for what the person just did to be stored, in ms, before it opens all the same. */
const STORED_WITHIN = 1500
/** Where the tab goes once that is stored. */
let goingTo: string | undefined

/** Stores what the person did up to now: a to-do line they just typed is a to-do first, and the line links to it. */
async function storeAll() {
  saveNow()
  await library.flush()
  linkLines()
  saveNow()
  await library.flush()
  // The page's address, for the way back, follows a page that was stored just now.
  await nextTick()
}

/**
 * A link that takes the tab away, such as the list of the to-do line just typed, first lets that be stored: the tab
 * would end the requests, and the list would not have the to-do (THU-1435). A link that opens elsewhere goes its way.
 */
useEventListener(document, 'click', async (event: MouseEvent) => {
  const link = (event.target as Element | null)?.closest?.('a')
  if (link == null || link.href === '' || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  if ((link.target !== '' && link.target !== '_self') || link.hasAttribute('download') || link.closest('.ProseMirror') !== null) return
  editorOfPage()?.leaveLine()
  saveNow()
  if (!library.waiting()) return
  event.preventDefault()
  const underWay = goingTo !== undefined
  goingTo = link.href
  if (underWay) return
  await Promise.race([storeAll(), new Promise(resolve => setTimeout(resolve, STORED_WITHIN))])
  const to = goingTo
  goingTo = undefined
  if (to !== undefined) window.location.assign(to)
})

/** The person ticked a to-do line: the to-do changes, and the line follows it. */
function tick(todo: string, done: boolean) {
  try {
    library.setTodoDone(todo, done)
  }
  catch (error) {
    failed(error, 'tick the to-do')
  }
}

// A to-do changed in Folio Tasks, or here: its lines in the open page show the same tick and name.
function followTodos() {
  const page = editorOfPage()
  page?.syncTodos(() => typedOn(page.normal(reconciled ?? ''), page.text() ?? '', isTodo))
}
watch([() => state.todos, () => state.linksRead], followTodos, { deep: true, flush: 'post' })

/** The menu of one to-do line (frame 472:9363): open it in Folio Tasks, give it a due date, or take it off the page. */
const lineMenu = shallowRef<{ todo: string, at: DOMRect }>()
const lineMenuTodo = computed(() => lineMenu.value === undefined ? undefined : state.todos.find(t => t.id === lineMenu.value!.todo))
const dueDraft = ref<string>()
const dueField = ref<HTMLInputElement>()
// The date field takes the focus as it opens from the line menu.
watch(dueDraft, (now, before) => { if (before === undefined && now !== undefined) void nextTick(() => dueField.value?.focus()) })
function openLineMenu(todo: string, at: DOMRect) {
  lineMenu.value = { todo, at }
  dueDraft.value = undefined
}
function setDue(value: string) {
  const todo = lineMenu.value?.todo
  if (todo === undefined) return
  library.setTodoDue(todo, value === '' ? undefined : new Date(`${value}T09:00:00`).toISOString())
  lineMenu.value = undefined
}
function removeLine() {
  const todo = lineMenu.value?.todo
  lineMenu.value = undefined
  if (todo !== undefined) editor.value?.removeTodoLine(todo)
}

/** True while the name of a new folder is typed, in the sidebar. */
const adding = ref(false)
const addName = ref('')

async function startFolder() {
  adding.value = true
  addName.value = ''
  // The name field sits with the pages: on a phone, show that pane, even when the button was the empty state's.
  phonePane.value = 'side'
  // autofocus counts only when a page loads: the field comes later, from a button that keeps the focus.
  await nextTick()
  document.querySelector<HTMLInputElement>('.side-input')?.focus()
}

/**
 * Opens a new page at once, with the caret in its title (THU-1437). It is blank until the person gives it a title,
 * words, an icon or a cover: only then is it made, so a page nobody wrote on is never stored. With a `title`, typed in
 * Find, it is made right away and the caret stands under it.
 */
function startPage(folder: string, title = '', into?: Page) {
  // Pressed while the pages are still read: the new page does not wait for them, and stays once they are there.
  beginning.value ||= !state.loaded
  open(blankPage(folder, into))
  titleDraft.value = title
  titleTyped = title !== ''
  if (title === '') {
    caretNext = false
    void nextTick(() => titleField.value?.focus())
    return
  }
  caretNext = true
  endTitle()
}

/** Starts a page in another one. It is stored in the folder that one is in. */
const startIn = (into: Page) => startPage(into.folder ?? state.home, '', into)

/** Starts a page in the open one, which is made first when it is blank. */
function startInside() {
  try {
    const into = begin()
    if (into !== undefined) startIn(into)
  }
  catch (error) {
    failed(error, 'add the page')
  }
}

/** A page was dragged into another one in the sidebar, or out of the one it was in. */
function put(p: Page, into: Page | undefined) {
  const [from, position] = [tree.value.above(p), p.position]
  const move = (to: Page | undefined, at?: number) => {
    try {
      library.put(p, to, at)
    }
    catch (error) {
      failed(error, 'move the page')
    }
  }
  move(into)
  // Out of a page it stands in its folder again. The words are those of round v342.
  showToast({ text: `Moved to ${(into ?? folderOf(p))?.title ?? 'Your pages'}`, action: 'Undo', run: () => move(from, position) })
}

/** Makes the open page when it is still blank, and answers the page there is then. The editor goes on as it is. */
function begin(): Page | undefined {
  const current = opened.value
  if (current === undefined || !isBlank(current.page)) return current?.page
  const into = tree.value.above(current.page)
  const made = library.create(current.page.folder ?? state.home, titleDraft.value, into)
  opened.value = { ...current, page: made }
  begun.value = made.key
  recent.touch(made.key)
  named(made)
  return made
}

/** A new editor is made: give it the caret when the page asked for it. */
function editorReady() {
  catchUp()
  bringBack()
  const on = page.value
  editorOfPage()?.stillAdding(lines.all().filter(([, waiting]) => pageLeft(waiting.page)?.key === on?.key).map(([line, { text }]) => [line, text]))
  linkLines()
  // The to-dos can have changed while the page was not open: its lines show that before the person changes one.
  followTodos()
  if (!caretNext) return
  caretNext = false
  editor.value?.focus()
}

function finishFolder() {
  const title = addName.value.trim()
  if (!adding.value) return
  adding.value = false
  if (title === '') return
  try {
    library.createFolder(title)
  }
  catch (error) {
    failed(error, 'add the folder')
  }
}

/** What the quick switcher finds in Folio Docs: the pages by name, and what can be made. */
const finder: Finder = (query) => {
  const matching = matches(state.pages, query, p => p.title, p => library.read(p).markdown)
  // Nothing typed: the pages opened last on this device come first, as Recent.
  const pages = (query === '' ? recent.sort(matching, each => each.thing.key) : matching).slice(0, MOST).map(({ thing: p, inside }) => ({
    id: `page-${p.key}`,
    title: p.title,
    // Found by its title: the folder it is in. Found by its text: the words around what was typed.
    hint: inside ?? tree.value.above(p)?.title ?? state.folders.find(folder => folder.container === p.folder)?.title ?? 'Page',
    icon: 'page' as const,
    ...(p.details.icon === undefined ? {} : { face: p.details.icon }),
    address: addressOf(p.resource ?? p.key),
    run: () => open(p),
  }))
  const home = state.home
  const actions = home === undefined
    ? []
    : query === ''
      ? [
          { id: 'new-page', title: 'New page', icon: 'plus' as const, run: () => startPage(home) },
          { id: 'new-folder', title: 'New folder', icon: 'plus' as const, run: () => void startFolder() },
        ]
      : [{
          id: 'new-page-named',
          title: `New page “${query}”`,
          icon: 'plus' as const,
          run: () => startPage(home, query),
        }]
  return [{ label: query === '' ? 'Recent' : 'Pages', items: pages }, { label: DO, items: actions }]
}

const titleField = ref<HTMLTextAreaElement | null>()
/** The title is a field while the person types in it, and on a page that has none yet. */
const titling = computed(() => renaming.value || (page.value !== undefined && (page.value.key === begun.value || (page.value.details.title === undefined && page.value.title === NO_TITLE))))
/** What the title was when the person went to it, for Esc. */
let titleWas: string | undefined
/** True while the field has something that is not stored yet. */
let titleTyped = false
/** True once the person typed in the field, until they leave it. */
let titleTouched = false
let titleTimer: ReturnType<typeof setTimeout> | undefined

/** The field is as high as its text, so a long title goes on over the next line as it does on the page. */
function growTitle() {
  const field = titleField.value
  if (field == null) return
  const line = Number.parseFloat(getComputedStyle(field).lineHeight)
  if (Number.isNaN(line)) return
  field.style.height = '0'
  // Whole lines, so the title has the same height once it is no field: letters that hang below a line add to scrollHeight.
  field.style.height = `${Math.max(1, Math.round(field.scrollHeight / line)) * line}px`
}
watch([titleField, titleDraft], () => void nextTick(growTitle))
useEventListener(window, 'resize', growTitle)

/** Turns the title into a field, with the caret where the person pressed, or after the last letter. */
function startRename(event?: MouseEvent) {
  // A title that was selected, to copy it, stays as it is.
  if (page.value === undefined || (event !== undefined && document.getSelection()?.isCollapsed === false)) return
  const spot = event === undefined ? undefined : document.caretPositionFromPoint?.(event.clientX, event.clientY)
  // A page without a title shows `New page`, or its first heading. Only the heading is a title to go on from.
  titleDraft.value = page.value.details.title ?? (page.value.title === NO_TITLE ? '' : page.value.title)
  toTitle()
  // The title field takes the focus as it opens, the person just asked to rename.
  void nextTick(() => {
    const at = spot?.offsetNode.nodeType === Node.TEXT_NODE ? spot.offset : titleDraft.value.length
    titleField.value?.focus()
    titleField.value?.setSelectionRange(at, at)
  })
}

/** The person is in the title: it stays a field until they leave it, also once the page has a title. */
function toTitle() {
  if (renaming.value) return
  titleWas = titleDraft.value
  titleTyped = false
  titleTouched = false
  renaming.value = true
}

// A title given on another device, or in another app, shows. What the person typed in the field themselves stays.
watch(() => page.value?.details.title, (title) => {
  if (title === undefined || titleTouched) return
  titleDraft.value = title
  titleWas = title
  if (!renaming.value) begun.value = undefined
})

function titleChanged() {
  // A title is one line, also when lines are pasted in it.
  titleDraft.value = titleDraft.value.replace(/[\r\n]+/g, ' ')
  titleTyped = true
  titleTouched = true
  // The first letter makes a blank page. After that the title is stored while the person types on, not only at a pause.
  if (page.value !== undefined && isBlank(page.value)) saveTitle()
  else titleTimer ??= setTimeout(saveTitle, 700)
}

/** Stores the title that was typed. An empty one leaves the page the title it has. */
function saveTitle() {
  clearTimeout(titleTimer)
  titleTimer = undefined
  const p = page.value
  const title = titleDraft.value.trim()
  if (p === undefined || !titleTyped) return
  titleTyped = false
  if (title === '' || (!isBlank(p) && title === p.title)) return
  try {
    wrote.value = true
    if (isBlank(p)) begin()
    else library.rename(p, title)
  }
  catch (error) {
    failed(error, isBlank(p) ? 'add the page' : 'rename the page')
  }
}

function endTitle() {
  saveTitle()
  renaming.value = false
  titleTouched = false
  if (page.value?.details.title !== undefined) begun.value = undefined
}

/** Enter and the arrow down go from the title to the words under it. */
function fromTitle(event: KeyboardEvent) {
  if (event.isComposing) return
  if (event.key === 'Escape') {
    // Nothing typed is nothing to take back: the title can have changed elsewhere meanwhile.
    if (titleTouched && titleWas) {
      titleDraft.value = titleWas
      titleTyped = true
    }
    titleField.value?.blur()
  }
  else if (event.key === 'Enter' || (event.key === 'ArrowDown' && titleField.value?.selectionStart === titleDraft.value.length)) {
    event.preventDefault()
    endTitle()
    editor.value?.focus()
  }
}

function remove() {
  menuOpen.value = false
  // What was typed a moment ago makes a blank page a page, which Undo can bring back.
  if (page.value !== undefined && isBlank(page.value)) saveNow()
  const p = page.value
  if (p === undefined) return
  const pages = inOrder.value
  const at = pages.findIndex(each => each.key === p.key)
  // The pages in it go with it.
  const along = tree.value.below(p)
  const next = pages[at + along.length + 1] ?? pages[at - 1]
  if (isBlank(p)) {
    opened.value = undefined
    if (next !== undefined) open(next)
    if (narrowShell.value) phonePane.value = 'side'
    return
  }
  try {
    // What was typed last is on the page that Undo brings back, also when it could not be saved.
    saveNow()
    leaveUnsaved()
    showToast({ text: along.length === 0 ? `Deleted “${p.title}”` : `Deleted “${p.title}” and the ${along.length === 1 ? 'page' : `${along.length} pages`} in it`, action: 'Undo', run: () => undoRemove(p.key) })
    held.hold(nameOf(p), ...along.map(nameOf))
    removed = [p, ...along]
    opened.value = undefined
    // The page after it opens, as it moves up in the sidebar. A phone shows the pages.
    if (next !== undefined) open(next)
    if (narrowShell.value) phonePane.value = 'side'
  }
  catch (error) {
    failed(error, 'delete the page')
  }
}

function undoRemove(key: string) {
  if (!held.undo()) return
  removed = []
  const back = state.pages.find(each => each.key === key)
  if (back !== undefined) open(back)
}

/** The box around the change on the page, over every line it takes; undefined when its text is no longer there. */
function boxOf(s: Suggestion): DOMRect | undefined {
  const boxes = marksOf(s).map(mark => mark.getBoundingClientRect())
  if (boxes.length === 0) return undefined
  const left = Math.min(...boxes.map(box => box.left))
  const top = Math.min(...boxes.map(box => box.top))
  return new DOMRect(left, top, Math.max(...boxes.map(box => box.right)) - left, Math.max(...boxes.map(box => box.bottom)) - top)
}
const marksOf = (s: Suggestion) => [...document.querySelectorAll<HTMLElement>('.page-editor [data-suggestion]')].filter(mark => mark.dataset.suggestion === keyOf(s))

/** Opens a suggestion at its change on the page, or in the middle of the window when the page no longer has the text. */
function review(s: Suggestion) {
  popover.value = { suggestion: s, at: boxOf(s) ?? new DOMRect(window.innerWidth / 2 - 150, window.innerHeight / 3, 0, 0) }
}

/** The place of the open suggestion among the page's suggestions, from 1. */
const reviewing = computed(() => {
  const open = popover.value?.suggestion
  const index = open === undefined ? -1 : state.suggestions.findIndex(s => keyOf(s) === keyOf(open))
  return index === -1 ? undefined : index + 1
})

/** Goes to the next or the previous suggestion, and from the last to the first. */
function step(by: 1 | -1) {
  const count = state.suggestions.length
  const from = reviewing.value ?? (by === 1 ? 0 : 1)
  const next = state.suggestions[(from - 1 + by + count) % count]
  if (next === undefined) return
  marksOf(next)[0]?.scrollIntoView({ block: 'center' })
  review(next)
}

/** The review bar shows while the page has suggestions. On a phone the formatting row takes its place while typing. */
const showReview = computed(() => page.value !== undefined && state.suggestions.length > 0 && !(phone.value && formatting.value !== undefined))
const nothingFits = computed(() => state.suggestions.every(s => stale.has(keyOf(s))))

function accept(s: Suggestion) {
  if (editor.value?.accept(s) !== true) {
    stale.add(keyOf(s))
    return
  }
  dismiss(s)
}

function dismiss(s: Suggestion) {
  try {
    library.dismiss(s)
    popover.value = undefined
  }
  catch (error) {
    failed(error, 'close the suggestion')
  }
}

function acceptAll() {
  for (const s of [...state.suggestions]) {
    if (!stale.has(keyOf(s))) accept(s)
  }
}

function reply(s: Suggestion, text: string) {
  try {
    library.reply(s, { text, author: 'You', created: new Date().toISOString() })
    const updated = state.suggestions.find(x => x.id === s.id)
    if (updated && popover.value) popover.value = { ...popover.value, suggestion: updated }
  }
  catch (error) {
    failed(error, 'send the reply')
  }
}

/** Puts the chosen picture at the caret, or a link when the person gave an address. */
function insertPicture(chosen: Chosen) {
  addingPicture.value = false
  if (chosen.kind === 'link') editor.value?.insertLink(chosen.iri, chosen.name)
  else editor.value?.insertImage(chosen.iri, chosen.alt)
}

function mention(person: Person) {
  picker.value = undefined
  editor.value?.insertMention(person)
  try {
    const p = begin()
    if (p === undefined) return
    library.mention(p, person)
  }
  catch (error) {
    failed(error, 'record the mention')
  }
}

function linkTodo(id: string, on: boolean) {
  try {
    const p = begin()
    if (p === undefined) return
    library.linkTodo(p, id, on)
  }
  catch (error) {
    failed(error, 'link the to-do')
  }
}

function linkDeck(id: string | undefined) {
  try {
    const p = begin()
    if (p === undefined) return
    library.linkDeck(p, id)
    linking.value = undefined
  }
  catch (error) {
    failed(error, 'link the deck')
  }
}

/** Pictures from the person's Hypersona, read with the app's token. */
const pictures = pictureLoader(authed, props.config.issuer)
const loadImage = pictures.load

/** The cover or icon picker that is open (round v126), and whether the person is choosing a picture as the cover. */
const choosing = ref<'cover' | 'icon'>()
const choosingCoverPicture = ref(false)
const { src: coverSrc, paper: coverPaper, tall: coverTall } = pageCover(() => page.value?.details.cover, loadImage)

function setCover(cover: string | undefined) {
  choosing.value = undefined
  if (page.value === undefined) return
  // A change the person made, so the top bar says Saved once it is stored.
  wrote.value = true
  library.setCover(begin()!, cover)
}

function setIcon(icon: string | undefined) {
  choosing.value = undefined
  if (page.value === undefined) return
  // A change the person made, so the top bar says Saved once it is stored.
  wrote.value = true
  library.setIcon(begin()!, icon)
}

function closeMenus() {
  menuOpen.value = false
  choosing.value = undefined
}
// The page menu and the cover and icon pickers close with Esc and with a press outside them.
useEventListener(window, 'keydown', (event: KeyboardEvent) => {
  if ((event.metaKey || event.ctrlKey) && event.shiftKey && event.key.toLowerCase() === 'c' && page.value?.resource !== undefined) {
    event.preventDefault()
    void copyLink()
    return
  }
  if (event.key !== 'Escape') return
  closeMenus()
  popover.value = undefined
})
/** A link to a page of someone else opens where Folio shows what others share, which also says when it is not shared any more. */
function sentOn(wanted: string): boolean {
  if (!ofSomeoneElse(wanted, props.client.base, props.persona.id)) return false
  window.location.replace(`${PATHS.shared}#${encodeURIComponent(wanted)}`)
  return true
}
// Back and Forward after a link to another page was followed, and an address pasted in this tab.
useEventListener(window, 'popstate', () => {
  const wanted = namedIn(window.location.hash)
  if (sentOn(wanted)) return
  const to = pageLeft(wanted)
  if (to !== undefined && to.key !== page.value?.key) open(to)
  // That page is gone: the address goes on naming the one that shows.
  else if (page.value !== undefined) named(page.value)
})
useEventListener(window, 'pointerdown', (event: PointerEvent) => {
  if ((event.target as Element | null)?.closest?.('.more, .cover-picker, .icon-picker') == null) closeMenus()
})

/** The person asked for a new page: it is there before the other pages are read. */
const beginning = ref(false)
let narrow: MediaQueryList | undefined
const follow = () => (phone.value = narrow?.matches ?? false)

onMounted(async () => {
  narrow = typeof window.matchMedia === 'function' ? window.matchMedia('(max-width: 760px)') : undefined
  follow()
  narrow?.addEventListener('change', follow)
  const wanted = namedIn(window.location.hash)
  if (sentOn(wanted)) return
  // Home and the other parts send the person here for a new page, with its title when it was typed in Find.
  const asked = newPageIn(window.location.hash)
  if (asked !== undefined) {
    startPage(state.home, asked)
  }
  try {
    opening = library.open()
    void held.resume(opening)
    await opening
    void dropGone().catch(() => undefined)
    bringing = setTimeout(() => void library.putBack(left, p => p.key === page.value?.key || putBack.has(p.key)).catch(() => undefined), DEVICE_TIME)
    const linked = pageLeft(wanted)
    const first = linked ?? loose.value[0] ?? state.pages[0]
    // What the person opened while the pages were read stays: a new page, or a page of the list.
    if (first && opened.value === undefined) {
      // The pane the person is in stays: a page they opened while the pages loaded, or the pages.
      const pane = phonePane.value
      open(first)
      // A link to a page opens it, as a link to a list does in Tasks. Otherwise, and while a folder gets its name, the
      // first page opens behind the pages.
      phonePane.value = linked !== undefined && !adding.value ? 'main' : pane
    }
  }
  catch (error) {
    failed(error, 'read your docs')
  }
})

onBeforeUnmount(() => {
  narrow?.removeEventListener('change', follow)
  saveNow()
  leaveUnsaved()
  goingTo = undefined
  clearTimeout(dropping)
  clearTimeout(bringing)
  clearTimeout(again)
  closed = true
  docs.release()
  clearTimeout(toastTimer)
  held.close()
  library.close()
  pictures.close()
})

watch(() => state.suggestions, (list) => {
  const live = new Set(list.map(keyOf))
  for (const key of stale) if (!live.has(key)) stale.delete(key)
})
</script>

<template>
  <DefineMore>
    <div v-if="page" class="more">
      <Button type="button" variant="ghost" size="icon-sm" class="icon-button text-base text-(--f-muted)" aria-label="More" :aria-expanded="menuOpen" @click="menuOpen = !menuOpen">
        <Icon name="more" :size="18" />
      </Button>
      <PageMenu v-if="menuOpen" :stored="page.resource !== undefined" :access="manage" :phone="narrowShell" @act="onPage" @close="menuOpen = false" />
    </div>
  </DefineMore>

  <FolioShell :trail="trail" :details="stored" :finder="finder" v-model:phone-pane="phonePane" :offline="state.offline" :due="due" :things="things" @new-page="startPage(state.home)">
    <template #pages>
      <PageList :folders="state.folders" :pages="listed" :home="state.home" :current="page?.key" @open="pick" @add="startPage" @add-in="startIn" @put="put" />
      <form v-if="adding" class="side-form" @submit.prevent="finishFolder">
        <Input
          v-model="addName"
          class="side-input"
          aria-label="Name of the new folder"
          placeholder="Folder name"
          autofocus
          @keydown.esc="adding = false"
          @blur="finishFolder"
        />
      </form>
      <p v-else class="docs-add">
        <button type="button" class="folio-nav folio-new" @click="startPage(state.home)">
          <Icon name="plus" :size="16" />
          <span class="folio-nav-name">New page</span>
        </button>
        <button type="button" class="folio-nav folio-new" @click="startFolder">
          <Icon name="plus" :size="16" />
          <span class="folio-nav-name">New folder</span>
        </button>
      </p>
    </template>

    <template #top>
      <p v-if="!narrowShell" class="save-state" role="status">
        {{ saveText }}
      </p>
      <ShareButton v-if="!narrowShell" :title="page?.title ?? 'this page'" what="the page" :thing="page?.resource === undefined ? undefined : { item: page.resource }" />
      <UseMore v-if="!narrowShell" />
    </template>

    <div class="docs">
      <ShareButton v-if="narrowShell" ref="phoneShare" sheet-only :title="page?.title ?? 'this page'" what="the page" :thing="page?.resource === undefined ? undefined : { item: page.resource }" />
      <header v-if="narrowShell" class="docs-phone-bar">
        <Button type="button" variant="ghost" size="sm" class="docs-phone-back" @click="goBack">
          <Icon name="back" /><span class="truncate">{{ backLabel }}</span>
        </Button>
        <p class="save-state" role="status">
          {{ saveText }}
        </p>
        <span class="docs-phone-end">
          <!-- Pressing Done must not take the focus first: the button would go before the tap lands. -->
          <Button v-if="formatting !== undefined" type="button" variant="ghost" size="sm" class="docs-phone-done" @mousedown.prevent @click="doneTyping">
            Done
          </Button>
          <UseMore v-else />
        </span>
      </header>

      <p v-if="notes" class="note" role="alert">
        {{ notes }}
        <Button v-if="offered" type="button" variant="link" size="xs" class="add-other mr-3 h-auto p-0 text-(--f-agent)" @click="addOthers">Add the other text</Button>
        <Button type="button" variant="link" size="xs" class="h-auto p-0 text-(--f-agent)" @click="closeNote">Close</Button>
      </p>

      <div v-if="!state.loaded && !beginning" class="state" data-state="loading">
        Reading your docs…
      </div>
      <div v-else-if="!page" class="state" data-state="empty">
        <h2>No pages yet</h2>
        <p>Write notes and plans here. A to-do you type on a page shows up in Folio Tasks too.</p>
        <Button type="button" class="primary" @click="startPage(state.home)">
          New page
        </Button>
      </div>
      <template v-else>
        <article class="sheet">
          <div v-if="coverSrc" class="cover has-picture" :class="{ tall: coverTall }">
            <img :src="coverSrc" alt="" :class="{ 'on-screen': coverPaper }">
            <img v-if="coverPaper" :src="coverPaper" alt="" class="on-paper">
            <div class="cover-actions">
              <Button type="button" variant="secondary" size="sm" class="change-cover" @click="choosing = 'cover'">
                <Icon name="picture" :size="15" />Change cover
              </Button>
            </div>
          </div>
          <div class="page-head" :class="{ 'with-cover': coverSrc, 'with-icon': page.details.icon }">
            <button v-if="page.details.icon" type="button" class="doc-icon" aria-label="Change icon" @click="choosing = 'icon'">
              {{ page.details.icon }}
            </button>
            <div class="head-actions">
              <Button v-if="!page.details.icon" type="button" variant="ghost" size="sm" class="add-icon text-(--f-muted)" @click="choosing = 'icon'">
                <Icon name="smile" :size="15" />Add icon
              </Button>
              <Button v-if="!coverSrc" type="button" variant="ghost" size="sm" class="add-cover text-(--f-muted)" @click="choosing = 'cover'">
                <Icon name="picture" :size="15" />Add cover
              </Button>
            </div>
            <CoverPicker
              v-if="choosing === 'cover'"
              :phone="phone"
              :has-cover="page.details.cover !== undefined"
              @pick="iri => setCover(iri)"
              @pictures="choosing = undefined; choosingCoverPicture = true"
              @remove="setCover(undefined)"
              @close="choosing = undefined"
            />
            <IconPicker
              v-if="choosing === 'icon'"
              :phone="phone"
              :has-icon="page.details.icon !== undefined"
              @pick="emoji => setIcon(emoji)"
              @remove="setIcon(undefined)"
              @close="choosing = undefined"
            />
          </div>
          <h1 v-if="!titling" class="page-title" @click="startRename">
            {{ page.title }}
          </h1>
          <textarea v-else ref="titleField" v-model="titleDraft" class="page-title editing" rows="1" aria-label="Page title" :placeholder="NO_TITLE" @focus="toTitle" @input="titleChanged" @keydown="fromTitle" @blur="endTitle" />
          <ul v-if="inside.length > 0" class="inside-pages" aria-label="Pages in this page">
            <li v-for="each in inside" :key="each.key">
              <button type="button" @click="open(each)">
                <span v-if="each.details.icon" aria-hidden="true">{{ each.details.icon }}</span>
                <Icon v-else name="page" :size="15" /><span class="inside-name">{{ each.title }}</span>
              </button>
            </li>
          </ul>
          <dl v-if="hasProperties" class="properties">
            <template v-if="mentioned.length > 0">
              <dt><span class="prop-icon people" aria-hidden="true" />People</dt>
              <dd class="chips">
                <span v-for="person in mentioned" :key="person.id" class="mention" :class="{ unknown: sorted.unknown.includes(person.id) }">{{ person.name }}</span>
              </dd>
            </template>
            <!-- Tags wait for docs 1.1.0, whose DocumentDetails holds them (THU-527): until then the row is left out. -->
            <template v-if="taskLists.length > 0 && state.linksRead">
              <dt><span class="prop-icon tasks" aria-hidden="true" />Tasks</dt>
              <dd class="linked-lists">
                <a v-for="list in taskLists" :key="list.title" class="linked-list" :href="tasksHref(list.container)">
                  <span class="list-glyph" aria-hidden="true" />{{ list.title }}<span class="linked-count">· {{ list.count }} linked</span>
                </a>
              </dd>
            </template>
            <template v-if="sorted.deck">
              <dt><span class="prop-icon deck" aria-hidden="true" />Deck</dt>
              <dd>
                <a class="linked-deck" :href="slidesHref(sorted.deck.id)"><span class="deck-glyph" aria-hidden="true" />{{ sorted.deck.title }}</a>
              </dd>
            </template>
          </dl>
          <Editor
            :key="generation"
            :turn="generation"
            ref="editor"
            :markdown="opened!.markdown"
            :suggestions="state.suggestions"
            :people="state.people"
            :active="popover ? keyOf(popover.suggestion) : undefined"
            :load-image="loadImage"
            :menu-open="slashOpen || atOpen"
            :pages="links"
            :docs="docsAddress"
            :todos="state.todos"
            :is-todo="isTodo"
            :lists="state.linksRead ? listTitles : undefined"
            :todos-read="state.linksRead"
            :base="client.base"
            :menu="blockMenu"
            @ready="editorReady"
            @change="changed"
            @words="firstWords"
            @typed-todo="typedTodo"
            @tick="tick"
            @todo-menu="openLineMenu"
            @formatting="f => (formatting = f)"
            @slash="onSlash"
            @menu-key="onMenuKey"
            @select="review"
            @stale="list => { stale.clear(); list.forEach(s => stale.add(keyOf(s))) }"
            @at="at => (typedAt = at)"
            @open-page="openLinked"
            @block-menu="block => (blockMenu = block)"
            @outline="parts => (outline = parts)"
          />
          <ul v-if="linkedTodos.length > 0" class="linked-todos" aria-label="Linked to-dos">
            <li v-for="todo in linkedTodos" :key="todo.id">
              <a class="linked-todo" :class="{ done: todo.done }" :href="tasksHref(todo.list)">
                <span class="todo-circle" :aria-label="todo.done ? 'Done' : 'Not done'" role="img" />
                <span class="todo-name">{{ todo.name }}</span>
                <span v-if="todo.due && !todo.done" class="due-tag" :class="dueTag(todo.due).tone">{{ dueTag(todo.due).label }}</span>
                <span v-if="state.linksRead" class="todo-list"><span class="list-glyph" aria-hidden="true" />{{ listTitle(todo, listTitles) }}</span>
              </a>
            </li>
          </ul>
        </article>
        <ReviewBar
          v-if="showReview"
          :agents="agents"
          :count="state.suggestions.length"
          :at="reviewing"
          :blocked="nothingFits"
          @step="step"
          @accept-all="acceptAll"
        />
      </template>
    </div>

    <SuggestionPopover
      v-if="popover"
      :suggestion="popover.suggestion"
      :at="popover.at"
      :stale="stale.has(keyOf(popover.suggestion))"
      :busy="busy"
      @accept="accept(popover.suggestion)"
      @reject="dismiss(popover.suggestion)"
      @reply="text => reply(popover!.suggestion, text)"
      @close="popover = undefined"
    />
    <AddMediaDialog
      v-if="addingPicture && page"
      title="Add to this page"
      insert-label="Insert in the page"
      :store="media"
      :kinds="['image']"
      start="image"
      read-only
      note="The page links to the picture in your Hypersona."
      @choose="insertPicture"
      @close="addingPicture = false"
    />
    <AddMediaDialog
      v-if="choosingCoverPicture && page"
      title="Choose a cover"
      insert-label="Use as cover"
      :store="media"
      :kinds="['image']"
      start="image"
      read-only
      note="The page links to the picture in your Hypersona."
      @choose="chosen => { choosingCoverPicture = false; if (chosen.kind !== 'link') setCover(chosen.iri) }"
      @close="choosingCoverPicture = false"
    />
    <LinkDialog
      v-if="linking && page"
      :what="linking"
      :todos="state.todos"
      :lists="state.lists"
      :decks="state.decks"
      :linked="linkedIds"
      @todo="linkTodo"
      @deck="linkDeck"
      @close="linking = undefined"
    />
    <PhoneBar
      v-if="showBar && formatting && phone"
      :state="formatting"
      @format="what => editor?.format(what)"
      @turn="kind => editor?.turnTo(kind)"
      @add="what => editor?.addBlock(what)"
      @link="href => { asked(); editor?.format('link', href) }"
      @mention="picker = formatting?.rect"
      @picture="addingPicture = true"
      @todos="linkTodos"
      @block="action => onBlock(action, undefined, action === 'up' || action === 'down')"
      @undo="away => editor?.undo(away)"
      @hold="on => editor?.hold(on)"
      @back="asked(); editor?.focus()"
      @left="doneTyping"
      @placed="placed"
    />
    <FormatBar
      v-else-if="showBar && formatting"
      :state="formatting"
      :card="linkCard"
      @format="what => editor?.format(what)"
      @link="href => { asked(); editor?.format('link', href) }"
      @mention="at => (picker = at)"
      @back="asked(); editor?.focus()"
    />
    <SlashMenu
      v-if="slashOpen && slash"
      :at="slash.rect"
      :query="slash.query"
      :items="slashItems"
      :pressed="menuPressed"
      @pick="pickSlash"
      @close="slashClosed = true; editor?.focus()"
    />
    <AtMenu
      v-else-if="atOpen && typedAt"
      :at="typedAt.rect"
      :query="typedAt.query"
      :pages="others"
      :people="state.people"
      :pressed="menuPressed"
      @pick="pickAt"
      @close="editor?.closeAt(); editor?.focus()"
    />
    <BlockMenu v-if="blockMenu" :block="blockMenu" @act="action => onBlock(action, blockMenu?.pos)" @close="blockMenu = undefined; editor?.focus()" />
    <PageOutline v-if="page && !narrowShell" :parts="outline" @go="pos => editor?.goTo(pos)" />
    <div v-if="lineMenu" class="line-menu-scrim" @click="lineMenu = undefined" />
    <div
      v-if="lineMenu"
      class="line-menu"
      role="menu"
      :aria-label="`To-do ${lineMenuTodo?.name ?? ''}`"
      :style="{ top: `${lineMenu.at.bottom + 6}px`, left: `${Math.max(16, lineMenu.at.right - 250)}px` }"
      @keydown.esc="lineMenu = undefined"
    >
      <p class="line-menu-label">
        In Folio Tasks · {{ lineMenuTodo && state.linksRead ? listTitle(lineMenuTodo, listTitles) : 'Inbox' }}
      </p>
      <a class="line-menu-item" role="menuitem" :href="tasksHref(lineMenuTodo?.list)" @click="lineMenu = undefined">
        <span class="line-menu-glyph" aria-hidden="true"><Icon name="open" :size="15" /></span>Open in Folio Tasks
      </a>
      <button v-if="dueDraft === undefined" type="button" class="line-menu-item" role="menuitem" @click="dueDraft = lineMenuTodo?.due?.slice(0, 10) ?? ''">
        <span class="line-menu-glyph" aria-hidden="true"><Icon name="calendar" :size="15" /></span>Change due date
      </button>
      <label v-else class="line-menu-due">
        <span class="sr-only">Due date</span>
        <input ref="dueField" type="date" :value="dueDraft" @change="e => setDue((e.target as HTMLInputElement).value)">
      </label>
      <button type="button" class="line-menu-item remove-line" role="menuitem" @click="removeLine">
        <span class="line-menu-glyph" aria-hidden="true"><Icon name="close" :size="15" /></span>Remove from page
      </button>
      <p class="line-menu-note">
        The to-do stays in Folio Tasks.
      </p>
    </div>
    <PeoplePicker v-if="picker" :people="state.people" :at="picker" @pick="mention" @close="picker = undefined; editor?.focus()" />

    <template #note>
      <!-- A press keeps the caret in the page: without it the formatting row goes, and the note moves away under the finger. -->
      <p v-if="toast" class="switch-note move-note docs-toast" :class="{ raised: showReview, typed: phone && formatting !== undefined }" role="status">
        <span>{{ toast.text }}</span>
        <a v-if="toast.href" :href="toast.href" class="toast-action" @click="toast = undefined">{{ toast.action }}</a>
        <button v-else-if="toast.action" type="button" class="toast-action" @mousedown.prevent @click="toast.run?.(); toast = undefined">
          {{ toast.action }}
        </button>
      </p>
    </template>
  </FolioShell>
</template>
