import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SharedWithMe } from '@hypersona-org/sdk'
import { LwsError, OAuthError, createClient } from '@hypersona-org/sdk'
import { garden } from '@/docs/test/garden'
import { BASE, PERSONA } from '@/docs/test/stand-in'
import type { SharedEntry, SharedSources } from './withme'
import { LostAccess, NoLongerShared, SharedWithYou, entriesOf, nameOf, sharedWithYou } from './withme'
import type { Config, Persona } from '@/session'
import type { OAuthSession } from '@hypersona-org/sdk'

// The other person's storage is the stand-in server with the garden fixture (synthetic): Folio reads it as a visitor.
const STORAGE = `${BASE}/p/${PERSONA}/storage`
const DOCS = 'https://shapehub.org/hypersona/docs@1#'

/** A visit whose client and pictures both go through `fetchImpl`. */
function visiting(fetchImpl: typeof fetch) {
  return { client: createClient({ base: BASE, persona: PERSONA, fetch: fetchImpl }), fetch: fetchImpl }
}
const TODO = 'https://shapehub.org/hypersona/todo@1#Todo'

function sources(server: ReturnType<typeof garden>['server'], list: () => Promise<SharedWithMe>, overrides: Partial<SharedSources> = {}): SharedSources {
  return {
    read: list,
    supported: async () => true,
    visitOf: () => ({ client: createClient({ base: BASE, persona: PERSONA, fetch: server.fetch }), fetch: server.fetch }),
    turnOn: 'https://app.hypersona.test/admin/apps',
    ...overrides,
  }
}

afterEach(() => {
  vi.useRealTimers()
})

describe('entriesOf', () => {
  it('lists pages, decks and lists once each, with the title and the handle, and leaves out kinds alone and other kinds', () => {
    const entries = entriesOf({
      permission: true,
      shared: [
        { storage: 's1', from: { handle: 'anna' }, things: [
          { scope: 'item', item: 'p', kinds: [`${DOCS}Document`], title: 'Allotment plan' },
          { scope: 'item', item: 'd', kinds: [`${DOCS}Deck`] },
          { scope: 'collection', collection: 'l', title: 'Garden tasks' },
          { scope: 'collection', collection: 'l2', kinds: [TODO] },
          { scope: 'kinds', kinds: [TODO] },
          { scope: 'item', item: 'n', kinds: ['https://shapehub.org/hypersona/notes@1#Memory'] },
          { scope: 'collection', collection: 'f', kinds: [`${DOCS}Document`] },
          { scope: 'item', item: 'p', kinds: [`${DOCS}Document`] },
          { scope: 'collection', collection: 'pictures' },
        ] },
        { storage: 's2', things: [{ scope: 'item', item: 'old', kinds: ['https://hypersona.org/shapehub/docs/1.0.0#Document'], title: '' }] },
      ],
    }, collection => collection === 'l' ? 'list' : undefined)
    expect(entries).toEqual([
      { key: 'p', storage: 's1', kind: 'page', title: 'Allotment plan', from: '@anna' },
      { key: 'd', storage: 's1', kind: 'deck', from: '@anna' },
      { key: 'l', storage: 's1', kind: 'list', title: 'Garden tasks', from: '@anna' },
      { key: 'l2', storage: 's1', kind: 'list', from: '@anna' },
      { key: 'old', storage: 's2', kind: 'page' },
    ])
    expect(entries.map(nameOf)).toEqual(['Allotment plan', 'Shared deck', 'Garden tasks', 'Shared list', 'Shared page'])
  })
})

