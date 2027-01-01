import type { Client } from '@hypersona-org/sdk'
import { createClient } from '@hypersona-org/sdk'
import type { Row } from '@hypersona-org/sdk/sync'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { garden } from '@/docs/test/garden'
import { BASE, PERSONA } from '@/docs/test/stand-in'
import { markdownOf } from '@/docs/frontmatter'
import { documentKind } from '@/docs/pages'
import { DECK, HOME as DOCS_HOME, PAGE } from '@/docs/vocab'
import type { Words } from '@/docs/left'
import { leftKey } from '@/docs/left'
import { statusShape } from '@/generated/status'
import { suggestionShape } from '@/generated/suggestion'
import { todoShape } from '@/generated/todo'
import { HOME as MEMORIES_HOME, MEMORY, openMemories } from '@/memories/memory'
import { DECK_FOLDER } from '@/slides/access'
import { deckKind } from '@/slides/decks'
import { browserLocks } from '@/test/locks'
import { MemoryStore, Network } from '@/test/server'
import { COPIES, Device } from './device'
import { openFileSync } from './copies'
import type { Leaving } from './last'
import { sendLast } from './last'
import { storeOf } from './owed'
import type { Tabs } from './tabs'

const leaderElection = { requestLeadership: async () => true, releaseLeadership: () => undefined, isLeader: () => true, onLeadershipChange: () => () => undefined }
type Data = Record<string, unknown>
type Copy = ReturnType<(typeof COPIES)[number]['open']>

let world: ReturnType<typeof garden> & { memory: string }
let network: Network
let options: Record<string, unknown>
let device: Device
let client: Client
let refuse: boolean
const kept = new Map<string, string>()
const remember = { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value), removeItem: (key: string) => void kept.delete(key) }
const clientOf = (persona: string) => createClient({
  base: BASE,
  persona,
  // The store retries what fails on the way, so a refusal is one that Hypersona means.
  fetch: async (input, init) => refuse && !['GET', 'HEAD', undefined].includes(init?.method) && !String(input).endsWith('/types/search')
    ? new Response('{"status":403}', { status: 403, headers: { 'Content-Type': 'application/problem+json' } })
    : world.server.fetch(input, init),
})

beforeEach(() => {
  const made = garden()
  const memories = made.server.folder(made.server.root, MEMORIES_HOME)
  world = { ...made, memory: made.server.file(memories, 'Eats no meat on Mondays.', 'text/markdown', [MEMORY]) }
  network = new Network()
  refuse = false
  kept.clear()
  options = { store: new MemoryStore(), outbox: new MemoryStore(), leaderElection, onlineDetector: network, broadcast: false, live: false, refreshEvery: 0 }
  device = new Device(remember, options)
  client = clientOf(PERSONA)
  device.opened(PERSONA, 'Personal')
})
afterEach(() => {
  vi.restoreAllMocks()
  network.online = true
})

/** The copy as the part itself opens it: its files have their details there. */
function openAsPart(iri: string, on: Client): Copy {
  if (iri === PAGE) return openFileSync(on, documentKind, { ...options, container: DOCS_HOME, folders: true } as never) as Copy
  if (iri === DECK) return openFileSync(on, deckKind, { ...options, container: DECK_FOLDER } as never) as Copy
  if (iri === MEMORY) return openMemories(on, options) as Copy
  return COPIES.find(copy => copy.iri === iri)!.open(on, options)
}
const rowsOf = (synced: Copy) => synced.rows.toArray as Row<unknown>[]

/** Opens the copy of a part, as that part does, changes something without a network, and closes it again. */
async function changed(iri: string, change: (synced: Copy) => unknown, on = client) {
  const online = network.online
  network.online = true
  const synced = openAsPart(iri, on)
  await synced.ready.catch(() => undefined)
  // The SDK keeps a copy of what it read on the device a fifth of a second later.
  await new Promise(resolve => setTimeout(resolve, 250))
  network.online = false
  change(synced)
  await synced.flush()
  await new Promise(resolve => setTimeout(resolve, 20))
  synced.close()
  network.online = online
}
const rename = (was: string, patch: Data) => (synced: Copy) => {
  const row = rowsOf(synced).find(each => JSON.stringify(each.data).includes(was))
  if (row === undefined) throw new Error(`Nothing holds "${was}"`)
  synced.update(row.key, patch as never)
}

