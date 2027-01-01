import type { Client } from '@hypersona-org/sdk'
import type { Synced } from '@hypersona-org/sdk/sync'
import { openCopies } from './copies'
import type { Device } from './device'
import type { OwedOptions } from './owed'
import { storeOf } from './owed'
import type { Tabs } from './tabs'
import type { Unsent } from './unsent'
import { unsentIn } from './unsent'

/** How long a disconnect sends at most before it asks, in ms. */
export const LAST_CHANGES = 3000
/** How long a copy gets to start on what waits, once it is told to try again. */
const START = 50

const pause = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))

/** Tries what waits again now, and waits until each change is stored, refused, or waits for the network. */
async function send(synced: Synced<unknown>): Promise<void> {
  await synced.ready.catch(() => undefined)
  if (synced.pending() === 0) return
  synced.retryNow()
  await pause(START)
  await synced.flush()
}

const own = (persona: string) => openCopies().filter(copy => copy.persona === persona)

/** Sends what the copies that this page has open still have. */
export async function sendOpen(persona: string): Promise<void> {
  await Promise.allSettled(own(persona).map(copy => send(copy.synced)))
}

/** What is not sent yet in the copies that this page has open. */
export const unsentOpen = (): Unsent[] => openCopies().flatMap(copy => unsentIn(copy.iri, copy.persona, copy.synced))

/** Tells one change from another: two tabs can show the same. */
const nameOf = ({ persona, part, id }: Unsent) => `${persona} ${part} ${id}`

/** Ends after `ms`, whether or not `work` did. */
export const within = (ms: number, work: Promise<unknown>): Promise<unknown> => Promise.race([work.catch(() => undefined), pause(ms)])

/** Sends what waits in the parts that are not open, each through its own store, which is loaded only for that. */
async function sendClosed(waiting: readonly Unsent[], client: Client, options: OwedOptions): Promise<void> {
  const mine = waiting.filter(each => each.persona === client.persona && !each.refused)
  const parts = [...new Set(mine.map(each => each.part))]
  await Promise.allSettled(parts.map(async (part) => {
    if (part === 'memories') {
      const { openMemories } = await import('@/memories/memory')
      const memories = openMemories(client, { ...options.sync, live: false, refreshEvery: 0 })
      return send(memories as Synced<unknown>).finally(() => memories.close())
    }
    const store = await storeOf(part, client, options)
    // Its copies are among the open ones now.
    return store.ready.then(() => store.putBack?.()).catch(() => undefined).then(() => sendOpen(client.persona)).finally(() => store.close())
  }))
}

export interface Leaving extends OwedOptions {
  client: Client
  device: Device
  tabs: Tabs
  /** Hands over what the open part has not given to its store yet, such as words typed a moment ago. */
  finish: () => Promise<unknown>
  /** The connection still works. Without one nothing can be sent. */
  connected: boolean
}

/** What a disconnect would lose, after everything that could be sent was. */
export interface Left {
  unsent: Unsent[]
  /** Other tabs of Folio that did not answer: they can have changes too. */
  silent: number
}

/** Sends what can still be sent, from every part and every open tab, for a few seconds at most, and says what is left. */
export async function sendLast({ client, device, tabs, finish, connected, ...options }: Leaving): Promise<Left> {
  const { base, persona } = client
  const others = tabs.ask(LAST_CHANGES)
  await within(LAST_CHANGES, (async () => {
    await finish()
    if (!connected) return
    await sendOpen(persona)
    // What an open copy still has, it tried just now.
    const tried = new Set(unsentOpen().map(nameOf))
    const waiting = (await device.unsent(base, persona)).filter(each => !tried.has(nameOf(each)))
    await sendClosed(waiting, client, options)
  })())
  const { unsent, silent } = await others
  const all = [...unsentOpen(), ...await device.unsent(base, persona), ...unsent]
  return { unsent: [...new Map(all.map(each => [nameOf(each), each])).values()], silent }
}