describe('the list', () => {
  it('is ready with the entries, off with the page to turn it on, and hidden where people cannot share', async () => {
    const { server } = garden()
    const ready = new SharedWithYou(sources(server, async () => ({ permission: true, shared: [{ storage: STORAGE, things: [{ scope: 'collection', collection: 'l', kinds: [TODO] }] }] })))
    expect(ready.state.list).toEqual({ state: 'loading' })
    await ready.refresh()
    expect(ready.state.list).toEqual({ state: 'ready', entries: [{ key: 'l', storage: STORAGE, kind: 'list' }] })

    const off = new SharedWithYou(sources(server, async () => ({ permission: false, shared: [] })))
    await off.refresh()
    expect(off.state.list).toEqual({ state: 'off', turnOn: 'https://app.hypersona.test/admin/apps' })

    const read = vi.fn(async () => ({ permission: true, shared: [] }))
    const hidden = new SharedWithYou(sources(server, read, { supported: async () => false }))
    await hidden.refresh()
    expect(hidden.state.list).toEqual({ state: 'hidden' })
    expect(read).not.toHaveBeenCalled()

    const notOn = new SharedWithYou(sources(server, async () => {
      throw new LwsError({ status: 404 })
    }))
    await notOn.refresh()
    expect(notOn.state.list).toEqual({ state: 'hidden' })
  })

  it('keeps the last entries when a read fails, and reads once for two refreshes at once', async () => {
    const { server } = garden()
    let calls = 0
    let fail = false
    const shared = new SharedWithYou(sources(server, async () => {
      calls++
      if (fail) throw new TypeError('Failed to fetch')
      return { permission: true, shared: [{ storage: STORAGE, from: { handle: 'anna' }, things: [{ scope: 'collection', collection: 'l', kinds: [TODO] }] }] }
    }))
    await Promise.all([shared.refresh(), shared.refresh()])
    expect(calls).toBe(1)
    fail = true
    await shared.refresh()
    expect(shared.state.list).toEqual({ state: 'failed', entries: [{ key: 'l', storage: STORAGE, kind: 'list', from: '@anna' }] })
    expect(shared.entries).toHaveLength(1)
  })

  it('reads the list again after forget() as if new', async () => {
    const { server } = garden()
    const shared = new SharedWithYou(sources(server, async () => ({ permission: true, shared: [] })))
    await shared.refresh()
    shared.forget()
    await shared.refresh()
    expect(shared.state.list).toEqual({ state: 'ready', entries: [] })
  })

  it('reads again every minute and when the tab shows again, until forget()', async () => {
    vi.useFakeTimers()
    const { server } = garden()
    const read = vi.fn(async () => ({ permission: true, shared: [] }))
    const shared = new SharedWithYou(sources(server, read))
    shared.start()
    shared.start()
    await vi.advanceTimersByTimeAsync(0)
    expect(read).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(read).toHaveBeenCalledTimes(2)
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(0)
    expect(read).toHaveBeenCalledTimes(3)
    shared.forget()
    await vi.advanceTimersByTimeAsync(120_000)
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(0)
    expect(read).toHaveBeenCalledTimes(3)
    expect(shared.state.list).toEqual({ state: 'loading' })
  })

  it('lets nothing of a read that was running come back after forget()', async () => {
    const { server } = garden()
    let answer!: (value: SharedWithMe) => void
    const shared = new SharedWithYou(sources(server, () => new Promise(resolve => answer = resolve)))
    const reading = shared.refresh()
    await Promise.resolve()
    shared.forget()
    answer({ permission: true, shared: [{ storage: STORAGE, things: [{ scope: 'collection', collection: 'l' }] }] })
    await reading
    expect(shared.state.list).toEqual({ state: 'loading' })
  })
})