const alone = { ask: async () => ({ unsent: [], silent: 0 }) } as unknown as Tabs
const leaving = (over: Partial<Leaving> = {}): Leaving => ({
  client, device, tabs: alone, finish: async () => undefined, connected: true, fetch: world.server.fetch, remember, sync: options, ...over,
})
const said = async (over: Partial<Leaving> = {}) => (await sendLast(leaving(over))).unsent.map(({ name, what, refused, part }) => ({ name, what, part, ...(refused ? { refused } : {}) }))

const CASES = [
  ['a page', PAGE, 'docs', rename('Shed checklist', { body: '# Shed checklist\n\n- [ ] Measure the roof twice\n- [ ] Buy nails\n' }), { name: 'Shed checklist', what: '2 lines changed' }, () => [...world.server.resources.values()].some(each => String(each.body).includes('Buy nails'))],
  ['a deck', DECK, 'slides', rename('Home renovation', { body: '# Home renovation budget, in euro\n' }), { name: 'Home renovation budget', what: 'Slide 1 changed' }, () => world.server.body(world.otherDeck).includes('in euro')],
  ['a to-do', todoShape.iri, 'tasks', rename('Plant the garlic', { due: '2027-04-01T00:00:00.000Z' }), { name: 'Plant the garlic', what: 'New day' }, () => world.server.body(world.todos[1]!).includes('2027-04-01')],
  ['a memory', MEMORY, 'memories', rename('Eats no meat', { body: 'Eats no meat on Fridays.' }), { name: 'Eats no meat on Fridays.', what: 'Changed' }, () => world.server.body(world.memory).includes('Fridays')],
] as const

describe('a change in a part that is not open', () => {
  it.each(CASES)('is sent before a disconnect: %s', async (_, iri, __, change, ___, stored) => {
    await changed(iri, change)
    expect(stored()).toBe(false)
    expect(await said()).toEqual([])
    expect(stored()).toBe(true)
  })

  it.each(CASES)('is named without a network, and stays on the device: %s', async (_, iri, part, change, says) => {
    await changed(iri, change)
    network.online = false
    world.server.offline = true
    expect(await said()).toEqual([{ ...says, part }])
    expect(await said()).toEqual([{ ...says, part }])
  })

  it('is named when Hypersona refused it', async () => {
    refuse = true
    await changed(todoShape.iri, rename('Plant the garlic', { name: 'Plant the onions' }))
    expect(await said()).toEqual([{ name: 'Plant the onions', what: 'New name', part: 'tasks', refused: true }])
    // It is refused already the second time, and still counts.
    expect(await said()).toEqual([{ name: 'Plant the onions', what: 'New name', part: 'tasks', refused: true }])
  })

  it('is named without being sent when the connection ended', async () => {
    await changed(todoShape.iri, rename('Plant the garlic', { name: 'Plant the onions' }))
    expect(await said({ connected: false })).toEqual([{ name: 'Plant the onions', what: 'New name', part: 'tasks' }])
    expect(world.server.body(world.todos[1]!)).toContain('garlic')
  })
})

