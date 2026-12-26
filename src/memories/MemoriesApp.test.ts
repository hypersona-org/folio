import type { VueWrapper } from '@vue/test-utils'
import { mount } from '@vue/test-utils'
import type { OAuthSession } from '@hypersona-org/sdk'
import { createClient } from '@hypersona-org/sdk'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { reactive } from 'vue'
import { BASE, PERSONA, StandIn } from '@/docs/test/stand-in'
import type { Config, Persona } from '@/session'
import { PARTS } from '@/suite/parts'
import { SUITE } from '@/suite/suite'
import { MemoryStore, Network, until } from '@/test/server'
import MemoriesApp from './MemoriesApp.vue'
import type { MemoryKind } from './memory'
import { MEMORIES, MEMORY, forgetMemories, kindAddress } from './memory'

let hub: StandIn
let app: VueWrapper | undefined
let forgets: (() => unknown)[]
let refuseWrites: boolean
const suite = { lose: vi.fn(), fail: vi.fn(), allowMemories: vi.fn() }
const leaderElection = { requestLeadership: async () => true, releaseLeadership: () => undefined, isLeader: () => true, onLeadershipChange: () => () => undefined }
/** What this device keeps, for one test. */
const device = () => ({ store: new MemoryStore(), outbox: new MemoryStore(), leaderElection, onlineDetector: new Network(), broadcast: false, live: false, refreshEvery: 0 })
let sync: ReturnType<typeof device>

const TERMS = { kind: 'https://hypersona.org/ns/notes#memoryKind', writer: 'https://schema.org/creator', learned: 'https://schema.org/dateCreated' }

/** A memory as an assistant saves it over MCP: a Markdown file, with its details in the metadata. */
function remembered(text: string, details: { kind?: MemoryKind, writer?: string, learned?: string } = {}, shape = MEMORY): string {
  const iri = hub.file(undefined, text, 'text/markdown', [shape])
  hub.meta(iri, [
    `<${iri}> <http://purl.org/dc/terms/conformsTo> <${shape}> .`,
    ...(details.kind === undefined ? [] : [`<${iri}> <${TERMS.kind}> <${kindAddress(details.kind)}> .`]),
    ...(details.writer === undefined ? [] : [`<${iri}> <${TERMS.writer}> "${details.writer}" .`]),
    ...(details.learned === undefined ? [] : [`<${iri}> <${TERMS.learned}> "${details.learned}"^^<http://www.w3.org/2001/XMLSchema#dateTime> .`]),
  ].join('\n'))
  return iri
}

const client = () => createClient({ base: BASE, persona: PERSONA, fetch: (input, init) => (['POST', 'PUT'].includes(init?.method ?? 'GET') && refuseWrites ? Promise.resolve(new Response(JSON.stringify({ status: 403, detail: 'Folio may only read this.' }), { status: 403, headers: { 'Content-Type': 'application/problem+json' } })) : hub.fetch(input, init)) })

async function open(phase = '.mem-tabs, .mem-empty'): Promise<VueWrapper> {
  const config: Config = { issuer: BASE, part: 'memories', parts: { docs: 'http://docs.test/docs' } }
  const persona: Persona = { id: PERSONA, name: 'Personal', storage: `${BASE}/p/${PERSONA}/storage` }
  const session = { token: () => 'synthetic' } as unknown as OAuthSession
  const shared = reactive({ config, session, persona, part: PARTS.memories, lost: false, busy: false, connect: vi.fn(), another: vi.fn(), manage: vi.fn(), disconnect: vi.fn(), ...suite, onDisconnect: (forget: () => unknown) => forgets.push(forget) })
  app = mount(MemoriesApp, { props: { config, session, client: client(), persona, sync }, global: { provide: { [SUITE as symbol]: shared } }, attachTo: document.body })
  await until(() => app!.find(phase).exists(), phase)
  return app
}

