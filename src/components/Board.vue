<script setup lang="ts">
import ShareButton from '@/sharing/ShareButton.vue'
import { DragDropProvider } from '@dnd-kit/vue'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'
import { useEventListener } from '@vueuse/core'
import ConnectButton from './ConnectButton.vue'
import Icon from './Icon.vue'
import TodoDetail from './TodoDetail.vue'
import TodoRow from './TodoRow.vue'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import FolioShell from '@/suite/FolioShell.vue'
import type { HeldDeletes } from '@/suite/held'
import { UNDO_FOR } from '@/suite/held'
import type { StoredDetails } from '@/suite/stored'
import type { Finder } from '@/suite/switcher'
import { DO, MOST, addressOf, found, matches, recents } from '@/suite/switcher'
import { lookOf } from '@/tasks/look'
import StatusEditor from '@/tasks/StatusEditor.vue'
import StatusMenu from '@/tasks/StatusMenu.vue'
import type { BoardStatus, Group } from '@/tasks/statuses'
import { GROUPS, patchFor, statusOf, toneOf } from '@/tasks/statuses'
import TasksCalendar from '@/tasks/TasksCalendar.vue'
import type { Writers } from '@/tasks/writers'
import TodoCard from '@/tasks/TodoCard.vue'
import DropColumn from '@/tasks/DropColumn.vue'
import type { Filter, Sort, When } from '@/tasks/arrange'
import { FILTERS, SORTS, WHENS, arrange, buckets, detailFor, dueOn, dueWithin, showing } from '@/tasks/arrange'
import type { Quick } from '@/tasks/quick'
import { quick } from '@/tasks/quick'
import { dueLabel } from '@/dates'
import type { Item, Notebook, Selection } from '@/notebook'
import { HOME, LostAccess, isDone, openCount, shown, title } from '@/notebook'

const props = defineProps<{
  notebook: Notebook
  /** Where a deleted to-do waits while the note offers Undo. */
  held: HeldDeletes
  /** Who added and finished the to-dos. */
  writers: Writers
  personaName: string
  issuer: string
  /** The connection ended: the to-dos stay on screen, dimmed, with a way to connect again. */
  lost: boolean
  busy: boolean
  /** Set right after a switch: the persona Folio Tasks now works in. */
  switchedTo?: string
}>()

const emit = defineEmits<{ lost: [], connect: [], another: [], manage: [], disconnect: [] }>()

const selection = ref<Selection>({ smart: 'all' })
const opened = ref<string>()
const rawData = ref(false)
const showCompleted = ref(false)
/** The lists opened last on this device, for Find. */
const recent = recents('tasks')
/** The name typed in a column of the board. */
const draft = ref('')
/** The line typed at the top of the page: a name, with a day at its end. */
const line = ref('')
/** The person said the day at the end of the line belongs to the name. */
const literal = ref(false)
const lineField = ref<HTMLInputElement>()
const naming = ref(false)
const listName = ref('')
const listField = ref<HTMLInputElement>()
const problem = ref<string>()
/** On a phone one pane shows at a time. Tasks opens on the to-dos, with the lists behind the menu (round v263). */
const pane = ref<'lists' | 'list'>('list')

/** Board, List or Calendar. Kept on this device, like a tab. */
type View = 'board' | 'list' | 'calendar'
const VIEWS: readonly { id: View, name: string }[] = [
  { id: 'board', name: 'Board' },
  { id: 'list', name: 'List' },
  { id: 'calendar', name: 'Calendar' },
]
const VIEW_KEY = 'folio.tasks.view'
const ARRANGE_KEY = 'folio.tasks.arrange'
/** Everything, by the day it is due. */
const PLAIN = { filter: 'all', sort: 'due', when: 'any' } as const
const view = ref<View>(readView())
const kept = readArrange()
const filter = ref<Filter>(kept.filter)
const sort = ref<Sort>(kept.sort)
const when = ref<When>(kept.when)
/** The status a new to-do is being added to on the board. */
const adding = ref<string>()
const editing = ref(false)
const newField = ref<HTMLInputElement[]>()

function readView(): View {
  try {
    const stored = window.localStorage.getItem(VIEW_KEY)
    // This week was a view of its own once. The list groups by day now.
    if (stored === 'week') return 'list'
    return VIEWS.find(each => each.id === stored)?.id ?? 'board'
  }
  catch {
    return 'board'
  }
}

/** The filter and sort kept on this device. Anything unknown falls back to all to-dos, by the day they are due. */
function readArrange(): { filter: Filter, sort: Sort, when: When } {
  try {
    const stored = JSON.parse(window.localStorage.getItem(ARRANGE_KEY) ?? '{}') as { filter?: string, sort?: string, when?: string }
    return {
      filter: FILTERS.find(each => each.id === stored.filter)?.id ?? PLAIN.filter,
      sort: SORTS.find(each => each.id === stored.sort)?.id ?? PLAIN.sort,
      when: WHENS.find(each => each.id === stored.when)?.id ?? PLAIN.when,
    }
  }
  catch {
    return { ...PLAIN }
  }
}

function setArrange(next: { filter?: Filter, sort?: Sort, when?: When }) {
  if (next.filter !== undefined) filter.value = next.filter
  if (next.sort !== undefined) sort.value = next.sort
  if (next.when !== undefined) when.value = next.when
  try {
    window.localStorage.setItem(ARRANGE_KEY, JSON.stringify({ filter: filter.value, sort: sort.value, when: when.value }))
  }
  catch {
    // As with the view: then it lasts this page only.
  }
}

function setView(next: View) {
  view.value = next
  try {
    window.localStorage.setItem(VIEW_KEY, next)
  }
  catch {
    // Private windows may refuse: the view then lasts this page only.
  }
}