describe('the words', () => {
  const words = async (iri: string, change: (synced: Copy) => unknown) => {
    await changed(iri, change)
    network.online = false
    return (await said()).map(each => `${each.name}: ${each.what}`)
  }
  const keyOf = (synced: Copy, was: string) => rowsOf(synced).find(each => JSON.stringify(each.data).includes(was))!.key

  it.each([
    ['done', rename('Plant the garlic', { actionStatus: 'CompletedActionStatus' }), 'Plant the garlic: Done'],
    ['to do again', rename('Dig over', { actionStatus: 'PotentialActionStatus' }), 'Dig over bed 2: To do again'],
    ['without a day', rename('Plant the garlic', { due: undefined }), 'Plant the garlic: No day'],
    ['with other words', rename('Plant the garlic', { due: undefined, name: 'Garlic' }), 'Garlic: Changed'],
    ['deleted', (synced: Copy) => synced.remove(keyOf(synced, 'Plant the garlic')), 'Plant the garlic: Deleted'],
    ['new', (synced: Copy) => synced.insert({ name: 'Buy bread', actionStatus: 'PotentialActionStatus', dateCreated: '2026-12-31T10:00:00.000Z' }), 'Buy bread: New to-do'],
  ])('of a to-do that is %s', async (_, change, line) => {
    expect(await words(todoShape.iri, change)).toEqual([line])
  })

  it.each([
    ['a slide more', 'New slide', '# Home renovation budget\n\n---\n\n# Costs\n', '# Home renovation budget\n'],
    ['other slides', '2 slides changed', '# Home budget\n\n---\n\n# Costs now\n', '# Home renovation budget\n\n---\n\n# Costs\n'],
    ['a slide less', 'Slide deleted', '# Home renovation budget\n', '# Home renovation budget\n\n---\n\n# Costs\n'],
  ])('of a deck with %s', async (_, what, body, before) => {
    world.server.change(world.otherDeck, { body: before })
    expect(await words(DECK, rename('Home renovation', { body }))).toEqual([`Home renovation budget: ${what}`])
  })

  it('of a page with one line or only its name changed, a new page and a new folder', async () => {
    expect(await words(PAGE, (synced) => {
      rename('Shed checklist', { title: 'The shed' })(synced)
      rename('three beds instead', { body: 'Four beds.' })(synced)
      synced.insert({ title: 'Seeds', body: '', mentions: [] })
      synced.addFolder('Recipes')
    })).toEqual(expect.arrayContaining(['The shed: New name', 'Seeds: New page', 'Recipes: New folder', expect.stringMatching(/^Garden plan for spring: \d lines changed$/)]))
  })

  it('of a suggestion and a status', async () => {
    await changed(suggestionShape.iri, synced => synced.remove(rowsOf(synced)[0]!.key))
    await changed(statusShape.iri, synced => synced.insert({ name: 'Waiting', category: 'InProgress' }))
    network.online = false
    expect((await said()).map(each => `${each.name}: ${each.what}`)).toEqual(expect.arrayContaining(['A suggestion: Deleted']))
  })
})

describe('the last words of a page that only a note has', () => {
  const body = () => world.server.body(world.plan)
  const text = () => markdownOf(body())
  const note = (words: Partial<Words> = {}, page = world.plan, persona = PERSONA) =>
    remember.setItem(leftKey(persona), JSON.stringify({ [page]: { from: [text()], mine: `${text()}\nBuy rope.\n`, ...words } }))
  const named = { name: 'Garden plan for spring', what: '1 line changed', part: 'docs' }

  it('are stored before a disconnect, and the note goes', async () => {
    await changed(PAGE, () => undefined)
    note()
    expect(await said()).toEqual([])
    expect(body()).toContain('Buy rope.')
    expect(kept.has(leftKey(PERSONA))).toBe(false)
  })

  it('are stored when this device has no copy of the page yet', async () => {
    note()
    expect(await said({ connected: false })).toEqual([{ ...named, name: 'A page' }])
    expect(await said()).toEqual([])
    expect(body()).toContain('Buy rope.')
  })

  it('are not asked about again when the device sent them itself and the page moved on', async () => {
    const before = text()
    await changed(PAGE, rename('three beds', { body: `${body()}\nBuy rope.\n` }))
    note({ from: [before], mine: `${before}\nBuy rope.\n` })
    expect(await said()).toEqual([])
    expect(body()).toContain('Buy rope.')
    expect(kept.has(leftKey(PERSONA))).toBe(false)
    world.server.change(world.plan, { body: body().replace('Buy rope.', 'Buy string and nails.') })
    expect(await said()).toEqual([])
  })

  it('of a page made just before are stored once when two parts of this page do it at the same time', async () => {
    // As in a browser, one copy takes over what the closed tab left, and the other does not have it.
    vi.spyOn(navigator, 'locks', 'get').mockReturnValue(browserLocks())
    delete options.leaderElection
    let made = ''
    await changed(PAGE, (pages) => {
      made = pages.insert({ body: '' } as never).key
      for (const title of ['S', 'Sho', 'Shopp', 'Shopping']) pages.update(made, { body: `---\ntitle: "${title}"\n---\n`, title } as never)
    })
    note({ from: [''], mine: 'Rope and nails\n' }, made)
    // A server at some distance: the two overlap.
    const far = createClient({ base: BASE, persona: PERSONA, fetch: async (...call) => {
      await new Promise(resolve => setTimeout(resolve, 15))
      return world.server.fetch(...call)
    } })
    const first = storeOf('docs', far, { fetch: world.server.fetch, remember, sync: options as never }).then(async (store) => {
      await store.ready
      await store.putBack!()
      store.close()
    })
    await new Promise(resolve => setTimeout(resolve, 250))
    expect(await said({ client: far })).toEqual([])
    await first
    const pages = [...world.server.resources.values()].map(each => String(each.body)).filter(each => each.includes('Rope and nails'))
    expect(pages).toEqual(['---\ntitle: "Shopping"\n---\nRope and nails\n'])
    expect(kept.has(leftKey(PERSONA))).toBe(false)
  })

  it('tick off the to-do of their line too', async () => {
    const todo = world.todos[1]!
    const before = `${text()}\n- [ ] [Plant the garlic](${todo})\n`
    world.server.change(world.plan, { body: before })
    await changed(PAGE, () => undefined)
    note({ from: [before], mine: before.replace('- [ ] [Plant', '- [x] [Plant') })
    expect(await said()).toEqual([])
    expect(body()).toContain('- [x] [Plant')
    expect(world.server.body(todo)).toContain('"CompletedActionStatus"')
  })

  it('name the to-do of their line without the marks of bold', async () => {
    const todo = world.todos[1]!
    const before = `${text()}\n- [ ] [Plant the **garlic**](${todo})\n`
    world.server.change(world.plan, { body: before })
    await changed(PAGE, () => undefined)
    note({ from: [before], mine: before.replace('garlic**]', 'garlic** today]') })
    expect(await said()).toEqual([])
    expect(body()).toContain('[Plant the **garlic** today]')
    expect(JSON.parse(world.server.body(todo)).name).toBe('Plant the garlic today')
  })

  it('are named without a network, and when the page changed in another app since', async () => {
    await changed(PAGE, () => undefined)
    note()
    expect(await said({ connected: false })).toEqual([named])
    note({ from: ['What it said long ago.'], mine: 'What it said long ago.\n\nBuy rope.' })
    // Trying again would not help either.
    expect((await sendLast(leaving())).unsent).toMatchObject([{ ...named, stays: true }])
    expect(body()).not.toContain('Buy rope.')
  })

  it('are named in another persona', async () => {
    await changed(PAGE, () => undefined)
    note()
    const { unsent } = await sendLast(leaving({ client: clientOf('persona-work') }))
    expect(unsent).toMatchObject([{ persona: PERSONA, name: 'Garden plan for spring', refused: false }])
  })

  it('are named of a page that was never stored, and not of one that is gone or has them', async () => {
    await changed(PAGE, () => undefined)
    note({ from: [''], mine: '# Shopping\n\nRope' }, 'a-key-of-this-device')
    expect(await said()).toEqual([{ name: 'Shopping', what: 'New page', part: 'docs' }])
    note({}, `${BASE}/p/${PERSONA}/r/gone`)
    expect(await said()).toEqual([])
    note({ mine: text() })
    expect(await said()).toEqual([])
    note({ unsaved: true, from: [] })
    expect(await said()).toEqual([])
  })
})

