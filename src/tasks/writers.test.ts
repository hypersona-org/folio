import { describe, expect, it, vi } from 'vitest'
import type { Todo } from '@/generated/todo'
import type { Item } from '@/notebook'
import { ACCESS_TOKEN } from '@/test/sdk/fake-op'
import { BASE, PERSONA, Server, until } from '@/test/server'
import { Writers, WRITERS_KEY } from './writers'

const CLAUDE = 'https://claude.ai/oauth/mcp-oauth-client-metadata'
const CHATGPT = 'https://chatgpt.com/oauth/client.json'
const OWN = 'https://folio.example/client.json'
const NOON = '2026-12-23T12:00:00.000Z'

/** A to-do as the board has it, stored in the fixture with who wrote it. */
function todo(server: Server, wrote?: { created?: string, modified?: string, at?: string }, data: Partial<Todo> = {}, fresh = false): Item {
  const resource = server.addFromElsewhere(server.op.storage.root, 'Call Anna')
  if (wrote !== undefined) server.writers.set(resource, wrote)
  return { key: resource, fresh, entity: { resource, data: { name: 'Call Anna', actionStatus: 'PotentialActionStatus', dateCreated: NOON, ...data } } }
}

const finished = (endTime?: string): Partial<Todo> => ({ actionStatus: 'CompletedActionStatus', ...(endTime === undefined ? {} : { endTime }) })

function setUp() {
  const server = new Server()
  server.catalog = { [CLAUDE]: 'Claude', [CHATGPT]: 'ChatGPT' }
  const asked = () => server.sent.filter(each => each.startsWith('HEAD')).length
  const authorized: typeof fetch = (input, init) => server.fetch(input, { ...init, headers: { Authorization: `Bearer ${ACCESS_TOKEN}` } })
  const open = () => new Writers({ issuer: BASE, persona: PERSONA, own: OWN, authorized, open: server.fetch, remember: server.remember })
  return { server, asked, open, writers: open() }
}

/** Lets every request that is under way finish. */
const settled = () => new Promise(resolve => setTimeout(resolve, 20))

