import type { VueWrapper } from '@vue/test-utils'
import { flushPromises, mount } from '@vue/test-utils'
import type { OAuthSession } from '@hypersona-org/sdk'
import { createClient } from '@hypersona-org/sdk'
import { afterEach, describe, expect, it } from 'vitest'
import { defineComponent, h, provide } from 'vue'
import { Library } from '@/docs/library'
import { garden, todo } from '@/docs/test/garden'
import { BASE, PERSONA } from '@/docs/test/stand-in'
import { TODO } from '@/docs/vocab'
import { Notebook } from '@/notebook'
import type { Config } from '@/session'
import { MemoryStore, Network } from '@/test/server'
import FolioShell from './FolioShell.vue'
import { heldKey } from './held'
import { PARTS } from './parts'
import type { SideOptions } from './side'
import { SideList, useSideList } from './side'
import type { Suite } from './suite'
import { SUITE } from './suite'
import { recents } from './switcher'

const leaderElection = { requestLeadership: async () => true, releaseLeadership: () => undefined, isLeader: () => true, onLeadershipChange: () => () => undefined }
let wrapper: VueWrapper | undefined

afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  window.localStorage.clear()
})

async function until(ready: () => boolean) {
  for (let i = 0; i < 200 && !ready(); i++) {
    await flushPromises()
    await new Promise(resolve => setTimeout(resolve, 5))
  }
  expect(ready()).toBe(true)
}

/** A part that shows nothing of its own in the shell, with the garden story in the person's Hypersona. */
function part(options: SideOptions = {}, more: { parts?: Config['parts'], due?: number, serve?: (fetch: typeof globalThis.fetch) => typeof globalThis.fetch } = {}) {
  const story = garden()
  const list = story.server.resources.get(story.todos[0]!)!.parent!
  const late = story.server.file(list, todo('Return the ladder', { due: -3 }), 'text/turtle', [TODO])
  story.server.file(list, todo('Water the seedlings', { due: 0 }), 'text/turtle', [TODO])
  const device = { store: new MemoryStore(), outbox: new MemoryStore() }
  const config: Config = { issuer: BASE, part: 'slides', parts: more.parts ?? { docs: 'http://docs.test/docs', tasks: 'http://tasks.test/tasks' } }
  const forgets: (() => unknown)[] = []
  const nothing = () => undefined
  const suite: Suite = {
    config, session: {} as OAuthSession, persona: { id: PERSONA, name: 'Personal', storage: `${BASE}/p/${PERSONA}/storage` }, part: PARTS.slides, lost: false, busy: false,
    lose: nothing, fail: nothing, connect: nothing, allowMemories: nothing, another: nothing, manage: nothing, disconnect: nothing, beforeDisconnect: nothing,
    onDisconnect: (forget) => { forgets.push(forget) },
  }
  const client = createClient({ base: BASE, persona: PERSONA, fetch: more.serve?.(story.server.fetch) ?? story.server.fetch })
  let side!: { start: () => void }
  const Part = defineComponent({
    setup() {
      side = useSideList(client, { ...options, sync: { ...device, leaderElection, onlineDetector: new Network(), broadcast: false, live: false, refreshEvery: 0 } })
      return () => h(FolioShell, more.due === undefined ? {} : { due: more.due })
    },
  })
  wrapper = mount(defineComponent({
    setup() {
      provide(SUITE, suite)
      return () => h(Part)
    },
  }), { attachTo: document.body })
  return { ...story, late, device, side, forgets }
}

const pages = () => wrapper!.findAll('a.page-link')