async function startNew() {
  pane.value = 'list'
  await nextTick()
  lineField.value?.focus()
}

async function startNewIn(status: BoardStatus) {
  adding.value = status.key
  await nextTick()
  newField.value?.[0]?.focus()
}

let pressing = false
useEventListener(window, 'pointerdown', () => { pressing = true }, { capture: true })
useEventListener(window, ['pointerup', 'pointercancel'], () => { pressing = false }, { capture: true })

/**
 * Closes the empty name field once the person is somewhere else. Enter keeps it open for the next to-do. A press that
 * took the focus ends first: closing moves the cards up, and the click would land on another one.
 */
function leaveNew(event: FocusEvent) {
  const field = event.target
  const key = adding.value
  const close = () => setTimeout(() => {
    if (adding.value === key && draft.value.trim() === '' && document.activeElement !== field) adding.value = undefined
  })
  if (pressing) window.addEventListener('pointerup', close, { once: true })
  else close()
}

/** A card dropped on a column takes that column's status. */
async function drop(event: { canceled: boolean, operation: { source: { id: unknown } | null, target: { id: unknown } | null } }) {
  const { source, target: over } = event.operation
  if (event.canceled || source === null || over === null) return
  const item = props.notebook.state.items.find(each => each.key === source.id)
  const status = statuses.value.find(each => each.key === over.id)
  if (status === undefined) return
  // Put back in the column it shows in, it keeps its status: on the board of all lists a column stands for a whole group.
  if (item === undefined || shownIn(item)?.key === status.key) return
  // In a smart list the column is a group: the to-do takes the first status of that group in its own list.
  const target = listKey.value === undefined
    ? props.notebook.statusesOf(item.container).find(each => each.group === status.group)!
    : status
  await run(() => props.notebook.setStatus(item, target))
}

const listed = computed(() => shown(props.notebook, selection.value))
const items = computed(() => arrange(dueWithin(listed.value, when.value), filter.value, sort.value))
const filterName = computed(() => FILTERS.find(each => each.id === filter.value)!.name)
const sortName = computed(() => SORTS.find(each => each.id === sort.value)!.name)
const whenName = computed(() => WHENS.find(each => each.id === when.value)!.name)
/** Something narrows what shows: a list, a day or a filter. */
const narrowed = computed(() => !same(selection.value, { smart: 'all' }) || when.value !== 'any' || filter.value !== 'all')
function showEverything() {
  setArrange({ filter: 'all', when: 'any' })
  choose({ smart: 'all' })
}
/** What is still to do, by when it is due. */
const groups = computed(() => buckets(items.value))
const said = computed<Quick>(() => literal.value ? { name: line.value.trim() } : quick(line.value))
watch(line, now => {
  if (now.trim() === '') literal.value = false
})
const done = computed(() => items.value.filter(isDone))
const heading = computed(() => title(props.notebook, selection.value))
/** A list has an icon of its own, after its name. */
const icon = computed(() => 'list' in selection.value ? lookOf(heading.value).icon : undefined)
/** Where a to-do is, on a card or a row among the to-dos of other lists. */
function place(item: Item): { icon?: string, name: string } | undefined {
  if (!('smart' in selection.value) || selection.value.smart === 'inbox') return undefined
  const list = props.notebook.state.lists.find(each => each.container === item.container)
  return list === undefined ? undefined : { icon: lookOf(list.title).icon, name: list.title }
}
/**
 * Where the open list is in the persona's storage, for the top bar (round v59, 497:9228): a list is a folder in the
 * To-dos folder, and the Inbox is the to-dos in that folder itself. All to-dos together are no place in storage, so they
 * show their name alone.
 */
const stored = computed<{ trail: string[], details?: StoredDetails }>(() => {
  const selected = selection.value
  if ('smart' in selected && selected.smart !== 'inbox') return { trail: [heading.value] }
  const list = 'list' in selected ? props.notebook.state.lists.find(each => each.container === selected.list) : undefined
  const count = listed.value.length
  return {
    trail: [HOME, heading.value],
    details: {
      rows: [
        ['Title', heading.value],
        ['Kind', list === undefined ? 'To-dos in no list' : 'List, a folder of to-dos'],
        ['Folder', `${props.personaName} / ${HOME}`],
        ['To-dos', String(count)],
      ],
      ...(list?.address === undefined ? {} : { address: list.address }),
    },
  }
})
/** The list that is open, or undefined for the Inbox and the smart lists, which show the four default statuses. */
const shareButton = useTemplateRef<{ openSheet: () => void }>('shareButton')
const listKey = computed(() => 'list' in selection.value ? selection.value.list : undefined)
/**
 * The open list as a thing to share: its stored address. A list made on this device keeps the key it was made with, so
 * the address comes from the list, as for the address in the details; a list not stored yet cannot be shared.
 */
const shareable = computed(() => {
  const key = listKey.value
  if (key === undefined) return undefined
  const list = props.notebook.state.lists.find(each => each.container === key)
  const address = list?.address ?? (key.startsWith('http') ? key : undefined)
  return address === undefined ? undefined : { collection: address }
})
const statuses = computed(() => props.notebook.statusesOf(listKey.value))
const editable = computed(() => props.notebook.canEditStatuses(listKey.value))
/** Why the Statuses button does nothing, when it does nothing. */
const statusesNote = computed(() => {
  if (listKey.value === undefined) return 'Open a list to change its statuses'
  if (props.notebook.state.statusesState === 'loading') return 'Reading the statuses…'
  if (props.notebook.state.statusesState === 'ready' && !editable.value) return 'You can change the statuses once the list is saved'
  return undefined
})
/** The columns of the board (v55, 469:8917): one per status, group by group. */
const columns = computed(() => statuses.value.map(status => ({
  status,
  tone: toneOf(status.color),
  items: items.value.filter(item => shownIn(item)?.key === status.key),
})))
const shell = ref<InstanceType<typeof FolioShell>>()
/** The band above the columns: each group spans its statuses. */
const bands = computed(() => GROUPS.map(group => ({ ...group, columns: columns.value.filter(column => column.status.group === group.id) })))
/** A group is named only where it says more than its columns do: once a group has more than one status. */
const bandsNamed = computed(() => bands.value.some(band => band.columns.length > 1))