describe('Who wrote a to-do', () => {
  it('names an app or assistant of the catalog, and nobody for what the person added', async () => {
    const { server, writers } = setUp()
    const claude = todo(server, { created: CLAUDE, modified: OWN })
    const folio = todo(server, { created: OWN, modified: CLAUDE }, {}, true)
    const person = todo(server, {}, {}, true)
    writers.want([claude, folio, person])
    await until(() => writers.words(claude) !== undefined, 'the name')
    await settled()
    expect([claude, folio, person].map(item => writers.words(item))).toEqual(['Added by Claude', undefined, undefined])
  })

  it('never names an app the catalog does not know: it says another app while the to-do is new', async () => {
    const { server, writers } = setUp()
    const unknown = { created: 'https://claude.example/client.json' }
    const arrived = todo(server, unknown, {}, true)
    const older = todo(server, unknown)
    const nobody = todo(server, undefined, {}, true)
    writers.want([arrived, older, nobody])
    await until(() => writers.words(arrived) !== undefined, 'the words')
    await settled()
    expect([arrived, older, nobody].map(item => writers.words(item))).toEqual(['Added by another app', undefined, 'Added by another app'])
  })

  it('says who finished a to-do only when the last change is the one that finished it', async () => {
    const { server, writers } = setUp()
    const byClaude = todo(server, { created: OWN, modified: CLAUDE, at: NOON }, finished('2026-12-23T11:59:30.000Z'))
    const noTime = todo(server, { created: CHATGPT, modified: CLAUDE, at: NOON }, finished())
    // The person finished these; Claude changed something else the next day, or nothing.
    const changedLater = todo(server, { created: OWN, modified: CLAUDE, at: '2026-12-24T12:00:00.000Z' }, finished(NOON))
    const addedByClaude = todo(server, { created: CLAUDE, modified: OWN, at: NOON }, finished(NOON))
    const all = [byClaude, noTime, changedLater, addedByClaude]
    writers.want(all)
    await until(() => writers.words(addedByClaude) !== undefined, 'the names')
    await settled()
    expect(all.map(item => writers.words(item))).toEqual(['Done by Claude', 'Added by ChatGPT', undefined, 'Added by Claude'])
  })

  it('asks again who finished a to-do that was open in between', async () => {
    const { server, writers } = setUp()
    const item = todo(server, { created: OWN, modified: CLAUDE, at: NOON }, finished(NOON))
    writers.want([item])
    await until(() => writers.words(item) === 'Done by Claude', 'Claude')
    const reopened: Item = { ...item, entity: { ...item.entity, data: { ...item.entity.data, actionStatus: 'PotentialActionStatus' } } }
    writers.want([reopened])
    expect(writers.words(reopened)).toBeUndefined()
    server.writers.set(item.key, { created: OWN, modified: CHATGPT, at: NOON })
    writers.want([item])
    await until(() => writers.words(item) === 'Done by ChatGPT', 'ChatGPT')
  })

  it('does not ask about a to-do while its change is not stored yet', async () => {
    const { server, asked, writers } = setUp()
    const item = todo(server, { created: CLAUDE, modified: CLAUDE, at: NOON }, finished(NOON))
    writers.want([{ ...item, pending: true }])
    await settled()
    expect(asked()).toBe(0)
    server.writers.set(item.key, { created: CLAUDE, modified: OWN, at: NOON })
    writers.want([item])
    await until(() => writers.words(item) !== undefined, 'the name')
    expect(writers.words(item)).toBe('Added by Claude')
  })

  it('asks the same thing once while the answer is under way, and keeps the answer to the newest question', async () => {
    const { server, asked, writers } = setUp()
    const item = todo(server, { created: OWN, modified: CLAUDE, at: NOON })
    const done: Item = { ...item, entity: { ...item.entity, data: { ...item.entity.data, ...finished(NOON) } } }
    let first = () => {}
    server.hold = async (_url, init) => {
      if (init.method === 'HEAD' && asked() === 1) await new Promise<void>(resolve => first = resolve)
    }
    writers.want([item])
    writers.want([item])
    expect(asked()).toBe(1)
    writers.want([done])
    await until(() => writers.words(done) === 'Done by Claude', 'the newest answer')
    first()
    await settled()
    expect(writers.words(done)).toBe('Done by Claude')
    expect(asked()).toBe(2)
  })

  it('does not use what the device kept for another persona', async () => {
    const { server, open, writers } = setUp()
    const item = todo(server, { created: CLAUDE })
    writers.want([item])
    await until(() => writers.words(item) !== undefined, 'the name')
    await settled()
    const kept = server.remembered.get(WRITERS_KEY)!
    server.remembered.set(WRITERS_KEY, kept.replace(PERSONA, 'another-persona'))
    expect(open().words(item)).toBeUndefined()
  })

  it('asks once per to-do on a device, a few at a time, and forgets it all on a disconnect', async () => {
    const { server, asked, open, writers } = setUp()
    let under = 0
    let most = 0
    server.hold = async (_url, init) => {
      if (init.method !== 'HEAD') return
      most = Math.max(most, ++under)
      await new Promise(resolve => setTimeout(resolve, 1))
      under -= 1
    }
    const items = Array.from({ length: 12 }, () => todo(server, { created: CLAUDE }))
    writers.want(items)
    await until(() => items.every(item => writers.words(item) === 'Added by Claude'), 'every name')
    await settled()
    expect(most).toBe(4)
    expect(asked()).toBe(12)

    const again = open()
    expect(again.words(items[0]!)).toBe('Added by Claude')
    again.want(items)
    await settled()
    expect(asked()).toBe(12)

    again.forget()
    expect(server.remembered.size).toBe(0)
    expect(open().words(items[0]!)).toBeUndefined()
  })

  it('waits a minute when Hypersona cannot answer, and does not ask twice for what it refuses', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      const { server, asked, writers } = setUp()
      const item = todo(server, { created: CLAUDE })
      server.expired = true
      writers.want([item])
      await settled()
      writers.want([item])
      await settled()
      expect(asked()).toBe(1)
      server.expired = false
      vi.setSystemTime(Date.now() + 61_000)
      writers.want([item])
      await until(() => writers.words(item) === 'Added by Claude', 'the name')

      const gone = todo(server)
      server.op.storage.resources.delete(gone.key)
      writers.want([gone])
      await settled()
      writers.want([gone])
      await settled()
      expect(asked()).toBe(3)
    }
    finally {
      vi.useRealTimers()
    }
  })

  it('starts over when what the device kept cannot be read', () => {
    const { server, open } = setUp()
    server.remembered.set(WRITERS_KEY, '{')
    expect(open().words(todo(server, { created: CLAUDE }))).toBeUndefined()
  })
})