const button = (within: VueWrapper, text: string) => within.findAll('.mem button, .mem-toast button').find(each => each.text() === text)!
const texts = (within: VueWrapper) => within.findAll('.mem-text').map(each => each.text())
/** Whether this device keeps the memory's text, in its copy or in the changes still waiting. */
const onDevice = () => [...sync.store.values.values(), ...sync.outbox.values.values()].some(value => value.includes('Likes short answers.'))
const stored = () => [...hub.resources.entries()].filter(([, each]) => each.kind === 'file').map(([, each]) => String(each.body))

beforeEach(() => {
  hub = new StandIn()
  sync = device()
  forgets = []
  refuseWrites = false
  Object.values(suite).forEach(each => each.mockReset())
})
afterEach(() => {
  app?.unmount()
  app = undefined
})

describe('the memories', () => {
  it('shows what assistants wrote, by kind, the newest first, with who wrote it and when', async () => {
    const year = new Date().getFullYear()
    remembered('Lives in Ghent.', { kind: 'Fact', writer: 'claude', learned: `${year}-01-14T12:00:00Z` })
    remembered('No meetings on Wednesday.', { kind: 'Preference', writer: 'you', learned: `${year}-01-01T12:00:00Z` })
    remembered('Likes short answers.', { kind: 'Preference', writer: 'chatgpt', learned: `${year}-01-09T12:00:00Z` })
    remembered('Saved long ago.', {}, 'https://hypersona.org/shapehub/notes/1.0.0#Memory')
    const page = await open()
    expect(page.findAll('.mem-group h2').map(each => each.text())).toEqual(['Preferences', 'Facts', 'Other'])
    expect(texts(page)).toEqual(['Likes short answers.', 'No meetings on Wednesday.', 'Lives in Ghent.', 'Saved long ago.'])
    expect(page.findAll('.mem-by').map(each => each.text())).toEqual(['ChatGPT · 9 January', 'PYou wrote this · 1 January', 'Claude · 14 January', 'An assistant or app'])

    await button(page, 'Facts').trigger('click')
    expect(texts(page)).toEqual(['Lives in Ghent.'])
    await button(page, 'People').trigger('click')
    expect(page.text()).toContain('Nothing here yet.')
  })

  it('stores a correction in the same memory, keeps who wrote it, and undoes it', async () => {
    const iri = remembered('Likes long answers.', { kind: 'Preference', writer: 'claude' })
    const page = await open()
    await page.get('.mem-row').trigger('click')
    await button(page, 'Change').trigger('click')
    const field = page.get('textarea')
    expect((field.element as HTMLTextAreaElement).value).toBe('Likes long answers.')
    await field.setValue('Likes short answers.')
    await page.get('.mem-group form').trigger('submit')
    expect(page.get('.mem-toast').text()).toContain('Saved. Claude reads your version from now on.')
    expect(page.get('.mem-by').text()).toBe('Claude · You changed it just now')
    await until(() => hub.body(iri) === 'Likes short answers.', 'the correction')
    expect(hub.body(`${iri}/meta`)).toContain('"claude"')

    await button(page, 'Undo').trigger('click')
    await until(() => hub.body(iri) === 'Likes long answers.', 'the text from before')
    expect(page.get('.mem-by').text()).toBe('Claude')
  })

  it('leaves front matter in the file, and shows only the text to change', async () => {
    const iri = remembered('---\nname: answers\n---\nLikes long answers.')
    const page = await open()
    await page.get('.mem-row').trigger('click')
    await button(page, 'Change').trigger('click')
    await page.get('textarea').setValue('Likes short answers.')
    await page.get('textarea').trigger('keydown', { key: 'Enter', ctrlKey: true })
    await until(() => hub.body(iri) === '---\nname: answers\n---\nLikes short answers.', 'the correction')
    expect(page.get('.mem-group li').text()).toContain('Likes short answers.')
    expect(page.text()).not.toContain('name: answers')
  })

  it('does not store an empty text, nothing after Cancel, and nothing when the text is the same', async () => {
    const iri = remembered('Likes short answers.', { writer: 'claude' })
    const page = await open()
    await page.get('.mem-row').trigger('click')
    await button(page, 'Change').trigger('click')
    await page.get('textarea').setValue(' ')
    expect(button(page, 'Save').attributes('disabled')).toBeDefined()
    await button(page, 'Cancel').trigger('click')
    await button(page, 'Change').trigger('click')
    await page.get('.mem-group form').trigger('submit')
    expect(page.find('textarea').exists()).toBe(false)
    expect(page.find('.mem-toast').exists()).toBe(false)
    expect(hub.body(iri)).toBe('Likes short answers.')
    expect(hub.log.some(line => line.startsWith(`PUT ${iri}`))).toBe(false)
  })

  it('deletes a memory, and saves it again with its details on Undo', async () => {
    const iri = remembered('Oma can’t eat hazelnuts.', { kind: 'Person', writer: 'claude' })
    const page = await open()
    await page.get('.mem-row').trigger('click')
    await button(page, 'Delete').trigger('click')
    await until(() => !hub.resources.has(iri), 'the delete')
    await until(() => page.text().includes('Nothing remembered yet'), 'the empty page')
    expect(page.get('.mem-toast').text()).toContain('Memory deleted')
    await button(page, 'Undo').trigger('click')
    await until(() => stored().includes('Oma can’t eat hazelnuts.'), 'the memory again')
    expect(page.get('.mem-group h2').text()).toBe('People')
    expect(page.get('.mem-by').text()).toBe('Claude')
  })

  it('writes a memory of the person’s own, of the kind they pick', async () => {
    const page = await open('.mem-empty')
    expect(page.text()).toContain('Tell Claude “remember that I like short answers”')
    await button(page, 'Write a memory').trigger('click')
    await page.get('textarea').setValue('Lives in Ghent.')
    await page.get('input[value="Fact"]').setValue()
    await page.get('.mem-write').trigger('submit')
    await until(() => stored().includes('Lives in Ghent.'), 'the new memory')
    expect(page.get('.mem-group h2').text()).toBe('Facts')
    expect(page.get('.mem-by').text()).toContain('You wrote this')
    const metadata = () => [...hub.resources.values()].filter(each => each.kind === 'metadata').map(each => String(each.body)).join('\n')
    await until(() => metadata().includes('"you"') && metadata().includes('notes#Fact'), 'its details')
  })

  it('links to the memory in Hypersona for its earlier versions', async () => {
    const iri = remembered('Likes short answers.')
    const page = await open()
    await page.get('.mem-row').trigger('click')
    expect(page.get('.mem-actions a').attributes('href')).toBe(`${BASE}/admin/things/${iri.split('/').at(-1)}`)
    await page.get('.mem-row').trigger('click')
    expect(page.find('.mem-actions').exists()).toBe(false)
  })

  it('says so when Hypersona refuses a change, and drops it when the person leaves it', async () => {
    remembered('Likes long answers.', { writer: 'claude' })
    const page = await open()
    refuseWrites = true
    await page.get('.mem-row').trigger('click')
    await button(page, 'Change').trigger('click')
    await page.get('textarea').setValue('Likes short answers.')
    await page.get('.mem-group form').trigger('submit')
    await until(() => page.find('.mem-problem').exists(), 'the refusal')
    expect(page.get('.mem-problem').text()).toContain('Hypersona did not take your change')
    await button(page, 'Leave it').trigger('click')
    await until(() => !page.find('.mem-problem').exists(), 'no refusal')
    expect(texts(page)).toEqual(['Likes long answers.'])
  })

  it('names each refused new memory again after a reload, until the person closes it', async () => {
    remembered('Likes short answers.')
    const page = await open()
    refuseWrites = true
    for (const text of ['Lives in Ghent.', 'Has two cats.']) {
      await button(page, 'New memory').trigger('click')
      await page.get('textarea').setValue(text)
      await page.get('.mem-write').trigger('submit')
      await until(() => !texts(page).includes(text) && page.find('p.mem-problem').exists(), `the refusal of ${text}`)
    }
    page.unmount()

    refuseWrites = false
    const again = await open()
    await until(() => again.find('p.mem-problem').exists(), 'the refusal after a reload')
    expect(again.get('p.mem-problem').text()).toContain('Lives in Ghent.')
    await button(again, 'Close').trigger('click')
    expect(again.get('p.mem-problem').text()).toContain('Has two cats.')
    await button(again, 'Close').trigger('click')
    expect(again.find('p.mem-problem').exists()).toBe(false)
    again.unmount()

    const later = await open()
    expect(later.find('p.mem-problem').exists()).toBe(false)
    expect(texts(later)).toEqual(['Likes short answers.'])
  })

  it('finds memories and starts a new one from the quick switcher', async () => {
    remembered('Likes short answers.')
    remembered('Lives in Ghent.')
    const page = await open()
    const find = page.getComponent({ name: 'FolioShell' }).props('finder') as (query: string) => { label: string, items: { title: string, run: () => void }[] }[]
    const [memories, actions] = find('ghent')
    expect(memories!.items.map(each => each.title)).toEqual(['Lives in Ghent.'])
    memories!.items[0]!.run()
    await until(() => page.findAll('[aria-expanded="true"].mem-row').length === 1, 'the opened memory')
    actions!.items[0]!.run()
    await until(() => page.find('.mem-write').exists(), 'the form')
    expect((page.get('.mem-write textarea').element as HTMLTextAreaElement).value).toBe('ghent')
  })
})