/** The column a card shows in. In a smart list a to-do's own list decides its status, and the column is its group. */
function shownIn(item: Item): BoardStatus | undefined {
  if (listKey.value !== undefined) return statusOf(item.entity.data, statuses.value)
  const own = statusOf(item.entity.data, props.notebook.statusesOf(item.container))
  return statuses.value.find(each => each.group === own?.group)
}

/** The status a row says beside its name: what is under way or waits, and a status of the list's own. */
function standing(item: Item): BoardStatus | undefined {
  const own = props.notebook.statusesOf(item.container)
  const status = statusOf(item.entity.data, own)
  if (status === undefined || isDone(item)) return undefined
  return status.group === 'PotentialActionStatus' && status.key === own.find(each => each.group === status.group)?.key ? undefined : status
}

function countIn(status: BoardStatus): number {
  return listKey.value === undefined ? 0 : props.notebook.inStatus(listKey.value, status).length
}

async function changeStatus(change: (list: string) => unknown) {
  const list = listKey.value
  if (list === undefined) return
  await run(() => change(list))
}

const statusActions = {
  rename: (status: BoardStatus, name: string) => changeStatus(list => props.notebook.updateStatus(list, status, { name })),
  color: (status: BoardStatus, color: string) => changeStatus(list => props.notebook.updateStatus(list, status, { color })),
  group: (status: BoardStatus, group: Group) => changeStatus(list => props.notebook.regroupStatus(list, status, group)),
  move: (status: BoardStatus, by: -1 | 1) => changeStatus(list => props.notebook.moveStatus(list, status, by)),
  place: (status: BoardStatus, index: number) => changeStatus(list => props.notebook.placeStatus(list, status, index)),
  remove: (status: BoardStatus) => changeStatus(list => props.notebook.removeStatus(list, status)),
  add: (group: Group, name: string) => changeStatus(list => props.notebook.addStatus(list, group, name)),
}
const summary = computed(() => {
  if (same(selection.value, { smart: 'all' })) return 'The same to-dos as on your pages and in Recall.'
  if (!loaded.value) return ''
  const left = listed.value.filter(item => !isDone(item)).length
  const finished = listed.value.length - left
  return `${left === 0 ? 'Nothing' : left} to do${finished === 0 ? '' : `, ${finished} done`}`
})
/** What an empty board or list says: why nothing shows here, and what to do about it. */
const nothing = computed<{ title: string, text?: string }>(() => {
  if (listed.value.length > 0 && items.value.length === 0) {
    if (filter.value !== 'all') return { title: 'Nothing matches this filter', text: 'Show everything to see the rest.' }
    return when.value === 'late'
      ? { title: 'Nothing due today', text: 'A to-do you add here is due today.' }
      : { title: 'Nothing due this week', text: 'To-dos due in the next seven days show here.' }
  }
  if (done.value.length > 0) return { title: 'Nothing left to do' }
  return { title: 'No to-dos yet', text: 'Add one here, or ask your assistant to.' }
})
const openItem = computed(() => props.notebook.state.items.find(item => item.key === opened.value))
const loaded = computed(() => props.notebook.state.loaded)
/** The to-dos whose card or row is on screen. The calendar names nobody. */
const named = computed(() => {
  if (!loaded.value || props.lost || view.value === 'calendar') return []
  return view.value === 'list' && !showCompleted.value ? items.value.filter(item => !isDone(item)) : items.value
})
watch(named, now => props.writers.want(now), { immediate: true })
/** Placeholder widths for the rows and lists of the first open: title and second line. */
const PLACEHOLDER_ROWS: [number, number][] = [[180, 70], [240, 110], [130, 0], [200, 60], [160, 90], [220, 0]]
const PLACEHOLDER_LISTS = [150, 110, 130]
/** The list the open to-do is in, or undefined when it is in the Inbox. */
const openListKey = computed(() => {
  const container = openItem.value?.container
  return props.notebook.state.lists.some(list => list.container === container) ? container : undefined
})
const openList = computed(() => listTitle(openListKey.value))
/** The statuses of the open to-do's own list, and the one it shows in: a smart list shows groups, the panel the status. */
const openStatuses = computed(() => props.notebook.statusesOf(openListKey.value))
const openStatus = computed(() => openItem.value === undefined ? undefined : statusOf(openItem.value.entity.data, openStatuses.value))

function listTitle(container: string | undefined): string {
  return props.notebook.state.lists.find(list => list.container === container)?.title ?? 'Inbox'
}

/** The last move, with Undo, for a few seconds. */
const moved = ref<{ key: string, name: string, to: string, from: string | undefined }>()
let movedTimer: ReturnType<typeof setTimeout> | undefined
onBeforeUnmount(() => clearTimeout(movedTimer))

async function move(item: Item, container: string | undefined) {
  const from = openListKey.value
  await run(() => {
    const next = props.notebook.move(item, container)
    if (opened.value === item.key) opened.value = next.key
    clearTimeout(movedTimer)
    endDelete()
    moved.value = { key: next.key, name: next.entity.data.name, to: listTitle(container), from }
    movedTimer = setTimeout(() => { moved.value = undefined }, 6000)
  })
}

async function moveToNewList(item: Item, name: string) {
  await run(() => move(item, props.notebook.addList(name).container))
}

