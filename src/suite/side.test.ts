import type { VueWrapper } from '@vue/test-utils'
import { flushPromises, mount } from '@vue/test-utils'
import type { OAuthSession } from '@hypersona-org/sdk'
import { createClient } from '@hypersona-org/sdk'
import { afterEach, describe, expect, it } from 'vitest'
import { defineComponent, h, provide } from 'vue'
import { garden, todo } from '@/docs/test/garden'
import { BASE, PERSONA } from '@/docs/test/stand-in'
import { TODO } from '@/docs/vocab'
import type { Config } from '@/session'
import { MemoryStore, Network } from '@/test/server'
import FolioShell from './FolioShell.vue'
import { heldKey } from './held'
import { PARTS } from './parts'
import type { SideOptions } from './side'
import { useSideList } from './side'
import type { Suite } from './suite'
import { SUITE } from './suite'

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

describe('the pages and the count of to-dos in the sidebar of another part', () => {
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
    const { side, device, forgets } = part({ todos: true })
    side.start()
    await until(() => pages().length > 0 && wrapper!.find('.folio-due').exists() && device.store.values.size === 2)
    await Promise.all(forgets.map(forget => forget()))
    expect([...device.store.values.keys()]).toEqual([])
    side.start()
    await new Promise(resolve => setTimeout(resolve, 30))
    expect([...device.store.values.keys()]).toEqual([])
  })
})