describe('what another part shows of the rest of Folio', () => {
  it('waits for the part, then links to every page in its folder and says how many to-dos are due', async () => {
    const { side, plan, server } = part({ todos: true })
    await new Promise(resolve => setTimeout(resolve, 30))
    expect(server.log).toEqual([])
    expect(wrapper!.findAll('.folio-side .folio-nav-name').map(each => each.text())).toContain('All pages')

    side.start()
    await until(() => pages().length > 0 && wrapper!.find('.folio-due').exists())
    expect(wrapper!.findAll('.docs-folder .folio-nav-name').map(each => each.text())).toContain('Garden')
    expect(pages().find(page => page.text() === 'Garden plan for spring')!.attributes('href')).toBe(`http://docs.test/docs/?persona=${PERSONA}#${encodeURIComponent(plan)}`)
    expect(wrapper!.get('.folio-due').text()).toBe('2 due')
    expect(wrapper!.findAll('.folio-side .folio-nav-name').map(each => each.text())).not.toContain('All pages')
    expect(server.log.filter(line => !/^(GET|HEAD) /.test(line) && !line.includes('/types/search'))).toEqual([])
  })

  it('finds what lives in the other parts, by its words too, and offers what was opened last before anything is typed', async () => {
    const { side, plan, deck } = part({ todos: true, decks: true })
    recents('home').touch(deck)
    recents('home').touch(plan)
    side.start()
    await until(() => pages().length > 0 && wrapper!.find('.folio-due').exists())
    await wrapper!.get('button.folio-search').trigger('click')
    await flushPromises()
    const rows = () => [...document.body.querySelectorAll<HTMLElement>('[role="option"]')]
    const field = document.body.querySelector<HTMLInputElement>('.switcher input')!
    const type = async (text: string) => {
      field.value = text
      field.dispatchEvent(new Event('input'))
      await flushPromises()
    }
    await until(() => rows().length > 3)
    expect(rows().slice(0, 1).map(row => row.getAttribute('aria-label'))).toEqual(['Garden plan for spring, Garden'])
    expect(rows().map(row => row.getAttribute('aria-label'))).toContain('New page')
    await type('ladder')
    expect(rows().map(row => row.getAttribute('aria-label'))).toEqual([expect.stringMatching(/^Return the ladder, Garden tasks, /), 'New page “ladder”'])
    expect(rows()[1]!.getAttribute('href')).toMatch(/#new=ladder$/)
    expect(rows()[0]!.getAttribute('href')).toMatch(/^http:\/\/tasks\.test\/.*#http/)
    // The settings at the top of a deck are not its words.
    await type('marp')
    expect(rows().map(row => row.getAttribute('aria-label'))).toEqual(['New page “marp”'])
    await type('three beds')
    expect(rows()[0]!.getAttribute('aria-label')).toMatch(/^Garden plan for spring, “.*three beds/)
  })

  it('leaves out what was deleted a moment ago in Docs and To-dos', async () => {
    const { side, plan, late } = part({ todos: true })
    window.localStorage.setItem(heldKey('docs', PERSONA), JSON.stringify({ [plan]: Date.now() }))
    window.localStorage.setItem(heldKey('tasks', PERSONA), JSON.stringify({ [late]: Date.now() }))
    side.start()
    await until(() => pages().length > 0 && wrapper!.find('.folio-due').exists())
    expect(pages().map(page => page.text())).not.toContain('Garden plan for spring')
    expect(wrapper!.get('.folio-due').text()).toBe('1 due')
  })

  it('reads no to-dos for a part that counts them itself, and shows its count', async () => {
    const { side, server, late } = part({}, { due: 4 })
    side.start()
    await until(() => pages().length > 0)
    expect(wrapper!.get('.folio-due').text()).toBe('4 due')
    expect(server.log.some(line => line.includes(late))).toBe(false)
  })

  it('keeps the link to all pages when the pages cannot be read', async () => {
    const { side } = part({}, { serve: () => async () => new Response('{}', { status: 403 }) })
    side.start()
    await new Promise(resolve => setTimeout(resolve, 60))
    expect(pages()).toHaveLength(0)
    expect(wrapper!.findAll('.folio-side .folio-nav-name').map(each => each.text())).toContain('All pages')
  })

  it('reads nothing where this copy of Folio does not run Docs', async () => {
    const { side, server, forgets } = part({ todos: true }, { parts: {} })
    side.start()
    await new Promise(resolve => setTimeout(resolve, 30))
    expect(server.log).toEqual([])
    expect(forgets).toEqual([])
  })

  it('keeps nothing on the device after a disconnect, and does not start after it', async () => {
    const { side, device, forgets } = part({ todos: true, decks: true })
    side.start()
    await until(() => pages().length > 0 && wrapper!.find('.folio-due').exists() && device.store.values.size === 3)
    await Promise.all(forgets.map(forget => forget()))
    expect([...device.store.values.keys()]).toEqual([])
    side.start()
    await new Promise(resolve => setTimeout(resolve, 30))
    expect([...device.store.values.keys()]).toEqual([])
  })

  it('brings back a page whose delete was undone in another tab, once the person looks here again', async () => {
    const { side, plan } = part({ todos: true })
    window.localStorage.setItem(heldKey('docs', PERSONA), JSON.stringify({ [plan]: Date.now() }))
    side.start()
    await until(() => pages().length > 0)
    window.localStorage.removeItem(heldKey('docs', PERSONA))
    document.dispatchEvent(new Event('visibilitychange'))
    await until(() => pages().some(page => page.text() === 'Garden plan for spring'))
  })
})

describe('steps made without a connection, sent by another part than To-dos', () => {
  it.each(['the sidebar', 'Docs and Home'])('stores them under the address of their to-do when %s sends them', async (who) => {
    const { server } = garden()
    const device = { store: new MemoryStore(), outbox: new MemoryStore() }
    const network = new Network()
    const sync = { ...device, leaderElection, onlineDetector: network, broadcast: false, live: false, refreshEvery: 0 }
    const client = createClient({ base: BASE, persona: PERSONA, fetch: server.fetch })
    const todos = Notebook.open(client, undefined, { sync })
    await todos.opened
    const shed = todos.add('Paint the shed', undefined)
    await todos.flush()
    const address = [...server.resources].find(([, each]) => String(each.body).includes('Paint the shed'))![0]
    server.offline = true
    network.online = false
    todos.addStep(shed, 'Buy the paint')
    todos.addStep(shed, 'Sand the door')
    await new Promise(resolve => setTimeout(resolve, 400))
    todos.close()

    server.offline = false
    const now = { ...sync, onlineDetector: new Network() }
    const other = who === 'the sidebar' ? new SideList(client, { todos: true, sync: now }) : new Library(client, { sync: now })
    if (other instanceof SideList) other.start()
    else await other.open()
    const steps = () => [...server.resources.values()].map(each => String(each.body)).filter(body => /Buy the paint|Sand the door/.test(body))
    await until(() => steps().length === 2)
    other.close()
    for (const step of steps()) {
      expect(step).toContain(address)
      expect(step).not.toContain('urn:uuid:')
    }
  })
})