describe('access to memories', () => {
  it('asks when the person has not let Folio see them, makes no folder, and keeps no copy', async () => {
    remembered('Likes short answers.')
    const first = await open()
    expect(texts(first)).toHaveLength(1)
    await until(onDevice, 'the copy on this device')
    first.unmount()

    hub.refused.add(MEMORIES)
    const created = hub.log.filter(line => line === `POST ${hub.root}`).length
    const page = await open('.mem-empty')
    expect(page.text()).toContain('Folio can’t see your memories yet')
    expect(page.find('.mem-text').exists()).toBe(false)
    await button(page, 'Let Folio show them').trigger('click')
    expect(suite.allowMemories).toHaveBeenCalledOnce()
    expect(suite.lose).not.toHaveBeenCalled()
    await until(() => !onDevice(), 'no copy on this device')
    expect(hub.log.filter(line => line === `POST ${hub.root}`)).toHaveLength(created)
  })

  it('opens from the copy on this device without a network, and clears it on a disconnect from any part', async () => {
    remembered('Likes short answers.')
    const first = await open()
    expect(texts(first)).toHaveLength(1)
    await until(onDevice, 'the copy on this device')
    first.unmount()
    hub.offline = true
    const offline = await open('.mem-tabs')
    expect(texts(offline)).toEqual(['Likes short answers.'])
    offline.unmount()

    const asked = hub.log.length
    await forgetMemories(client(), sync)
    expect(onDevice()).toBe(false)
    expect(hub.log).toHaveLength(asked)
  })

  it('clears its own copy when the person disconnects here', async () => {
    remembered('Likes short answers.')
    await open()
    await until(onDevice, 'the copy on this device')
    await Promise.all(forgets.map(forget => forget()))
    expect(onDevice()).toBe(false)
  })

  it('goes back to Connect when the connection has ended', async () => {
    const page = mountEnded()
    await until(() => suite.lose.mock.calls.length > 0, 'the lost connection')
    expect(suite.lose).toHaveBeenCalledWith(false)
    page.unmount()
  })
})

function mountEnded(): VueWrapper {
  const config: Config = { issuer: BASE, part: 'memories', parts: {} }
  const persona: Persona = { id: PERSONA, storage: `${BASE}/p/${PERSONA}/storage` }
  const session = { token: () => 'synthetic' } as unknown as OAuthSession
  const ended = createClient({ base: BASE, persona: PERSONA, fetch: () => Promise.resolve(new Response('{}', { status: 401, headers: { 'Content-Type': 'application/problem+json' } })) })
  return mount(MemoriesApp, { props: { config, session, client: ended, persona, sync }, global: { provide: { [SUITE as symbol]: reactive({ config, session, persona, part: PARTS.memories, lost: false, busy: false, ...suite, onDisconnect: () => undefined }) } } })
}
