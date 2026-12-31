import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SharedWithMe } from '@hypersona-org/sdk'
import { LwsError, OAuthError, createClient } from '@hypersona-org/sdk'
import { garden } from '@/docs/test/garden'
import { BASE, PERSONA } from '@/docs/test/stand-in'
import type { SharedEntry, SharedSources } from './withme'
import { NoLongerShared, SharedWithYou, entriesOf, nameOf } from './withme'

// The other person's storage is the stand-in server with the garden fixture (synthetic): Folio reads it as a visitor.
const STORAGE = `${BASE}/p/${PERSONA}/storage`
const DOCS = 'https://shapehub.org/hypersona/docs@1#'
const TODO = 'https://shapehub.org/hypersona/todo@1#Todo'

function sources(server: ReturnType<typeof garden>['server'], list: () => Promise<SharedWithMe>, overrides: Partial<SharedSources> = {}): SharedSources {
  return {
    read: list,
    supported: async () => true,
    clientOf: () => createClient({ base: BASE, persona: PERSONA, fetch: server.fetch }),
    fetchOf: () => server.fetch,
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
        ] },
        { storage: 's2', things: [{ scope: 'item', item: 'old', kinds: ['https://hypersona.org/shapehub/docs/1.0.0#Document'], title: '' }] },
      ],
    })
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
    const ready = new SharedWithYou(sources(server, async () => ({ permission: true, shared: [{ storage: STORAGE, things: [{ scope: 'collection', collection: 'l' }] }] })))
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
      return { permission: true, shared: [{ storage: STORAGE, from: { handle: 'anna' }, things: [{ scope: 'collection', collection: 'l' }] }] }
    }))
    await Promise.all([shared.refresh(), shared.refresh()])
    expect(calls).toBe(1)
    fail = true
    await shared.refresh()
    expect(shared.state.list).toEqual({ state: 'failed', entries: [{ key: 'l', storage: STORAGE, kind: 'list', from: '@anna' }] })
    expect(shared.entries).toHaveLength(1)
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
      clientOf: () => createClient({ base: BASE, persona: PERSONA, fetch: async () => {
        throw new OAuthError('access_denied', 'The person turned it off')
      } }),
    }))
    await expect(refused.open(entry(fixture.deck, 'deck'))).rejects.toBeInstanceOf(NoLongerShared)
    const offline = new SharedWithYou(sources(fixture.server, read, {
      clientOf: () => createClient({ base: BASE, persona: PERSONA, fetch: async () => {
        throw new TypeError('Failed to fetch')
      } }),
    }))
    await expect(offline.open(entry(fixture.deck, 'deck'))).rejects.not.toBeInstanceOf(NoLongerShared)
  })
})

describe('pictures', () => {
  it('reads a picture of the same storage once, refuses any other address, and drops them on forget()', async () => {
    const fixture = garden()
    const fetchOf = vi.fn(() => fixture.server.fetch)
    const shared = new SharedWithYou(sources(fixture.server, async () => ({ permission: true, shared: [] }), { fetchOf }))
    const created = vi.spyOn(URL, 'createObjectURL').mockImplementation(() => 'blob:shed')
    const revoked = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
    const shownFrom: SharedEntry = { key: 'p', storage: STORAGE, kind: 'page' }
    expect(await shared.picture(shownFrom, fixture.shed)).toBe('blob:shed')
    expect(await shared.picture(shownFrom, fixture.shed)).toBe('blob:shed')
    expect(created).toHaveBeenCalledTimes(1)
    await expect(shared.picture(shownFrom, 'https://elsewhere.example/p/x/r/shed')).rejects.toThrow(TypeError)
    await expect(shared.picture(shownFrom, `${BASE}/p/someone-else/r/1`)).rejects.toThrow(TypeError)
    await expect(shared.picture(shownFrom, `${BASE}/p/${PERSONA}/r/gone`)).rejects.toBeInstanceOf(NoLongerShared)
    expect(fetchOf).toHaveBeenCalledTimes(2)
    shared.forget()
    expect(revoked).toHaveBeenCalledWith('blob:shed')
    created.mockRestore()
    revoked.mockRestore()
  })
})