async function undoMove() {
  const last = moved.value
  clearTimeout(movedTimer)
  moved.value = undefined
  const item = last === undefined ? undefined : props.notebook.state.items.find(each => each.key === last.key)
  if (item === undefined) return
  await run(() => {
    const back = props.notebook.move(item, last!.from)
    if (opened.value === item.key) opened.value = back.key
  })
}
/**
 * Another part links a list as `#<list address, encoded>` (Folio Docs' Tasks property), and Find links a to-do the same
 * way. Once it is known, the list opens, or the to-do in its list; an address that is neither is ignored. What was made
 * on this device keeps the key it was made with, also in the copy kept on the device, so the link is matched against its
 * stored address as well as its key.
 */
const linked = (() => {
  try {
    return window.location.hash.length > 1 ? decodeURIComponent(window.location.hash.slice(1)) : undefined
  }
  catch {
    return undefined
  }
})()
/** The to-do that the address of the tab named. */
let linkedTodo: string | undefined
if (linked !== undefined) {
  let followed = false
  const stop = watch(() => [props.notebook.state.lists, props.notebook.state.items, props.notebook.state.loaded] as const, ([lists, items, loaded]) => {
    if (followed) return
    const list = lists.find(each => each.container === linked || each.address === linked)
    const item = items.find(each => (each.key === linked || each.entity.resource === linked) && each.entity.data.stepOf === undefined)
    // The list of the to-do can still be on its way.
    if (list === undefined && (item === undefined || (item.container !== undefined && listOf(item) === undefined && !loaded))) return
    followed = true
    if (list !== undefined) choose({ list: list.container })
    else openInList(item!)
    linkedTodo = opened.value
  }, { immediate: true })
  onBeforeUnmount(() => stop())
}
/** "Now working in …" stays a few seconds after a switch. */
const note = ref(props.switchedTo)
let noteTimer: ReturnType<typeof setTimeout> | undefined
// The note's editor is a chunk of its own. It is fetched once the board is idle, so the service worker has kept it
// before the first to-do is opened without a network.
onMounted(() => {
  const idle = window.requestIdleCallback ?? ((run: () => void) => setTimeout(run, 2000))
  idle(() => void import('./NoteEditor.vue').catch(() => undefined))
})

onMounted(() => {
  if (note.value !== undefined) noteTimer = setTimeout(() => { note.value = undefined }, 4000)
})
onBeforeUnmount(() => clearTimeout(noteTimer))

function same(left: Selection, right: Selection): boolean {
  return JSON.stringify(left) === JSON.stringify(right)
}

function choose(next: Selection) {
  selection.value = next
  recent.touch('list' in next ? `list-${next.list}` : `list-${next.smart}`)
  opened.value = undefined
  showCompleted.value = false
  pane.value = 'list'
}

const page = ref<HTMLElement>()
/** Where the open to-do was pressed. It stays when the to-do moves to another column or list, and so does its card. */
const anchor = ref<DOMRect>()

async function show(item: Item) {
  problem.value = undefined
  opened.value = item.key
  props.notebook.seen(item)
  pane.value = 'list'
  await nextTick()
  anchor.value = page.value?.querySelector('.current')?.getBoundingClientRect()
}

/** The list a to-do is in; undefined for the Inbox. */
function listOf(item: Item) {
  return props.notebook.state.lists.find(list => list.container === item.container)
}

/** Opens a to-do where it is: in its list or in the Inbox. */
function openInList(item: Item) {
  const list = listOf(item)
  choose(list === undefined ? { smart: 'inbox' } : { list: list.container })
  void show(item)
}

/** Closes the card and gives the focus back to the to-do, also when it stands in another column by now. */
async function close() {
  const item = page.value?.querySelector<HTMLElement>('.current')
  opened.value = undefined
  anchor.value = undefined
  await nextTick()
  ;(item?.querySelector<HTMLElement>('.card-title, .row-main') ?? item)?.focus({ preventScroll: true })
}

/**
 * The address of the tab names the open list, so a reload shows it again. A link to a to-do stays only while that to-do
 * is open: after that a reload would put its card back over what the person went on to.
 */
const address = computed(() => props.notebook.state.lists.find(list => list.container === listKey.value)?.address)
watch([address, selection, opened], () => {
  if (opened.value !== undefined && opened.value === linkedTodo) return
  linkedTodo = undefined
  window.history.replaceState(null, '', address.value === undefined ? `${window.location.pathname}${window.location.search}` : addressOf(address.value))
})

/** Runs a write. A lost connection is passed up; anything else is said in a line and nothing more. */
async function run(action: () => unknown) {
  problem.value = undefined
  try {
    await action()
  }
  catch (error) {
    if (error instanceof LostAccess) {
      emit('lost')
      return
    }
    problem.value = `That change wasn’t saved: ${error instanceof Error ? error.message : String(error)}`
  }
}

/** Adds a to-do to the open list, in a status of the board when it is typed in a column. */
async function add(name: string, detail: { due?: string } = {}, status?: BoardStatus) {
  if (name === '') return
  const placed = status === undefined ? {} : withoutEmpty(patchFor(status, { actionStatus: 'PotentialActionStatus' }))
  // A filter that would hide what is added opens: otherwise the to-do would be nowhere to be seen.
  const open = showing(filter.value, when.value, { due: detail.due, done: status?.group === 'CompletedActionStatus' })
  if (open.filter !== filter.value || open.when !== when.value) setArrange(open)
  await run(() => props.notebook.add(name, listKey.value, { ...detailFor(filter.value, when.value), ...detail, ...placed }))
}

async function addLine() {
  const { name, due } = said.value
  line.value = ''
  await add(name, due === undefined ? {} : { due })
}

async function addIn(status: BoardStatus) {
  const name = draft.value.trim()
  draft.value = ''
  await add(name, {}, status)
}

