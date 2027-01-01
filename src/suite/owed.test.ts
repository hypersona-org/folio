import { createClient } from '@hypersona-org/sdk'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { markdownOf } from '@/docs/frontmatter'
import { leftKey } from '@/docs/left'
import { garden } from '@/docs/test/garden'
import { BASE, PERSONA } from '@/docs/test/stand-in'
import { MemoryStore, Network } from '@/test/server'
import { heldKey } from './held'
import { Owed } from './owed'
import type { FolioPartId } from './parts'

const leaderElection = { requestLeadership: async () => true, releaseLeadership: () => undefined, isLeader: () => true, onLeadershipChange: () => () => undefined }

/** Folio opened on `part`, after a to-do, a page and a deck were deleted in the parts they are in. */
function left(part: FolioPartId, until = Date.now(), network: (call: Parameters<typeof fetch>) => Promise<unknown> | undefined = () => undefined) {
  const { server, plan, todos, deck } = garden()
  const names = { tasks: todos[0]!, docs: plan, slides: deck }
  for (const [where, name] of Object.entries(names)) window.localStorage.setItem(heldKey(where as 'tasks', PERSONA), JSON.stringify({ [name]: until }))
  const request: typeof fetch = async (...call) => {
    await network(call)
    return server.fetch(...call)
  }
  const sync = { store: new MemoryStore(), outbox: new MemoryStore(), leaderElection, onlineDetector: new Network(), broadcast: false } as never
  const owed = new Owed(createClient({ base: BASE, persona: PERSONA, fetch: request }), PERSONA, part, { fetch: request, sync })
  const there = () => Object.entries(names).filter(([, name]) => server.resources.has(name)).map(([where]) => where)
  const noted = () => Object.keys(names).filter(where => window.localStorage.getItem(heldKey(where as 'tasks', PERSONA)) !== null)
  return { owed, there, noted, names, server }
}

let open: Owed | undefined
beforeEach(() => window.localStorage.clear())
afterEach(() => {
  open?.close()
  vi.restoreAllMocks()
})

describe('deletes that another part of Folio left', () => {
  it.each([['memories', []], ['tasks', ['tasks']], ['docs', ['docs']], ['slides', ['slides']]] as const)('are sent before a disconnect in %s, also while Undo still shows elsewhere', async (part, own) => {
    const { owed, there, noted } = left(part, Date.now() + 6000)
    open = owed
    await owed.finish()
    // The part on screen finishes its own.
    expect(there()).toEqual(own)
    expect(noted()).toEqual(own)
    expect(owed.finish()).toBeUndefined()
  })

  it('are finished once no tab offers Undo any more, and not when the thing was brought back', async () => {
    const { owed, there, noted } = left('memories', Date.now() - 1500)
    open = owed
    owed.start()
    await new Promise(resolve => setTimeout(resolve, 200))
    expect(there()).toEqual(['tasks', 'docs', 'slides'])
    window.localStorage.removeItem(heldKey('docs', PERSONA))
    await vi.waitFor(() => expect(there()).toEqual(['docs']), { timeout: 4000 })
    await vi.waitFor(() => expect(noted()).toEqual([]))
  })

  it('stay noted for the next visit when they could not be read', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const { owed, there, noted } = left('memories', 0, () => Promise.reject(new TypeError('no network')))
    open = owed
    await owed.finish()
    expect(there()).toHaveLength(3)
    expect(noted()).toHaveLength(3)
  })

  it('are left alone once Folio is closed', async () => {
    const { owed, there, noted } = left('memories', 0)
    owed.start()
    owed.close()
    await new Promise(resolve => setTimeout(resolve, 100))
    expect(there()).toHaveLength(3)
    expect(noted()).toHaveLength(3)
  })
})

describe('the last words of a page that only a note has', () => {
  it.each(['tasks', 'home'] as const)('are stored a little after Folio opens on %s', async (part) => {
    const { owed, names, server } = left(part)
    window.localStorage.clear()
    open = owed
    const text = markdownOf(server.body(names.docs))
    window.localStorage.setItem(leftKey(PERSONA), JSON.stringify({ [names.docs]: { from: [text], mine: `${text}\nBuy rope.\n` } }))
    owed.start()
    await vi.waitFor(() => expect(server.body(names.docs)).toContain('Buy rope.'), { timeout: 4000 })
    await vi.waitFor(() => expect(window.localStorage.getItem(leftKey(PERSONA))).toBeNull())
  })
})
