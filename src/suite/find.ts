import type { LinkedDeck, LinkedTodo, TaskList } from '@/docs/links'
import { INBOX } from '@/docs/links'
import { HOME_KEY } from '@/docs/pages'
import type { Folder, Page } from '@/docs/pages'
import { treeOf } from '@/docs/tree'
import { dueLabel } from '@/dates'
import type { FolioPartId } from './parts'
import type { SwitcherGroup, SwitcherItem } from './switcher'
import { MOST, matches, recents } from './switcher'

/**
 * One Find (round v326): in every part it finds the pages, to-dos, lists and decks of the whole of Folio. A part finds
 * its own things itself and opens them in place; what lives in another part comes from here, as a link.
 */
export interface Things {
  folders?: readonly Folder[]
  pages?: readonly Page[]
  todos?: readonly LinkedTodo[]
  lists?: readonly TaskList[]
  decks?: readonly LinkedDeck[]
  /** The words of a page or a deck, by its key or address: Find looks in them too. */
  text: (id: string) => string
}

/** The address of a thing in the part it lives in; undefined where this copy of Folio does not run that part. */
export type Place = (part: FolioPartId, id: string) => string | undefined

/** A thing as Find shows it, with the words that are looked through when its name does not say it. */
interface Findable { item: SwitcherItem, text?: () => string }

/** A thing where this copy of Folio runs the part it lives in. */
const findable = (item: SwitcherItem, text?: () => string): Findable[] => item.href === undefined ? [] : [{ item, ...(text === undefined ? {} : { text }) }]

/** A thing found by its words says them in place of where it is. */
const best = (things: Findable[], query: string) => matches(things, query, each => each.item.title, each => each.text?.() ?? '')
  .slice(0, MOST)
  .map(({ thing, inside }) => inside === undefined ? thing.item : { ...thing.item, hint: inside })

function pagesOf(things: Things, place: Place): Findable[] {
  const folders = new Map(things.folders?.map(folder => [folder.container, folder.title]))
  const tree = treeOf(things.pages ?? [])
  return (things.pages ?? []).flatMap((page) => {
    const id = page.resource ?? page.key
    const folder = page.folder === undefined || page.folder === HOME_KEY ? undefined : folders.get(page.folder)
    return findable({ id: `page-${id}`, title: page.title, hint: tree.above(page)?.title ?? folder ?? 'Page', icon: 'page', href: place('docs', id), ...(page.details.icon === undefined ? {} : { face: page.details.icon }) }, () => things.text(page.key))
  })
}

const decksOf = (things: Things, place: Place) => (things.decks ?? [])
  .flatMap(deck => findable({ id: `deck-${deck.id}`, title: deck.title, hint: 'Slides', icon: 'deck', href: place('slides', deck.id) }, () => things.text(deck.id)))

/** The lists, then the to-dos that are still open, then those that are done. */
function todosOf(things: Things, place: Place): Findable[] {
  const lists = new Map(things.lists?.map(list => [list.container, list.title]))
  const when = (todo: LinkedTodo) => todo.done ? 'Done' : todo.due === undefined ? undefined : dueLabel(todo.due)
  const todos = [...things.todos ?? []].sort((a, b) => Number(a.done) - Number(b.done))
  return [
    ...(things.lists ?? []).flatMap(list => findable({ id: `list-${list.container}`, title: list.title, hint: 'List', icon: 'list', href: place('tasks', list.container) })),
    ...todos.flatMap(todo => findable({ id: `todo-${todo.id}`, title: todo.name, hint: [lists.get(todo.list ?? '') ?? INBOX, when(todo)].filter(Boolean).join(', '), icon: 'todos', href: place('tasks', todo.id) }, () => todo.note ?? '')),
  ]
}

/** What is found for what was typed, a group for each kind. */
export function findThings(things: Things, query: string, place: Place): SwitcherGroup[] {
  return [
    { label: 'Pages', items: best(pagesOf(things, place), query) },
    { label: 'To-dos', items: best(todosOf(things, place), query) },
    { label: 'Slides', items: best(decksOf(things, place), query) },
  ]
}

/**
 * Nothing typed yet: the pages and decks that were opened last on this device, in whatever part. With `fill` the others
 * follow, for a part that has nothing of its own to go on with.
 */
export function recentThings(things: Things, place: Place, most: number, fill = false): SwitcherItem[] {
  const opened = recents('home')
  const known = new Set(opened.ids())
  const address = (item: SwitcherItem) => item.id.replace(/^(page|deck)-/, '')
  const items = [...pagesOf(things, place), ...decksOf(things, place)].map(each => each.item)
  return opened.sort(items.filter(item => fill || known.has(address(item))), address).slice(0, most)
}
