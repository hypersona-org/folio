import type { Row } from '@hypersona-org/sdk/sync'
import { daysFromToday } from '@/dates'
import type { Todo as StoredTodo } from '@/generated/todo'

/**
 * What a page links to besides people: to-dos from Folio Tasks and a deck from Folio Slides. Every link is one
 * `schema:mentions` value in the page's metadata (docs 1.0.0 DocumentDetails), so no new package version is needed.
 * Docs only reads the to-dos and decks; Folio Tasks and Folio Slides keep them.
 */

/** A to-do as a page shows it, read live from Folio Tasks. */
export interface LinkedTodo {
  /** The to-do's address, the IRI a page mentions. */
  id: string
  name: string
  done: boolean
  due?: string
  /** What the person wrote about it, for Find. */
  note?: string
  /** The list the to-do is in, by its container, when Docs found it in one of the Folio Tasks lists. */
  list?: string
}

/** A list in Folio Tasks: a titled container inside its To-dos folder. */
export interface TaskList {
  container: string
  title: string
}

/** A deck as a page shows it, read live from Folio Slides. */
export interface LinkedDeck {
  /** The deck's address, the IRI a page mentions. */
  id: string
  title: string
}

/** The stored to-dos as a page or a count needs them. The steps of a to-do are not to-dos of their own. */
export function linkedTodos(rows: readonly Row<StoredTodo>[]): LinkedTodo[] {
  return rows
    .filter(row => row.data.stepOf === undefined)
    .map(row => ({
      id: row.resource ?? row.key,
      name: row.data.name,
      done: row.data.actionStatus === 'CompletedActionStatus',
      ...(row.data.due === undefined ? {} : { due: row.data.due }),
      ...(row.data.description === undefined ? {} : { note: row.data.description }),
      ...(row.folder === undefined ? {} : { list: row.folder }),
    }))
}

/** The to-dos that are due today or were due before, the oldest first. */
export function dueTodos(todos: readonly LinkedTodo[], now: Date = new Date()): LinkedTodo[] {
  return todos
    .filter(todo => !todo.done && todo.due !== undefined && daysFromToday(todo.due, now) <= 0)
    .sort((a, b) => a.due!.localeCompare(b.due!))
}

/** The name Folio Tasks gives to-dos that are in no list. */
export const INBOX = 'Inbox'

/** What a page's mentions point at, split by what Docs knows each of them to be. */
export interface Sorted {
  people: string[]
  todos: LinkedTodo[]
  deck?: LinkedDeck
  /** Mentions Docs cannot read: a record removed since, or one Folio is no longer allowed to read. */
  unknown: string[]
}

export function sortMentions(mentions: string[], known: { people: Set<string>, todos: LinkedTodo[], decks: LinkedDeck[] }): Sorted {
  const todos = new Map(known.todos.map(todo => [todo.id, todo]))
  const decks = new Map(known.decks.map(deck => [deck.id, deck]))
  const sorted: Sorted = { people: [], todos: [], unknown: [] }
  for (const id of new Set(mentions)) {
    const todo = todos.get(id)
    const deck = decks.get(id)
    if (known.people.has(id)) sorted.people.push(id)
    else if (todo !== undefined) sorted.todos.push(todo)
    else if (deck !== undefined) sorted.deck ??= deck
    else sorted.unknown.push(id)
  }
  return sorted
}

/** The lists the linked to-dos come from, each with how many of them link to it, in the order they first appear. */
export function linkedLists(todos: LinkedTodo[], lists: TaskList[]): { container?: string, title: string, count: number }[] {
  const titles = new Map(lists.map(list => [list.container, list.title]))
  const groups = new Map<string, { container?: string, title: string, count: number }>()
  for (const todo of todos) {
    const key = todo.list ?? ''
    const group = groups.get(key) ?? { ...(todo.list === undefined ? {} : { container: todo.list }), title: listTitle(todo, titles), count: 0 }
    group.count++
    groups.set(key, group)
  }
  return [...groups.values()]
}

/** The name of the list a to-do comes from, as its row shows it. */
export function listTitle(todo: LinkedTodo, titles: Map<string, string>): string {
  return todo.list === undefined ? INBOX : titles.get(todo.list) ?? INBOX
}

/** The page's mentions after linking or unlinking one to-do. A deck or person mention stays where it is. */
export function toggled(mentions: string[], id: string, on: boolean): string[] {
  const without = mentions.filter(m => m !== id)
  return on ? [...without, id] : without
}

/** The page's mentions with `deck` as its one deck: the deck it linked before, if any, is unlinked. */
export function withDeck(mentions: string[], decks: LinkedDeck[], deck: string | undefined): string[] {
  const deckIds = new Set(decks.map(d => d.id))
  const kept = mentions.filter(m => !deckIds.has(m))
  return deck === undefined ? kept : [...kept, deck]
}

/** How a due tag reads and looks, as in the frame ("Thu 26 Nov"): within three days, or late, in orange; later in blue. */
export function dueTag(iso: string, now: Date = new Date()): { label: string, tone: 'soon' | 'later' } {
  const days = daysFromToday(iso, now)
  const near: Record<number, string> = { [-1]: 'Yesterday', 0: 'Today', 1: 'Tomorrow' }
  const label = near[days] ?? new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(iso)).replace(',', '')
  return { label, tone: days <= 3 ? 'soon' : 'later' }
}
