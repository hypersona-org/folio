import type { FailedWrite, Folder, Row, Synced } from '@hypersona-org/sdk/sync'
import { shownTitle } from '@/docs/details'
import { markdownOf, parse } from '@/docs/frontmatter'
import type { Words as LeftWords } from '@/docs/left'
import { onlyInNote } from '@/docs/left'
import { DECK, PAGE } from '@/docs/vocab'
import type { Status } from '@/generated/status'
import { statusShape } from '@/generated/status'
import { suggestionShape } from '@/generated/suggestion'
import type { Todo } from '@/generated/todo'
import { todoShape } from '@/generated/todo'
import { MEMORY } from '@/memories/memory'
import { parseDeck } from '@/slides/deck'
import { rowNamed } from './held'
import type { FolioPartId } from './parts'

/** One thing with a change that Hypersona does not have, in the words of the question before a disconnect. */
export interface Unsent {
  kind: 'page' | 'todo' | 'deck' | 'memory'
  name: string
  /** What changed, such as "2 lines changed" or "New to-do". */
  what: string
  /** Hypersona did not take it. Without this it waits, for the network for example. */
  refused: boolean
  /** Sending again does not help: the page changed elsewhere since, so only Docs can offer the words, or it was never stored. */
  stays?: true
  persona: string
  /** The part whose store can send it. */
  part: Exclude<FolioPartId, 'home' | 'shared'>
  /** Tells the same thing apart from another with its name, when two tabs have it. */
  id: string
}

type Data = Record<string, unknown>
type Text = { body?: string, title?: string }

/** The data of a row as Hypersona has it (`was`) and as this device wants it (`now`): one that is missing was made or deleted. */
interface Change {
  was?: Data
  now?: Data
}

const lines = (text: string) => text.split('\n').map(line => line.trim()).filter(line => line !== '')

/** How many lines differ, whichever side has more of them. */
function linesChanged(was: string, now: string): number {
  const left = lines(was)
  const added = lines(now).filter((line) => {
    const at = left.indexOf(line)
    if (at >= 0) left.splice(at, 1)
    return at < 0
  })
  return Math.max(added.length, left.length)
}

const textOf = (data: Data | undefined) => markdownOf((data as Text | undefined)?.body ?? '')
const titleOf = (data: Data | undefined) => shownTitle({ mentions: [], title: (data as Text | undefined)?.title ?? parse((data as Text | undefined)?.body ?? '').fields.title }, textOf(data))

function pageChange({ was, now }: Change): string {
  const changed = linesChanged(textOf(was), textOf(now))
  if (changed > 0) return changed === 1 ? '1 line changed' : `${changed} lines changed`
  return titleOf(was) === titleOf(now) ? 'Changed' : 'New name'
}

function deckChange({ was, now }: Change): string {
  const slides = (data: Data | undefined) => parseDeck((data as Text | undefined)?.body ?? '').slides.map(slide => slide.text.trim())
  const before = slides(was)
  const after = slides(now)
  if (before.length !== after.length) return after.length > before.length ? 'New slide' : 'Slide deleted'
  const changed = after.flatMap((slide, at) => slide === before[at] ? [] : [at + 1])
  if (changed.length === 0) return 'Changed'
  return changed.length === 1 ? `Slide ${changed[0]} changed` : `${changed.length} slides changed`
}

function todoChange({ was, now }: Change): string {
  const before = was as Partial<Todo> | undefined
  const after = now as Partial<Todo> | undefined
  if (before?.actionStatus !== after?.actionStatus) return after?.actionStatus === 'CompletedActionStatus' ? 'Done' : 'To do again'
  const keys = Object.keys({ ...before, ...after }).filter(key => JSON.stringify(was?.[key]) !== JSON.stringify(now?.[key]))
  if (keys.length === 1 && keys[0] === 'due') return after?.due === undefined ? 'No day' : 'New day'
  return keys.length === 1 && keys[0] === 'name' ? 'New name' : 'Changed'
}

/** How the changes of one kind read. A kind that is not here, such as people, is one that Folio only reads. */
interface Words {
  kind: Unsent['kind']
  part: Unsent['part']
  made: string
  name: (data: Data) => string
  changed: (change: Change) => string
  folder?: string
}