/** N starts a new to-do, as the switcher's row says, unless the person is typing or a dialog is open. */
useEventListener(window, 'keydown', (event: KeyboardEvent) => {
  if (event.key.toLowerCase() !== 'n' || event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) return
  const target = event.target as HTMLElement | null
  if (target?.closest?.('input, textarea, select, [contenteditable=""], [contenteditable="true"], [role="dialog"], [role="menu"]')) return
  if (props.lost || document.querySelector('[role="dialog"]') !== null) return
  event.preventDefault()
  void startNew()
})

/**
 * What Find has in To-dos: to-dos by name and by note once something is typed, the lists, and what can be made. A to-do
 * opens in its own list, so the board behind it is the one it is on.
 */
const finder: Finder = (query) => {
  const lists = props.notebook.state.lists
  const todos = query === ''
    ? []
    : matches(props.notebook.state.items.filter(item => item.entity.data.stepOf === undefined).sort((a, b) => Number(isDone(a)) - Number(isDone(b))), query, item => item.entity.data.name, item => item.entity.data.description ?? '')
        .slice(0, MOST)
        .map(({ thing: item, inside }) => {
          const list = listOf(item)
          return {
            id: `todo-${item.key}`,
            title: item.entity.data.name,
            // Found by its name: where it is and where it stands. Found by its note: the words around what was typed.
            hint: inside ?? [list?.title ?? 'Inbox', statusOf(item.entity.data, props.notebook.statusesOf(list?.container))?.name].filter(Boolean).join(' · '),
            icon: 'todos' as const,
            address: item.entity.resource === undefined ? undefined : addressOf(item.entity.resource),
            run: () => openInList(item),
          }
        })
  // A list says how many to-dos are still open in it, as its row in the sidebar does.
  const listHint = (selection: Selection) => ['List', openCount(props.notebook, selection) || undefined].filter(Boolean).join(' · ')
  const every = [
    { id: 'list-all', title: 'All to-dos', hint: listHint({ smart: 'all' }), run: () => choose({ smart: 'all' }) },
    { id: 'list-inbox', title: 'Inbox', hint: listHint({ smart: 'inbox' }), run: () => choose({ smart: 'inbox' }) },
    ...lists.map(list => ({ id: `list-${list.container}`, title: list.title, hint: listHint({ list: list.container }), address: list.address === undefined ? undefined : addressOf(list.address), run: () => choose({ list: list.container }) })),
  ].filter(place => found(place.title, query)).map(place => ({ ...place, icon: 'list' as const }))
  // Nothing typed: the lists opened last on this device come first, as Recent.
  const places = query === '' ? recent.sort(every, place => place.id).slice(0, 6) : every
  const actions = props.lost
    ? []
    : query === ''
      ? [
          { id: 'new-todo', title: 'New to-do', icon: 'plus' as const, keys: 'N', run: () => void startNew() },
          { id: 'new-list', title: 'New list', icon: 'plus' as const, run: () => void startList() },
        ]
      : [{
          id: 'new-todo-named',
          title: `New to-do “${query}” in ${heading.value}`,
          icon: 'plus' as const,
          run: () => void add(query),
        }]
  return [{ label: 'To-dos', items: todos }, { label: query === '' ? 'Recent' : 'Lists', items: places }, { label: DO, items: actions }]
}

/** A new to-do has no properties to take out: only the values that are there go into it. */
function withoutEmpty(patch: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(patch).filter(([, value]) => value !== undefined))
}

function showListName() {
  // The field for the name is among the lists, which a phone hides behind the to-dos.
  pane.value = 'lists'
  naming.value = true
}

async function startList() {
  showListName()
  await nextTick()
  listField.value?.focus()
}

/** An open menu keeps the focus, and gives it back to its button when it closes. After New list it goes to the name then, which also scrolls there. */
function toListName(event: Event) {
  if (!naming.value) return
  event.preventDefault()
  listField.value?.focus()
}

async function addList() {
  const name = listName.value.trim()
  naming.value = false
  listName.value = ''
  if (name === '') return
  await run(async () => choose({ list: props.notebook.addList(name).container }))
}

/** What the last delete is called, while its note offers Undo. The delete itself waits as long (THU-1436). */
const deleted = ref<string>()
let deletedTimer: ReturnType<typeof setTimeout> | undefined
/** Ends the time for Undo: what was deleted goes for good. */
function endDelete() {
  clearTimeout(deletedTimer)
  deleted.value = undefined
  props.held.commit()
}
useEventListener(window, 'pagehide', endDelete)
onBeforeUnmount(() => clearTimeout(deletedTimer))

async function remove(item: Item, shut = true) {
  // One note at a time: the delete takes the place of a move, which cannot be undone once the to-do is gone.
  clearTimeout(movedTimer)
  moved.value = undefined
  if (shut) void close()
  await run(() => {
    endDelete()
    props.held.hold(item.entity.resource ?? item.key)
    deleted.value = item.entity.data.name
    deletedTimer = setTimeout(() => { deleted.value = undefined }, UNDO_FOR)
  })
}

function undoDelete() {
  clearTimeout(deletedTimer)
  deleted.value = undefined
  props.held.undo()
}

function steps(item: Item): string | undefined {
  const all = props.notebook.steps(item)
  return all.length === 0 ? undefined : `${all.filter(isDone).length} of ${all.length} steps`
}
</script>