describe('open', () => {
  const entry = (key: string, kind: SharedEntry['kind'], title?: string): SharedEntry => ({ key, storage: STORAGE, kind, ...(title === undefined ? {} : { title }), from: '@anna' })

  it('opens a page with its Markdown and the title, icon and cover of its front matter', async () => {
    const fixture = garden()
    const page = fixture.server.file(fixture.server.root, `---\ntitle: Allotment plan\nicon: 🌱\nimage: ${fixture.shed}\n---\n# Beds\n\nThree beds this year.\n`, 'text/markdown', [`${DOCS}Document`])
    const shared = new SharedWithYou(sources(fixture.server, async () => ({ permission: true, shared: [] })))
    const opened = await shared.open(entry(page, 'page'))
    expect(opened).toMatchObject({
      kind: 'page',
      page: { key: page, resource: page, title: 'Allotment plan', details: { title: 'Allotment plan', icon: '🌱', cover: fixture.shed, mentions: [] } },
      markdown: '# Beds\n\nThree beds this year.\n',
    })
    // A page without front matter takes the sharer's title, else its first heading.
    const plain = fixture.server.file(fixture.server.root, '# Shed checklist\n', 'text/markdown', [`${DOCS}Document`])
    expect((await shared.open(entry(plain, 'page', 'From the list')) as { page: { title: string } }).page.title).toBe('From the list')
    expect((await shared.open(entry(plain, 'page')) as { page: { title: string } }).page.title).toBe('Shed checklist')
  })

  it('opens a deck with its Markdown and the title of its slides', async () => {
    const fixture = garden()
    const shared = new SharedWithYou(sources(fixture.server, async () => ({ permission: true, shared: [] })))
    expect(await shared.open(entry(fixture.deck, 'deck'))).toMatchObject({ kind: 'deck', key: fixture.deck, resource: fixture.deck, title: 'Allotment season 2027', markdown: fixture.server.body(fixture.deck) })
  })

  it('opens a list with its to-dos, without their steps', async () => {
    const fixture = garden()
    const list = fixture.server.resources.get(fixture.todos[0]!)!.parent!
    const shared = new SharedWithYou(sources(fixture.server, async () => ({ permission: true, shared: [] })))
    const opened = await shared.open(entry(list, 'list', 'Garden tasks'))
    expect(opened.kind).toBe('list')
    if (opened.kind !== 'list') return
    expect(opened.title).toBe('Garden tasks')
    expect(opened.todos.map(todo => [todo.name, todo.done])).toEqual([
      ['Dig over bed 2', true],
      ['Fix the rain barrel tap', false],
      ['Order seed potatoes', false],
      ['Plant the garlic', false],
    ])
    expect(opened.todos.find(todo => todo.name === 'Plant the garlic')?.due).toBeDefined()
  })

  it('says no longer shared when the thing is gone or the visit is refused, and reads the list again', async () => {
    const fixture = garden()
    const read = vi.fn(async () => ({ permission: true, shared: [] }))
    const shared = new SharedWithYou(sources(fixture.server, read))
    await expect(shared.open(entry(`${BASE}/p/${PERSONA}/r/gone`, 'page'))).rejects.toBeInstanceOf(NoLongerShared)
    await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(1))
    const refused = new SharedWithYou(sources(fixture.server, read, {
      visitOf: () => visiting(async () => {
        throw new OAuthError('access_denied', 'The person turned it off')
      }),
    }))
    await expect(refused.open(entry(fixture.deck, 'deck'))).rejects.toBeInstanceOf(NoLongerShared)
    const offline = new SharedWithYou(sources(fixture.server, read, {
      visitOf: () => visiting(async () => {
        throw new TypeError('Failed to fetch')
      }),
    }))
    await expect(offline.open(entry(fixture.deck, 'deck'))).rejects.not.toBeInstanceOf(NoLongerShared)
  })
})

