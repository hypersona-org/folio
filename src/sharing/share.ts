import type { Client, FoundHandle, SharedByMe, ShareThing } from '@hypersona-org/sdk'
import { LwsError, findHandle, shareOutcome } from '@hypersona-org/sdk'

// Sharing from Folio (THU-1179, round v235): find someone by their handle, ask the person to share the open thing, and
// read where they come back. Folio never shares by itself: Hypersona asks the person to confirm on its own page.

const KEY = 'folio.share'

/** What Folio keeps on this tab while the person is on Hypersona's confirm page. Never a token. */
interface Waiting {
  state: string
  to: string
}

export type Lookup =
  | { kind: 'empty' }
  | { kind: 'found', found: FoundHandle }
  | { kind: 'missing', typed: string }
  /** The lookup did not answer (offline, or a browser that refuses the answer): the typed handle can still be sent. */
  | { kind: 'unchecked', typed: string }

/** Who a share goes to: a handle that was found, or one as typed (a share to a handle nobody uses only waits). */
export type Recipient = Pick<FoundHandle, 'handle' | 'subject'>

/** Looks the typed handle up. A name that cannot be a handle is missing too, without asking the server. */
export async function lookup(issuer: string, typed: string, fetchImpl?: typeof fetch): Promise<Lookup> {
  const handle = typed.trim().replace(/^@/, '')
  if (handle === '') return { kind: 'empty' }
  const found = await findHandle(handle, { issuer, ...(fetchImpl === undefined ? {} : { fetch: fetchImpl }) })
  return found === undefined ? { kind: 'missing', typed: handle } : { kind: 'found', found }
}

/**
 * Asks the person to share `thing` with `to` and answers the Hypersona page to open. Hypersona brings the person back to
 * Folio's own address, which is its one registered redirect.
 */
export async function startShare(client: Client, thing: ShareThing, to: Recipient, change: boolean, origin: string, store: Storage = sessionStorage): Promise<string> {
  const state = crypto.randomUUID()
  const started = await client.share({ things: [thing], to: to.subject, change, returnTo: `${origin}/`, state })
  store.setItem(KEY, JSON.stringify({ state, to: to.handle } satisfies Waiting))
  return started.approval
}

/** What the person did on the confirm page, read once from the address Hypersona sent them back to. */
export interface Returned {
  outcome: 'sent' | 'cancelled'
  to: string
}

/**
 * Reads the way back from Hypersona's confirm page, once: it forgets what it kept, whatever the address says. Answers
 * undefined for any other address, for a way back this tab did not start, and for one from another server.
 */
export function returned(href: string, issuer: string, store: Storage = sessionStorage): Returned | undefined {
  const params = new URL(href).searchParams
  if (!params.has('outcome')) return undefined
  const kept = store.getItem(KEY)
  store.removeItem(KEY)
  if (kept === null) return undefined
  let waiting: Waiting
  try {
    waiting = JSON.parse(kept) as Waiting
  }
  catch {
    return undefined
  }
  try {
    const back = shareOutcome(href, { issuer, state: waiting.state })
    return back === undefined ? undefined : { outcome: back.outcome, to: waiting.to }
  }
  catch {
    return undefined
  }
}

/** The way back without its parameters, for the address bar. */
export function withoutOutcome(href: string): string {
  const url = new URL(href)
  for (const name of ['outcome', 'state', 'iss']) url.searchParams.delete(name)
  return url.toString()
}

/** The sentence for a refused share, in the person's words. */
export function refusal(error: unknown): string {
  if (!(error instanceof LwsError)) return 'Sharing did not start. Check your connection and try again.'
  const status = error.problem.status
  if (status === 0) return 'Sharing did not start. Check your connection and try again.'
  if (status === 404) return 'Folio can no longer open this, so it cannot share it. Connect again and try once more.'
  if (status === 403) return 'Sharing is not on for your account yet.'
  if (status === 429) return 'You started several shares in a short time. Try again in a minute.'
  return 'Sharing did not start. Try again in a moment.'
}

/** One share Folio started of the open thing: who, when the person kept the handle Folio filled in, and the rights. */
export interface Started {
  handle?: string
  rights: SharedByMe['things'][number]['rights']
}

/**
 * The shares Folio started of `thing`, newest first, from the server's list of the shares this app started. That list
 * does not say whether the other person accepted, so neither does Folio, and an entry leaves it after 44 days.
 */
export function startedOf(shares: SharedByMe[], thing: ShareThing): Started[] {
  const same = (shared: SharedByMe['things'][number]) =>
    ('item' in thing && shared.scope === 'item' && shared.item === thing.item)
    || ('collection' in thing && shared.scope === 'collection' && shared.collection === thing.collection)
  return shares.flatMap((share) => {
    const things = share.things.filter(same)
    if (things.length === 0) return []
    const rights = [...new Set(things.flatMap(shared => shared.rights))]
    return [{ ...(share.to === undefined ? {} : { handle: share.to.handle }), rights }]
  })
}