describe('what is not on this screen', () => {
  it('counts in every persona that Folio opened here', async () => {
    await changed(todoShape.iri, rename('Plant the garlic', { name: 'Plant the onions' }))
    device.opened('persona-work', 'Work')
    const { unsent } = await sendLast(leaving({ client: clientOf('persona-work') }))
    expect(unsent).toMatchObject([{ persona: PERSONA, name: 'Plant the onions' }])
    expect(device.nameOf(PERSONA)).toBe('Personal')
    // It waits in the persona it was made in, and nothing of it went out through this one.
    expect(world.server.body(world.todos[1]!)).toContain('garlic')
  })

  it('counts once when another tab says the same, and that tab counts when it says nothing', async () => {
    await changed(todoShape.iri, rename('Plant the garlic', { name: 'Plant the onions' }))
    network.online = false
    const { unsent: mine } = await sendLast(leaving())
    const other = { ...mine[0]!, name: 'Order seed potatoes', id: 'other' }
    const { unsent, silent } = await sendLast(leaving({ tabs: { ask: async () => ({ unsent: [...mine, other], silent: 1 }) } as unknown as Tabs }))
    expect(unsent.map(each => each.name)).toEqual(['Plant the onions', 'Order seed potatoes'])
    expect(silent).toBe(1)
  })

  it('is asked about after a few seconds when Hypersona does not answer', async () => {
    await changed(todoShape.iri, rename('Plant the garlic', { name: 'Plant the onions' }))
    const asked = Date.now()
    const slow = createClient({ base: BASE, persona: PERSONA, fetch: () => new Promise(() => undefined) })
    const { unsent } = await sendLast(leaving({ client: slow }))
    expect(unsent).toMatchObject([{ name: 'Plant the onions', refused: false }])
    expect(Date.now() - asked).toBeLessThan(4000)
  })
})
