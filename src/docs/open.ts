import type { Client } from '@hypersona-org/sdk'
import type { Synced, SyncOptions } from '@hypersona-org/sdk/sync'
import { openFileSync, openSync } from '@/suite/copies'
import type { Todo } from '@/generated/todo'
import { todoShape } from '@/generated/todo'
import type { ClashBases } from './bases'
import { followNotes, leftWords } from './left'
import type { Body } from './pages'
import { documentKind } from './pages'
import { EARLIER_TODOS, HOME, TASKS_HOME } from './vocab'

// Whichever part of Folio is open sends the changes that wait on this device, also those of another part. So every part
// that opens the pages or the to-dos opens them here, and sends them as the part that made them would.

/**
 * The person's pages and their folders. A page whose text changed here and elsewhere stays a clash for Docs to merge;
 * `bases` keeps what both sides started from until then. The notes with last words go once those are stored (`left.ts`).
 * A page names the page it is in by the key that one has on this device, which `references` turns into its address when
 * the page is stored: both can be made without a connection. The SDK does so for files too, though its types leave it out
 * (`tree.test.ts` holds it).
 */
export function openPages(client: Client, bases: ClashBases, options: Partial<SyncOptions<unknown>> = {}, clashed?: (key: string, base: string) => void, left = leftWords(client.persona)): Synced<Body> {
  const pages = openFileSync(client, documentKind, {
    container: HOME,
    folders: true,
    references: ['page'],
    ...options,
    onConflict: ({ key, property, base, mine }) => {
      if (property !== 'body') return undefined
      bases.note(key, String(base ?? ''), String(mine ?? ''))
      clashed?.(key, String(base ?? ''))
      return undefined
    },
  } as SyncOptions<Body>)
  const stop = followNotes(left, pages)
  const { close, disconnect } = pages
  pages.close = () => {
    stop()
    close()
  }
  pages.disconnect = () => {
    stop()
    return disconnect()
  }
  return pages
}

/**
 * The to-dos and their lists, as Folio Tasks reads them: the home folder Hypersona has for them, the lists in it, and
 * to-dos anywhere else. The SDK finds that folder, whatever its title is: "Todos" when Hypersona made it, "To-dos" when
 * Folio Tasks did, before (THU-1220). A step names its to-do by the key that one has on this device, which
 * `references` turns into its address when the step is stored.
 */
export function openTodos(client: Client, options: Partial<SyncOptions<unknown>> = {}): Synced<Todo> {
  return openSync(client, todoShape, {
    container: TASKS_HOME,
    folders: true,
    alsoReads: EARLIER_TODOS,
    references: ['stepOf'],
    ...options,
  } as SyncOptions<Todo>)
}
