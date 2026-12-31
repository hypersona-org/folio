import type { LinkedDeck, LinkedTodo, TaskList } from '@/docs/links'
import { INBOX } from '@/docs/links'
import { HOME_KEY } from '@/docs/pages'
import type { Folder, Page } from '@/docs/pages'
import { dueLabel } from '@/dates'
import type { FolioPartId } from './parts'
import type { SwitcherGroup, SwitcherItem } from './switcher'
import { excerpt, found, recents } from './switcher'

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
  /** The Markdown of a page or a deck, by its key or address: Find looks in the words too. */
  text: (id: string) => string
}

/** The address of a thing in the part it lives in; undefined where this copy of Folio does not run that part. */
export type Place = (part: FolioPartId, id: string) => string | undefined

const MOST = 8

interface Hit { rank: number, item: SwitcherItem }

/** A thing by its name, or by its words: then the words around what was typed say why it is there. */
function hit(item: Omit<SwitcherItem, 'href'>, href: string | undefined, query: string, text = ''): Hit[] {
  if (href === undefined) return []
  if (found(item.title, query)) return [{ rank: 0, item: { ...item, href } }]
  const inside = excerpt(text, query)
  return inside === undefined ? [] : [{ rank: 1, item: { ...item, href, hint: inside } }]
}

/** Those named so first, then those that only say it. */
const best = (hits: Hit[]) => hits.sort((a, b) => a.rank - b.rank).slice(0, MOST).map(each => each.item)

function pageHits(things: Things, query: string, place: Place): Hit[] {
  const folders = new Map(things.folders?.map(folder => [folder.container, folder.title]))
  return (things.pages ?? []).flatMap((page) => {
    const id = page.resource ?? page.key
    const folder = page.folder === undefined || page.folder === HOME_KEY ? undefined : folders.get(page.folder)
    return hit({ id: `page-${id}`, title: page.title, hint: folder ?? 'Page', icon: 'page', ...(page.details.icon === undefined ? {} : { face: page.details.icon }) }, place('docs', id), query, things.text(page.key))
  })
}

const deckHits = (things: Things, query: string, place: Place) => (things.decks ?? [])
  .flatMap(deck => hit({ id: `deck-${deck.id}`, title: deck.title, hint: 'Slides', icon: 'deck' }, place('slides', deck.id), query, things.text(deck.id)))

function todoHits(things: Things, query: string, place: Place): Hit[] {
  const lists = new Map(things.lists?.map(list => [list.container, list.title]))
  const when = (todo: LinkedTodo) => todo.done ? 'Done' : todo.due === undefined ? undefined : dueLabel(todo.due)
  const todos = [...things.todos ?? []].sort((a, b) => Number(a.done) - Number(b.done))
  return [
    ...(things.lists ?? []).flatMap(list => hit({ id: `list-${list.container}`, title: list.title, hint: 'List', icon: 'list' }, place('tasks', list.container), query)),
    ...todos.flatMap(todo => hit({ id: `todo-${todo.id}`, title: todo.name, hint: [lists.get(todo.list ?? '') ?? INBOX, when(todo)].filter(Boolean).join(', '), icon: 'todos' }, place('tasks', todo.id), query)),
  ]
}

/** What is found for what was typed, a group for each kind. */
export function findThings(things: Things, query: string, place: Place): SwitcherGroup[] {
  return [
    { label: 'Pages', items: best(pageHits(things, query, place)) },
    { label: 'To-dos', items: best(todoHits(things, query, place)) },
    { label: 'Slides', items: best(deckHits(things, query, place)) },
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
  const items = [...pageHits(things, '', place), ...deckHits(things, '', place)].map(each => each.item)
  return opened.sort(items.filter(item => fill || known.has(address(item))), address).slice(0, most)
}