describe('pictures', () => {
  it('reads a picture of the same storage once, refuses any other address, and drops them on forget()', async () => {
    const fixture = garden()
    const asked: string[] = []
    const shared = new SharedWithYou(sources(fixture.server, async () => ({ permission: true, shared: [] }), { visitOf: () => visiting(async (input, init) => {
      asked.push(String(input))
      // The browser would keep it in its own cache, also after Disconnect.
      expect(init?.cache).toBe('no-store')
      return fixture.server.fetch(input, init)
    }) }))
    const created = vi.spyOn(URL, 'createObjectURL').mockImplementation(() => 'blob:shed')
    const revoked = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
    const shownFrom: SharedEntry = { key: 'p', storage: STORAGE, kind: 'page' }
    expect(await shared.picture(shownFrom, fixture.shed)).toBe('blob:shed')
    expect(await shared.picture(shownFrom, fixture.shed)).toBe('blob:shed')
    expect(created).toHaveBeenCalledTimes(1)
    await expect(shared.picture(shownFrom, 'https://elsewhere.example/p/x/r/shed')).rejects.toThrow(TypeError)
    await expect(shared.picture(shownFrom, `${BASE}/p/someone-else/r/1`)).rejects.toThrow(TypeError)
    await expect(shared.picture(shownFrom, `${BASE}/p/${PERSONA}/r/gone`)).rejects.toBeInstanceOf(NoLongerShared)
    // `..` is resolved before the check, as the browser would resolve it.
    await expect(shared.picture(shownFrom, `${BASE}/p/${PERSONA}/r/../../other/r/1`)).rejects.toThrow(TypeError)
    await expect(shared.picture(shownFrom, `${BASE}/p/${PERSONA}/r/%2e%2e/%2e%2e/other/r/1`)).rejects.toThrow(TypeError)
    await expect(shared.picture(shownFrom, 'not an address')).rejects.toThrow(TypeError)
    expect(asked).toEqual([fixture.shed, `${BASE}/p/${PERSONA}/r/gone`])
    shared.forget()
    await vi.waitFor(() => expect(revoked).toHaveBeenCalledWith('blob:shed'))
    created.mockRestore()
    revoked.mockRestore()
  })
})