<template>
  <FolioShell
    ref="shell"
    :trail="stored.trail"
    :details="stored.details"
    :finder="finder"
    raw-switch
    :raw-data="rawData"
    :offline="notebook.state.offline"
    :due="loaded ? openCount(notebook, { smart: 'today' }) : undefined"
    :phone-pane="pane === 'lists' ? 'side' : 'main'"
    startable
    @start="choose({ smart: 'all' })"
    @update:phone-pane="pane = $event === 'side' ? 'lists' : 'list'"
    @raw-data="rawData = $event"
  >
    <template #top>
      <ShareButton v-if="shareable" ref="shareButton" :title="heading" what="the list" :thing="shareable" />
      <DropdownMenu>
        <DropdownMenuTrigger as-child>
          <Button variant="ghost" size="icon-sm" class="more-button" aria-label="More">
            <Icon name="more" :size="18" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent @close-auto-focus="toListName">
          <DropdownMenuItem :disabled="lost" @select="showListName">
            New list
          </DropdownMenuItem>
          <DropdownMenuItem @select="setArrange(PLAIN)">
            Clear filter and sort
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem @select="$emit('manage')">
            Manage access in Hypersona
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </template>
    <template #own>
      <ul class="lists folio-pages">
        <li>
          <button type="button" class="list-item folio-nav" :class="{ current: same(selection, { smart: 'inbox' }) }" @click="choose({ smart: 'inbox' })">
            <Icon name="inbox" :size="16" />
            <span class="list-name folio-nav-name">Inbox</span>
            <span class="list-count folio-nav-count">{{ loaded ? openCount(notebook, { smart: 'inbox' }) || '' : '' }}</span>
          </button>
        </li>
      </ul>
      <ul v-if="!loaded" class="lists folio-pages" aria-hidden="true">
        <li v-for="width in PLACEHOLDER_LISTS" :key="width" class="list-placeholder folio-nav">
          <span class="bar" style="width: 18px" />
          <span class="bar" :style="{ width: `${width}px` }" />
        </li>
      </ul>
      <ul v-else class="lists folio-pages">
        <li v-for="list in notebook.state.lists" :key="list.container">
          <button type="button" class="list-item folio-nav" :class="{ current: same(selection, { list: list.container }) }" @click="choose({ list: list.container })">
            <span class="list-nav-icon" aria-hidden="true">{{ lookOf(list.title).icon }}</span>
            <span class="list-name folio-nav-name">{{ list.title }}</span>
            <span class="list-count folio-nav-count">{{ openCount(notebook, { list: list.container }) || '' }}</span>
          </button>
        </li>
      </ul>
      <form v-if="naming" class="list-item folio-nav new-list-form" @submit.prevent="addList">
        <Icon name="plus" :size="16" />
        <input ref="listField" v-model="listName" aria-label="Name of the new list" placeholder="Name of the list" maxlength="80" @blur="addList" @keydown.esc="naming = false; listName = ''">
      </form>
      <button v-else type="button" class="list-item folio-nav folio-new new-list" :disabled="lost" @click="startList">
        <Icon name="plus" :size="16" />
        <span class="list-name folio-nav-name">New list</span>
      </button>
    </template>

  <div class="board" :class="[`pane-${pane}`, `view-${view}`, { lost }]">
    <main ref="page" class="todos">
      <!-- The phone header (round v59, 496:9228): the lists, the name of this one, search and the page's menu. -->
      <header class="phone-bar">
        <button type="button" class="back" aria-label="Lists" @click="pane = 'lists'">
          <Icon name="menu" :size="22" />
        </button>
        <span class="phone-title">{{ heading }}</span>
        <span class="phone-space" />
        <button type="button" class="phone-tool" aria-label="Search" :disabled="lost" @click="shell?.search()">
          <Icon name="search" :size="22" />
        </button>
        <DropdownMenu>
          <DropdownMenuTrigger as-child>
            <button type="button" class="phone-tool" aria-label="More">
              <Icon name="more" :size="22" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" @close-auto-focus="toListName">
            <DropdownMenuItem :disabled="lost" @select="showListName">
              New list
            </DropdownMenuItem>
            <DropdownMenuItem @select="setArrange(PLAIN)">
              Clear filter and sort
            </DropdownMenuItem>
            <DropdownMenuItem v-if="shareable" @select="shareButton?.openSheet()">
              Share
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem @select="$emit('manage')">
              Manage access in Hypersona
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </header>
      <div class="page">
        <h1><span v-if="icon" class="page-icon" aria-hidden="true">{{ icon }}</span>{{ heading }}</h1>
        <p class="page-summary">
          {{ summary }}
        </p>
        <form class="add-bar" @submit.prevent="addLine">
          <Icon name="plus" />
          <input ref="lineField" v-model="line" aria-label="Add a to-do" placeholder="Add one, such as “Call the printer tomorrow”" maxlength="500" autocomplete="off" :disabled="lost">
          <button v-if="said.due" type="button" class="due-chip add-day" :aria-label="`Due ${dueLabel(said.due)}. Keep the day in the name instead`" @click="literal = true; lineField?.focus()">
            <Icon name="calendar" :size="13" />{{ dueLabel(said.due) }}<Icon name="close" :size="12" />
          </button>
          <button v-if="said.name" type="submit" class="add-button">
            Add
          </button>
        </form>
        <div class="looks">
          <div class="views" role="group" aria-label="View">
            <button v-for="each in VIEWS" :key="each.id" type="button" class="view" :aria-pressed="view === each.id" @click="setView(each.id)">
              <Icon :name="each.id" :size="16" />{{ each.name }}
            </button>
          </div>
          <span class="views-space" />
          <div class="filters">
            <button v-if="view === 'board' && listKey !== undefined" type="button" class="view-tool statuses-button" :disabled="statusesNote !== undefined" :title="statusesNote" @click="editing = true">
              Statuses
            </button>
            <DropdownMenu>
              <DropdownMenuTrigger as-child>
                <button type="button" class="view-tool list-pick" :class="{ active: !same(selection, { smart: 'all' }) }" :aria-label="`List: ${same(selection, { smart: 'all' }) ? 'All lists' : heading}`">
                  <span class="view-tool-name">{{ same(selection, { smart: 'all' }) ? 'List' : heading }}</span><Icon name="chevron-down" :size="14" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" class="max-h-80" @close-auto-focus="toListName">
                <DropdownMenuItem @select="choose({ smart: 'all' })">
                  All lists
                </DropdownMenuItem>
                <DropdownMenuItem @select="choose({ smart: 'inbox' })">
                  Inbox
                </DropdownMenuItem>
                <DropdownMenuItem v-for="list in notebook.state.lists" :key="list.container" @select="choose({ list: list.container })">
                  <span aria-hidden="true">{{ lookOf(list.title).icon }}</span> {{ list.title }}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem class="new-list-item" :disabled="lost" @select="showListName">
                  <Icon name="plus" :size="15" /> New list
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <DropdownMenu>
              <DropdownMenuTrigger as-child>
                <button type="button" class="view-tool when-pick" :class="{ active: when !== 'any' }" :aria-label="`When: ${whenName}`">
                  {{ when === 'any' ? 'When' : whenName }}<Icon name="chevron-down" :size="14" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuRadioGroup :model-value="when" @update:model-value="setArrange({ when: $event as When })">
                  <DropdownMenuRadioItem v-for="each in WHENS" :key="each.id" :value="each.id">
                    {{ each.name }}
                  </DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
            <DropdownMenu>
              <DropdownMenuTrigger as-child>
                <button type="button" class="view-tool show-pick" :class="{ active: filter !== 'all' }" :aria-label="`Show: ${filterName}, by ${sortName.toLowerCase()}`">
                  {{ filter === 'all' ? 'Show' : filterName }}<Icon name="chevron-down" :size="14" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuLabel>Show</DropdownMenuLabel>
                <DropdownMenuRadioGroup :model-value="filter" @update:model-value="setArrange({ filter: $event as Filter })">
                  <DropdownMenuRadioItem v-for="each in FILTERS" :key="each.id" :value="each.id">
                    {{ each.name }}
                  </DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
                <DropdownMenuSeparator />
                <DropdownMenuLabel>Order</DropdownMenuLabel>
                <DropdownMenuRadioGroup :model-value="sort" @update:model-value="setArrange({ sort: $event as Sort })">
                  <DropdownMenuRadioItem v-for="each in SORTS" :key="each.id" :value="each.id">
                    {{ each.name }}
                  </DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
            <button v-if="narrowed" type="button" class="view-tool view-clear" aria-label="Show everything" title="Show everything" @click="showEverything">
              <Icon name="close" :size="15" />
            </button>
          </div>
        </div>
      </div>

      <p v-if="notebook.state.offline" class="offline-line" role="status">
        <span class="dot" />
        You’re offline. Changes stay on this device and save when you’re back.
      </p>

      <p v-if="problem && !openItem" class="problem" role="alert">
        {{ problem }}
      </p>

      <TasksCalendar
        v-if="view === 'calendar' && loaded"
        :items="items"
        :current="opened"
        :disabled="lost"
        @open="show"
        @due="(item, day) => run(() => notebook.change(item, { due: dueOn(day) }))"
      />

      <div v-else-if="view === 'board'" class="columns" :aria-busy="!loaded">
        <DragDropProvider @drag-end="drop">
        <div v-for="band in bands" :key="band.id" class="band" :style="{ flexGrow: band.columns.length }">
          <h2 v-if="bandsNamed" class="band-name">
            {{ band.name }}
          </h2>
          <div class="band-columns">
            <DropColumn
              v-for="column in band.columns"
              :id="column.status.key"
              :key="column.status.key"
              :disabled="lost"
              :aria-label="column.status.name"
            >
              <header class="column-head">
                <h3 class="column-name">
                  <span class="column-dot" :class="column.tone" />{{ column.status.name }}
                </h3>
                <span class="column-count">{{ loaded ? column.items.length : '' }}</span>
                <span class="column-space" />
                <DropdownMenu v-if="editable">
                  <DropdownMenuTrigger as-child>
                    <Button variant="ghost" size="icon-xs" class="column-more" :aria-label="`More for ${column.status.name}`" :disabled="lost">
                      <Icon name="more" :size="16" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start">
                    <StatusMenu
                      :status="column.status"
                      :statuses="statuses"
                      :count="countIn(column.status)"
                      place="column"
                      @rename="statusActions.rename(column.status, $event)"
                      @color="statusActions.color(column.status, $event)"
                      @group="statusActions.group(column.status, $event)"
                      @move="statusActions.move(column.status, $event)"
                      @edit-all="editing = true"
                      @remove="statusActions.remove(column.status)"
                    />
                  </DropdownMenuContent>
                </DropdownMenu>
                <Button variant="ghost" size="icon-xs" class="column-add" :aria-label="`New to-do in ${column.status.name}`" :disabled="lost" @click="startNewIn(column.status)">
                  <Icon name="plus" :size="15" />
                </Button>
              </header>
              <form v-if="adding === column.status.key" class="card-new" @submit.prevent="addIn(column.status)">
                <input ref="newField" v-model="draft" aria-label="Name of the new to-do" placeholder="Name of the to-do" maxlength="500" @keydown.esc="adding = undefined; draft = ''" @blur="leaveNew">
              </form>
              <template v-if="!loaded">
                <div v-for="[title] in PLACEHOLDER_ROWS.slice(0, column.status.group === 'PotentialActionStatus' ? 3 : 1)" :key="title" class="todo-card placeholder" aria-hidden="true">
                  <span class="bar" :style="{ width: `${title}px` }" />
                  <span class="bar thin" style="width: 70px" />
                </div>
              </template>
              <template v-else>
                <TodoCard
                  v-for="item in column.items"
                  :key="item.key"
                  :item="item"
                  :steps="steps(item)"
                  :by="writers.words(item)"
                  :place="place(item)"
                  :current="item.key === opened"
                  :disabled="lost"
                  :movable="!lost"
                  @open="show(item)"
                  @done="run(() => notebook.setDone(item, $event))"
                />
              </template>
              <p v-if="loaded && column.status.key === statuses[0]?.key && items.length === 0 && adding === undefined" class="column-empty">
                {{ nothing.title }}. {{ nothing.text }}
              </p>
            </DropColumn>
          </div>
        </div>
        </DragDropProvider>
      </div>

      <template v-else>
      <ul v-if="!loaded" class="rows" aria-busy="true" aria-label="Loading your to-dos">
        <li v-for="[title, second] in PLACEHOLDER_ROWS" :key="title" class="placeholder-row">
          <span class="box" />
          <span class="placeholder-lines">
            <span class="bar" :style="{ width: `${title}px` }" />
            <span v-if="second" class="bar thin" :style="{ width: `${second}px` }" />
          </span>
        </li>
      </ul>
      <template v-else-if="groups.length > 0">
        <section v-for="group in groups" :key="group.key" class="bucket" :class="group.key" :aria-label="group.name">
          <h2 class="bucket-name">
            {{ group.name }} <span class="bucket-count">{{ group.items.length }}</span>
          </h2>
          <ul class="rows">
            <li v-for="item in group.items" :key="item.key">
              <TodoRow
                :item="item"
                :steps="steps(item)"
                :by="writers.words(item)"
                :place="place(item)"
                :status="standing(item)"
                :current="item.key === opened"
                :disabled="lost"
                @open="show(item)"
                @done="run(() => notebook.setDone(item, $event))"
                @star="run(() => notebook.change(item, { starred: $event }))"
                @retry="notebook.retry(item)"
                @undo="notebook.undo(item)"
              />
            </li>
          </ul>
        </section>
      </template>
      <div v-else-if="done.length === 0 || !showCompleted" class="empty">
        <h2>{{ nothing.title }}</h2>
        <p v-if="nothing.text">
          {{ nothing.text }}
        </p>
      </div>

      <template v-if="loaded && done.length > 0">
        <button type="button" class="completed" :aria-expanded="showCompleted" @click="showCompleted = !showCompleted">
          <Icon name="chevron-right" :class="{ turned: showCompleted }" />
          <span>Done</span>
          <span class="completed-count">{{ done.length }}</span>
        </button>
        <ul v-if="showCompleted" class="rows">
          <li v-for="item in done" :key="item.key">
            <TodoRow
              :item="item"
              :steps="steps(item)"
              :by="writers.words(item)"
              :place="place(item)"
              :status="standing(item)"
              :current="item.key === opened"
              :disabled="lost"
              @open="show(item)"
              @done="run(() => notebook.setDone(item, $event))"
              @star="run(() => notebook.change(item, { starred: $event }))"
              @retry="notebook.retry(item)"
              @undo="notebook.undo(item)"
            />
          </li>
        </ul>
      </template>
      </template>
    </main>

    <TodoDetail
      v-if="openItem"
      :key="openItem.key"
      :item="openItem"
      :steps="notebook.steps(openItem)"
      :list-name="openList"
      :status="openStatus"
      :statuses="openStatuses"
      :anchor="anchor"
      :problem="problem"
      :lists="notebook.state.lists"
      :list-key="openListKey"
      :persona-name="personaName"
      :issuer="issuer"
      :raw-data="rawData"
      :disabled="lost"
      :stored="() => notebook.stored(openItem!)"
      @close="close"
      @change="run(() => notebook.change(openItem!, $event))"
      @done="run(() => notebook.setDone(openItem!, $event))"
      @status="run(() => notebook.setStatus(openItem!, $event))"
      @step="run(() => notebook.addStep(openItem!, $event))"
      @step-done="(step, value) => run(() => notebook.setDone(step, value))"
      @step-remove="remove($event, false)"
      @step-rename="(step, name) => run(() => notebook.change(step, { name }))"
      @remove="remove(openItem!)"
      @move="move(openItem!, $event)"
      @move-new="moveToNewList(openItem!, $event)"
      @use-mine="notebook.useMine(openItem!)"
      @keep-theirs="notebook.undo(openItem!)"
    />

    <StatusEditor
      :open="editing"
      :list-title="heading"
      :statuses="statuses"
      :count="countIn"
      :state="notebook.state.statusesState"
      :disabled="lost"
      @close="editing = false"
      @add="statusActions.add"
      @rename="statusActions.rename"
      @color="statusActions.color"
      @group="statusActions.group"
      @move="statusActions.move"
      @place="statusActions.place"
      @remove="statusActions.remove"
      @connect="editing = false; $emit('connect')"
    />

    <div v-if="notebook.state.checking" class="refresh-line" role="progressbar" aria-label="Checking for changes" />

    <section v-if="lost" class="lost-card" role="alertdialog" aria-labelledby="lost-title">
      <h2 id="lost-title">
        Folio Tasks lost access to your to-dos.
      </h2>
      <p>Your to-dos are safe in Hypersona. Connect again to carry on here.</p>
      <ConnectButton label="Connect again" :busy="busy" @connect="$emit('connect')" />
    </section>
  </div>

    <template #note>
      <p v-if="note" class="switch-note" role="status">
        Now working in {{ note }}
      </p>

      <p v-else-if="moved" class="switch-note move-note" role="status">
        <span>Moved “{{ moved.name }}” to {{ moved.to }}</span>
        <button type="button" @click="undoMove">
          Undo
        </button>
      </p>

      <p v-else-if="deleted" class="switch-note move-note" role="status">
        <span>Deleted “{{ deleted }}”</span>
        <button type="button" @click="undoDelete">
          Undo
        </button>
      </p>
    </template>
  </FolioShell>
</template>
