import type { Client, FileData, FileKind, ShapeBinding } from '@hypersona-org/sdk'
import type { SyncOptions, Synced } from '@hypersona-org/sdk/sync'
import { openFileSync as openFile, openSync as open } from '@hypersona-org/sdk/sync'

/**
 * The copies this page has open. Every part opens its own through the two functions below, so a disconnect can look
 * what is not sent yet in each of them, whichever part or sidebar has it.
 */
export interface OpenCopy {
  iri: string
  /** Undefined for a kind that is read wherever it is. */
  container?: string
  persona: string
  synced: Synced<unknown>
}

const copies = new Set<OpenCopy>()

/** How long a copy gets to start on what waits, once it is told to try again. */
const START = 50

/** Tries what waits again now, and waits until each change is stored, refused, or waits for the network. */
export async function send(synced: Synced<unknown>): Promise<void> {
  await synced.ready.catch(() => undefined)
  if (synced.pending() === 0) return
  synced.retryNow()
  await new Promise(resolve => setTimeout(resolve, START))
  await synced.flush()
}

/** Sends what the copies of this persona that this page has open still have. */
export async function sendOpen(persona: string): Promise<void> {
  await Promise.allSettled(openCopies().filter(copy => copy.persona === persona).map(copy => send(copy.synced)))
}

/** What this page has open now. */
export const openCopies = (): OpenCopy[] => [...copies]

function noted<T>(iri: string, client: Client, options: { container?: string }, synced: Synced<T>): Synced<T> {
  const copy: OpenCopy = { iri, persona: client.persona, synced: synced as Synced<unknown>, ...(options.container === undefined ? {} : { container: options.container }) }
  copies.add(copy)
  const { close, disconnect } = synced
  synced.close = () => {
    copies.delete(copy)
    close()
  }
  synced.disconnect = () => {
    copies.delete(copy)
    return disconnect()
  }
  return synced
}

export const openSync = <T>(client: Client, shape: ShapeBinding<T>, options: SyncOptions<T> = {}): Synced<T> =>
  noted(shape.iri, client, options, open(client, shape, options))

export const openFileSync = <D>(client: Client, kind: FileKind<D>, options: Parameters<typeof openFile<D>>[2] = {}): Synced<FileData<D>> =>
  noted(kind.iri, client, options, openFile(client, kind, options))
