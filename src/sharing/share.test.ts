import { describe, expect, it, vi } from 'vitest'
import type { Client } from '@hypersona-org/sdk'
import { LwsError } from '@hypersona-org/sdk'
import { lookup, refusal, returned, startShare, startedOf, withoutOutcome } from './share'

// Stand-in fetches and clients only: these prove what Folio sends and reads, not what Hypersona does.

const ISSUER = 'https://app.hypersona.org'
const FOUND = { handle: '@sam', domain: 'hypersona.org', subject: 'acct:sam@hypersona.org' }

function memory(): Storage {
  const kept = new Map<string, string>()
  return {
    get length() { return kept.size },
    clear: () => kept.clear(),
    getItem: key => kept.get(key) ?? null,
    key: index => [...kept.keys()][index] ?? null,
    removeItem: key => void kept.delete(key),
    setItem: (key, value) => void kept.set(key, value),
  }
}

describe('lookup', () => {
  it('asks WebFinger for the typed handle', async () => {
    const fetchImpl = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response(JSON.stringify({ subject: 'acct:sam@hypersona.org' }), { status: 200 }))
    expect(await lookup(ISSUER, ' @Sam ', fetchImpl)).toEqual({ kind: 'found', found: FOUND })
    expect(String(fetchImpl.mock.calls[0]![0])).toBe(`${ISSUER}/.well-known/webfinger?resource=acct%3Asam%40hypersona.org`)
  })

  it('says missing for a miss and for a name that is no handle, and empty for nothing typed', async () => {
    const fetchImpl = vi.fn(async () => new Response('', { status: 404 }))
    expect(await lookup(ISSUER, 'samm', fetchImpl)).toEqual({ kind: 'missing', typed: 'samm' })
    expect(await lookup(ISSUER, 'a b', fetchImpl)).toEqual({ kind: 'missing', typed: 'a b' })
    expect(await lookup(ISSUER, '@', fetchImpl)).toEqual({ kind: 'empty' })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })
})

describe('startShare and returned', () => {
  it('asks with the subject, keeps the state on the tab, and reads the way back once', async () => {
    const store = memory()
    const share = vi.fn(async (_options: unknown) => ({ approval: `${ISSUER}/admin/share-requests/v` }))
    const client = { share } as unknown as Client
    const approval = await startShare(client, { collection: `${ISSUER}/p/x/r/list/` }, FOUND, true, 'https://folio.hypersona.org', store)
    expect(approval).toBe(`${ISSUER}/admin/share-requests/v`)
    const sent = share.mock.calls[0]![0] as { state: string }
    expect(sent).toMatchObject({ things: [{ collection: `${ISSUER}/p/x/r/list/` }], to: 'acct:sam@hypersona.org', change: true, returnTo: 'https://folio.hypersona.org/' })
    const back = `https://folio.hypersona.org/?outcome=sent&state=${sent.state}&iss=${encodeURIComponent(ISSUER)}`
    expect(returned(back, ISSUER, store)).toEqual({ outcome: 'sent', to: '@sam' })
    expect(returned(back, ISSUER, store)).toBeUndefined()
  })

  it('takes no way back this tab did not start, nor one from another server', async () => {
    const store = memory()
    expect(returned(`https://folio.hypersona.org/?outcome=sent&iss=${ISSUER}`, ISSUER, store)).toBeUndefined()
    const client = { share: async () => ({ approval: `${ISSUER}/a` }) } as unknown as Client
    await startShare(client, { item: `${ISSUER}/p/x/r/a` }, FOUND, false, 'https://folio.hypersona.org', store)
    const state = (JSON.parse(store.getItem('folio.share')!) as { state: string }).state
    expect(returned(`https://folio.hypersona.org/?outcome=sent&state=${state}&iss=https://evil.example`, ISSUER, store)).toBeUndefined()
    expect(store.getItem('folio.share')).toBeNull()
  })

  it('leaves the address bar without the way back', () => {
    expect(withoutOutcome('https://folio.hypersona.org/tasks?outcome=sent&state=s&iss=x&part=tasks#a')).toBe('https://folio.hypersona.org/tasks?part=tasks#a')
  })
})

describe('refusal', () => {
  it('says each refusal in the person words', () => {
    expect(refusal(new LwsError({ status: 429, detail: 'x' }))).toMatch(/Try again in a minute/)
    expect(refusal(new LwsError({ status: 404, detail: 'x' }))).toMatch(/can no longer open this/)
    expect(refusal(new LwsError({ status: 403, detail: 'x' }))).toMatch(/not on for your account/)
    expect(refusal(new TypeError('x'))).toMatch(/Check your connection/)
  })
})

describe('startedOf', () => {
  const page = 'https://app.hypersona.test/p/1/r/page'
  const list = 'https://app.hypersona.test/p/1/r/list'
  const shares = [
    { to: { handle: 'sam' }, things: [{ scope: 'item' as const, item: page, rights: ['look' as const, 'change' as const] }] },
    { things: [{ scope: 'item' as const, item: page, rights: ['look' as const] }] },
    { to: { handle: 'noor' }, things: [{ scope: 'collection' as const, collection: list, rights: ['look' as const] }] },
    { to: { handle: 'kim' }, things: [{ scope: 'kinds' as const, kinds: ['https://shapehub.org/hypersona/todo@1#Todo'], rights: ['look' as const] }] },
  ]

  it('lists the shares of the open thing only, with or without the handle, newest first as the server gives them', () => {
    expect(startedOf(shares, { item: page })).toEqual([{ handle: 'sam', rights: ['look', 'change'] }, { rights: ['look'] }])
    expect(startedOf(shares, { collection: list })).toEqual([{ handle: 'noor', rights: ['look'] }])
    expect(startedOf(shares, { item: list })).toEqual([])
  })
})