const words: Record<string, Words> = {
  [PAGE]: { kind: 'page', part: 'docs', made: 'New page', name: titleOf, changed: pageChange, folder: 'New folder' },
  [DECK]: { kind: 'deck', part: 'slides', made: 'New deck', name: data => titleOf(data), changed: deckChange },
  [todoShape.iri]: { kind: 'todo', part: 'tasks', made: 'New to-do', name: data => (data as unknown as Todo).name, changed: todoChange, folder: 'New list' },
  [statusShape.iri]: { kind: 'todo', part: 'tasks', made: 'New status', name: data => (data as unknown as Status).name, changed: () => 'Status changed' },
  [suggestionShape.iri]: { kind: 'page', part: 'docs', made: 'New suggestion', name: () => 'A suggestion', changed: () => 'Your reply' },
  [MEMORY]: { kind: 'memory', part: 'memories', made: 'New memory', name: data => lines(textOf(data))[0] ?? 'A memory', changed: () => 'Changed' },
}

type AnyRow = Row<unknown>

/** What TanStack DB holds under the rows on the screen: the row as it was before the changes that wait. */
interface Held {
  _state?: { syncedData?: { get: (key: string) => AnyRow | undefined, entries: () => Iterable<[string, AnyRow]> } }
}

/** Every thing of one copy that has a change Hypersona does not have. */
export function unsentIn(iri: string, persona: string, synced: Synced<unknown>): Unsent[] {
  const says = words[iri]
  if (says === undefined) return []
  const found = new Map<string, Unsent>()
  const add = (key: string, name: string, what: string, refused: boolean) => {
    if (!found.has(key)) found.set(key, { kind: says.kind, part: says.part, name, what, refused, persona, id: key })
  }
  const say = (key: string, was: AnyRow | undefined, now: AnyRow | undefined, refused: boolean) => {
    const data = (now ?? was)?.data as Data | undefined
    if (data === undefined) return
    const change = { ...(was === undefined ? {} : { was: was.data as Data }), ...(now === undefined ? {} : { now: now.data as Data }) }
    add(key, says.name(data), was === undefined ? says.made : now === undefined ? 'Deleted' : says.changed(change), refused)
  }
  const stored = (synced.rows as unknown as Held)._state?.syncedData
  const before = (row: AnyRow) => row.resource === undefined ? undefined : stored?.get(row.key) ?? row

  const refusedWrite = ({ key, wanted, wantedFolder }: Pick<FailedWrite, 'key' | 'wanted' | 'wantedFolder'>) => {
    if (wantedFolder !== undefined) add(key, wantedFolder.title, says.folder ?? says.made, true)
    else say(key, synced.rows.get(key) as AnyRow | undefined, wanted, true)
  }
  for (const failed of synced.failures()) [failed, ...failed.notSent ?? []].forEach(refusedWrite)
  for (const row of synced.rows.toArray as AnyRow[]) {
    const status = synced.status(row.key)
    const kept = status === 'conflict' ? synced.conflict(row.key) : undefined
    if (kept !== undefined) say(row.key, row, kept.kind === 'delete' ? undefined : { ...row, data: { ...row.data as Data, ...kept.mine } }, true)
    else if (status === 'saving' || status === 'waiting') say(row.key, before(row), row, false)
  }
  for (const folder of synced.folders.toArray as Folder[]) {
    if (['saving', 'waiting'].includes(synced.status(folder.key))) add(folder.key, folder.title, says.folder ?? says.made, false)
  }
  // Deleted here, and still there at Hypersona.
  for (const [key, row] of stored?.entries() ?? []) if (!synced.rows.has(key)) say(key, row, undefined, false)
  // Never quiet about a change that has no name here.
  if (found.size === 0 && synced.pending() > 0) add(`${iri} ${persona}`, 'A change you made', 'Not sent', false)
  return [...found.values()]
}

/**
 * The pages whose last words only a note has: the tab was closed before the device's copy had them. `read`: the copy was
 * there to look in. A page that is not in it was deleted since, unless it never had an address.
 */
export function unsentWords(persona: string, pages: Synced<unknown>, notes: readonly [string, LeftWords][], read: boolean): Unsent[] {
  return notes.flatMap(([name, left]) => {
    const row = rowNamed<AnyRow>(pages as never, name)
    const made = row === undefined && !/^https?:/.test(name) && pages.currentKey(name) === name
    if (row === undefined ? left.unsaved === true || (read && !made) : !onlyInNote(left, textOf(row.data as Data))) return []
    const now = { ...row?.data as Data | undefined, body: left.mine }
    const stays = row === undefined ? made : !left.from.includes(textOf(row.data as Data))
    return [{ kind: 'page', part: 'docs', name: row === undefined && !made ? 'A page' : titleOf(now), what: made ? 'New page' : pageChange({ was: { ...now, body: left.from[0] ?? '' }, now }), refused: false, ...(stays ? { stays } : {}), persona, id: row?.key ?? name }]
  })
}