describe('forget() and what still runs', () => {
  const one: SharedWithMe = { permission: true, shared: [{ storage: STORAGE, things: [{ scope: 'item', item: 'x', kinds: [`${DOCS}Document`], title: 'Private plan' }] }] }

  it('reads afresh when start() follows forget() while the first read still runs', async () => {
    vi.useFakeTimers()
    const { server } = garden()
    const answers: ((value: SharedWithMe) => void)[] = []
    const shared = new SharedWithYou(sources(server, () => new Promise(resolve => answers.push(resolve))))
    shared.start()
    await vi.advanceTimersByTimeAsync(0)
    shared.forget()
    shared.start()
    await vi.advanceTimersByTimeAsync(0)
    expect(answers).toHaveLength(2)
    answers.forEach(answer => answer(one))
    await vi.advanceTimersByTimeAsync(0)
    expect(shared.state.list.state).toBe('ready')
    shared.forget()
  })

  it('does not read the list again for an open that is refused after forget()', async () => {
    const { server } = garden()
    let refuse!: () => void
    const read = vi.fn(async () => one)
    const shared = new SharedWithYou(sources(server, read, { visitOf: () => visiting(() => new Promise<Response>((_, no) => {
      refuse = () => no(new LwsError({ status: 404 }))
    })) }))
    await shared.refresh()
    const opening = shared.open({ key: `${BASE}/p/${PERSONA}/r/a`, storage: STORAGE, kind: 'page' })
    await vi.waitFor(() => expect(refuse).toBeDefined())
    shared.forget()
    refuse()
    await expect(opening).rejects.toBeInstanceOf(NoLongerShared)
    await new Promise(resolve => setTimeout(resolve, 5))
    expect(read).toHaveBeenCalledTimes(1)
    expect(shared.state.list).toEqual({ state: 'loading' })
  })

  it('makes no object URL for a picture that arrives after forget(), and reads one picture asked twice at once once', async () => {
    const fixture = garden()
    let go!: () => void
    let urls = 0
    const created = vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:${++urls}`)
    const revoked = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
    const slow = new SharedWithYou(sources(fixture.server, async () => one, { visitOf: () => visiting(async (input, init) => {
      await new Promise<void>(resolve => go = resolve)
      return fixture.server.fetch(input, init)
    }) }))
    const shownFrom: SharedEntry = { key: 'p', storage: STORAGE, kind: 'page' }
    const late = slow.picture(shownFrom, fixture.shed)
    await vi.waitFor(() => expect(go).toBeDefined())
    slow.forget()
    go()
    await expect(late).rejects.toBeInstanceOf(NoLongerShared)
    expect(created).not.toHaveBeenCalled()

    let reads = 0
    const twice = new SharedWithYou(sources(fixture.server, async () => one, { visitOf: () => visiting(async (input, init) => {
      reads++
      return fixture.server.fetch(input, init)
    }) }))
    expect(await Promise.all([twice.picture(shownFrom, fixture.shed), twice.picture(shownFrom, fixture.shed)])).toEqual(['blob:1', 'blob:1'])
    expect(reads).toBe(1)
    twice.forget()
    await vi.waitFor(() => expect(revoked).toHaveBeenCalledWith('blob:1'))
    created.mockRestore()
    revoked.mockRestore()
  })
})

describe('visits', () => {
  it('asks for one visit per storage for pages, decks, lists and pictures, and a new one after forget()', async () => {
    const fixture = garden()
    const visitOf = vi.fn(() => visiting(fixture.server.fetch))
    const shared = new SharedWithYou(sources(fixture.server, async () => ({ permission: true, shared: [] }), { visitOf }))
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => 'blob:shed')
    const list = fixture.server.resources.get(fixture.todos[0]!)!.parent!
    await shared.open({ key: fixture.deck, storage: STORAGE, kind: 'deck' })
    await shared.open({ key: list, storage: STORAGE, kind: 'list' })
    await shared.picture({ key: fixture.plan, storage: STORAGE, kind: 'page' }, fixture.shed)
    await shared.open({ key: fixture.plan, storage: STORAGE, kind: 'page' })
    expect(visitOf).toHaveBeenCalledTimes(1)
    await shared.open({ key: fixture.deck, storage: 'http://hypersona.test/p/other/storage', kind: 'deck' })
    expect(visitOf).toHaveBeenCalledTimes(2)
    shared.forget()
    await shared.open({ key: fixture.deck, storage: STORAGE, kind: 'deck' })
    expect(visitOf).toHaveBeenCalledTimes(3)
    vi.restoreAllMocks()
  })
})

describe('a collection shared whole', () => {
  it('is a list when it holds to-dos or nothing yet, and is left out when it holds only other things', async () => {
    const fixture = garden()
    const list = fixture.server.resources.get(fixture.todos[0]!)!.parent!
    const pages = fixture.server.resources.get(fixture.plan)!.parent!
    const empty = fixture.server.folder(fixture.server.root, 'New list')
    const shared = new SharedWithYou(sources(fixture.server, async () => ({ permission: true, shared: [{ storage: STORAGE, from: { handle: 'anna' }, things: [
      { scope: 'collection', collection: list, title: 'Garden tasks' },
      { scope: 'collection', collection: pages, title: 'Garden' },
      { scope: 'collection', collection: empty },
      { scope: 'collection', collection: `${BASE}/p/${PERSONA}/r/gone` },
    ] }] })))
    await shared.refresh()
    expect(shared.entries.map(entry => [entry.key, entry.kind])).toEqual([[list, 'list'], [empty, 'list']])

    // An empty folder is not kept as a list: once pages come into it, it is left out.
    fixture.server.file(empty, '# Notes', 'text/markdown')
    await shared.refresh()
    expect(shared.entries.map(entry => [entry.key, entry.kind])).toEqual([[list, 'list']])
  })

  it('decides from the listing alone for pictures and for members that name the to-do class', async () => {
    const fixture = garden()
    const png = new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' })
    const pictures = fixture.server.folder(fixture.server.root, 'Pictures')
    for (let i = 0; i < 12; i++) fixture.server.resources.get(fixture.server.file(pictures, png, 'image/png'))!.classes = ['https://hypersona.org/ns/docs#SlideImage', 'https://hypersona.org/ns/files#Image']
    const named = fixture.server.folder(fixture.server.root, 'Named')
    fixture.server.resources.get(fixture.server.file(named, '{}', 'application/ld+json'))!.classes = ['https://schema.org/Action']
    // Data with a class of its own that is not a to-do is not read either.
    const notes = fixture.server.folder(fixture.server.root, 'Notes')
    fixture.server.resources.get(fixture.server.file(notes, '{}', 'application/ld+json'))!.classes = ['https://hypersona.org/ns/notes#Note']
    const asked: string[] = []
    const shared = new SharedWithYou(sources(fixture.server, async () => ({ permission: true, shared: [{ storage: STORAGE, things: [
      { scope: 'collection', collection: pictures },
      { scope: 'collection', collection: named },
      { scope: 'collection', collection: notes },
    ] }] }), { visitOf: () => visiting(async (input, init) => {
      asked.push(`${init?.method ?? 'GET'} ${String(input instanceof Request ? input.url : input)}`)
      return fixture.server.fetch(input, init)
    }) }))
    await shared.refresh()
    expect(shared.entries.map(entry => [entry.key, entry.kind])).toEqual([[named, 'list']])
    expect(asked.filter(line => !line.includes(pictures) && !line.includes(named) && !line.includes(notes))).toEqual([])
    expect(asked.filter(line => line.startsWith('GET'))).toHaveLength(3)
  })

  it('asks nothing more of the other storage after forget() during the list read', async () => {
    const fixture = garden()
    const list = fixture.server.resources.get(fixture.todos[0]!)!.parent!
    let answer!: (value: SharedWithMe) => void
    const visitOf = vi.fn(() => visiting(fixture.server.fetch))
    const shared = new SharedWithYou(sources(fixture.server, () => new Promise(resolve => answer = resolve), { visitOf }))
    const reading = shared.refresh()
    await vi.waitFor(() => expect(answer).toBeDefined())
    shared.forget()
    answer({ permission: true, shared: [{ storage: STORAGE, things: [{ scope: 'collection', collection: list }] }] })
    await reading
    expect(visitOf).not.toHaveBeenCalled()
    expect(shared.state.list).toEqual({ state: 'loading' })
  })
})

describe('when Hypersona does not answer', () => {
  it('keeps the list when the metadata answers 503, and says so once Folio\'s own access has ended', async () => {
    const { server } = garden()
    let busy = false
    const one: SharedWithMe = { permission: true, shared: [{ storage: STORAGE, things: [{ scope: 'item', item: 'x', kinds: [`${DOCS}Document`] }] }] }
    const shared = sharedWithYou({ issuer: BASE } as Config, { token: () => 't', fresh: async () => 't', visit: () => ({ token: () => 't', fresh: async () => 't' }) } as unknown as OAuthSession, { id: PERSONA } as Persona, (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input instanceof Request ? input.url : input)
      if (url.includes('.well-known')) return busy ? new Response('', { status: 503 }) : new Response(JSON.stringify({ shared_with_me_supported: true }))
      if (url.endsWith('/shared-with-me')) return new Response(JSON.stringify(one), { headers: { 'Content-Type': 'application/json' } })
      return server.fetch(input, init)
    }) as typeof fetch)
    await shared.refresh()
    expect(shared.state.list.state).toBe('ready')
    busy = true
    await shared.refresh()
    expect(shared.state.list).toEqual({ state: 'failed', entries: [{ key: 'x', storage: STORAGE, kind: 'page' }] })

    let ended = false
    const grant = new SharedWithYou(sources(server, async () => {
      if (ended) throw new OAuthError('invalid_grant', 'ended')
      return one
    }))
    await grant.refresh()
    ended = true
    await grant.refresh()
    expect(grant.state.list).toEqual({ state: 'lost' })

    // The same when only the visit of the other storage says it.
    const visit = new SharedWithYou(sources(server, async () => one, { visitOf: () => visiting(async () => {
      throw new OAuthError('invalid_grant', 'ended')
    }) }))
    await visit.refresh()
    await expect(visit.open({ key: 'x', storage: STORAGE, kind: 'page' })).rejects.toBeInstanceOf(LostAccess)
    expect(visit.state.list).toEqual({ state: 'lost' })
  })
})
