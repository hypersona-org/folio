import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import type { VueWrapper } from '@vue/test-utils'
import { TextSelection } from '@milkdown/kit/prose/state'
import type { EditorView } from '@milkdown/kit/prose/view'
import { createClient } from '@hypersona-org/sdk'
import { basesKey } from './bases'
import { Library } from './library'
import { heldKey } from '@/suite/held'
import { SideList } from '@/suite/side'
import { turn } from '@/suite/night'
import { hold } from '@/suite/tabs'
import { garden } from './test/garden'
import { linesKey } from './lines'
import Editor from './Editor.vue'
import { DOCUMENT, TASKS_HOME, TODO } from './vocab'
import { docsHarness } from './test/mount'
import { BASE, PERSONA, StandIn } from './test/stand-in'
import { browserLocks } from '@/test/locks'
import { MemoryStore, Network } from '@/test/server'

// Runs against the in-memory stand-in (src/docs/test/stand-in.ts), not a real server.

let wrapper: VueWrapper | undefined
afterEach(() => {
  wrapper?.unmount()
  window.localStorage.clear()
  wrapper = undefined
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

/** A phone-sized window, where the shell shows one pane at a time and hides its top bar. */
function onPhone() {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === '(max-width: 899px)' || query === '(max-width: 760px)',
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
  }))
}

async function settle() {
  for (let i = 0; i < 8; i++) {
    await flushPromises()
    await new Promise(resolve => setTimeout(resolve, 5))
  }
}

/** This tab always leads: the stand-in has no other tabs. */
const leaderElection = { requestLeadership: async () => true, releaseLeadership: () => undefined, isLeader: () => true, onLeadershipChange: () => () => undefined }

let network: Network
let device: { store: MemoryStore, outbox: MemoryStore }

async function openGarden(refreshEvery = 0, refused: string[] = [], before?: (story: ReturnType<typeof garden>) => void, shown = '.tc-del', tabs?: 'two'): Promise<ReturnType<typeof garden>> {
  const story = garden()
  before?.(story)
  window.location.hash = encodeURIComponent(story.plan)
  network = new Network()
  device = { store: new MemoryStore(), outbox: new MemoryStore() }
  const sync = { ...device, onlineDetector: network, live: false, refreshEvery, ...(tabs === 'two' ? {} : { leaderElection, broadcast: false }) }
  wrapper = mount(docsHarness(refusingTodoCreates(refusing(story.server.fetch, refused)), sync).Harness, { attachTo: document.body })
  for (let i = 0; i < 100 && wrapper.find(shown).exists() === false; i++) await settle()
  return story
}

/** Closes the app and opens it again on the same device. */
async function openAgain(fetchImpl: typeof fetch, page: string, shows = '.tc-del') {
  wrapper!.unmount()
  await settle()
  window.location.hash = encodeURIComponent(page)
  const sync = { ...device, leaderElection, onlineDetector: network, broadcast: false, live: false, refreshEvery: 30 }
  wrapper = mount(docsHarness(refusingTodoCreates(fetchImpl), sync).Harness, { attachTo: document.body })
  for (let i = 0; i < 100 && !wrapper.find(shows).exists(); i++) await settle()
}

/** While true, a to-do create is refused as Hypersona refuses a grant without create on the kind: 403. */
let refuseTodoCreates = false
/** Set to a page's address to have its text refused for good, as when it is not allowed. */
let refusePage: string | undefined
/** The to-do creates refused so far. */
let refusedCreates = 0
/** Set to hold a request back before the stand-in answers it, as a slow network would. */
let holdRequest: ((request: Request) => Promise<void> | undefined) | undefined
afterEach(() => {
  refuseTodoCreates = false
  refusePage = undefined
  refusedCreates = 0
  holdRequest = undefined
})

function refusingTodoCreates(fetchImpl: typeof fetch): typeof fetch {
  return async (input, init) => {
    const request = new Request(input, init)
    await holdRequest?.(request.clone())
    if (request.method === 'PUT' && request.url === refusePage) {
      return new Response(JSON.stringify({ title: 'Forbidden' }), { status: 403, headers: { 'Content-Type': 'application/problem+json' } })
    }
    if (refuseTodoCreates && request.method === 'POST' && (await request.clone().text()).includes('actionStatus')) {
      refusedCreates++
      return new Response(JSON.stringify({ title: 'Forbidden' }), { status: 403, headers: { 'Content-Type': 'application/problem+json' } })
    }
    return fetchImpl(request)
  }
}

/**
 * The stand-in, except that a type search naming any of `kinds` is refused as Hypersona refuses a kind the grant does
 * not cover: 404 with no content about it.
 */
function refusing(fetchImpl: typeof fetch, kinds: string[]): typeof fetch {
  if (kinds.length === 0) return fetchImpl
  return async (input, init) => {
    const request = new Request(input, init)
    if (request.method === 'POST' && new URL(request.url).pathname.endsWith('/types/search')) {
      const filter = await request.clone().text()
      if (kinds.some(kind => filter.includes(kind))) return new Response(null, { status: 404 })
    }
    return fetchImpl(request)
  }
}

const reviewText = () => wrapper!.find('.review-text').text()

/** Opens the suggestion at this place, from 1, with the steps of the review bar. */
async function openSuggestion(place: number) {
  for (let i = 0; i < place; i++) await wrapper!.find('.review-bar button[aria-label="Next suggestion"]').trigger('click')
}

const writes = (server: StandIn) => server.log.filter(line => !line.startsWith('GET') && !line.startsWith('HEAD') && !line.includes('/types/search'))

/** What Find shows for what is typed in it: the name of each row. */
async function inFind(typed: string): Promise<string[]> {
  if (document.body.querySelector('.switcher') === null) {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }))
    await settle()
  }
  const field = document.body.querySelector<HTMLInputElement>('.switcher input')!
  field.value = typed
  field.dispatchEvent(new Event('input'))
  await settle()
  return [...document.body.querySelectorAll('.switcher [role="option"]')].map(row => row.getAttribute('aria-label')!)
}

describe('Folio Docs', () => {
  it('finds a page with that name before those that only say it', async () => {
    await openGarden(0, [], ({ server, plan }) => {
      const folder = server.resources.get(plan)!.parent!
      const file = (title: string) => {
        const iri = server.file(folder, 'Behind the greenhouse.', 'text/markdown', [DOCUMENT])
        server.meta(iri, `<${iri}> <http://purl.org/dc/terms/conformsTo> <${DOCUMENT}> ; <http://purl.org/dc/terms/title> ${JSON.stringify(title)} .`)
      }
      for (let n = 0; n < 9; n++) file(`Notes ${n}`)
      file('Zinc greenhouse')
    })
    expect((await inFind('greenhouse')).slice(0, 2)).toEqual(['Zinc greenhouse, Garden', expect.stringMatching(/^Notes \d, “Behind the greenhouse.”$/)])
  })

  it('leaves what To-dos and Slides deleted a moment ago out of Find, until it was undone in another tab', async () => {
    const { todos, deck } = await openGarden(0, [], ({ todos, deck }) => {
      window.localStorage.setItem(heldKey('tasks', PERSONA), JSON.stringify({ [todos[1]!]: Date.now() + 60_000 }))
      window.localStorage.setItem(heldKey('slides', PERSONA), JSON.stringify({ [deck]: Date.now() + 60_000 }))
    })
    expect([todos.length, deck]).toEqual([4, expect.any(String)])
    const both = async () => [...await inFind('Plant the garlic'), ...await inFind('Allotment season')].filter(row => !/^New page/.test(row))
    expect((await both()).filter(row => /^(Plant the garlic|Allotment season)/.test(row))).toEqual([])
    window.localStorage.removeItem(heldKey('tasks', PERSONA))
    window.localStorage.removeItem(heldKey('slides', PERSONA))
    document.dispatchEvent(new Event('visibilitychange'))
    expect((await both()).filter(row => /^(Plant the garlic|Allotment season)/.test(row))).toHaveLength(2)
  })

  it('opens a page with its title, the person it mentions and two tracked changes, and writes nothing', async () => {
    const { server } = await openGarden()
    const page = wrapper!
    expect(page.find('.page-title').text()).toBe('Garden plan for spring')
    expect(page.find('.properties .mention').text()).toBe('Anna Peeters')
    expect(page.find('.tc-del').text()).toBe('before March')
    expect(page.find('ins.tc-ins').text()).toContain('in February')
    expect(page.find('.tc-ins-block').text()).toContain('Watering while I am in Lisbon')
    expect(reviewText()).toBe('Claude suggested 2 changes')
    expect(page.find('aside.panel').exists()).toBe(false)
    expect(writes(server)).toEqual([])
  })

  it('says in the page menu where to see who can read and suggest, and opens it in Hypersona', async () => {
    await openGarden()
    await wrapper!.find('.more button[aria-label="More"]').trigger('click')
    const access = wrapper!.find('.more-menu .menu-access')
    expect(access.text()).toContain('Who can read and suggest')
    expect(access.attributes()).toMatchObject({ role: 'menuitem', href: `${BASE}/admin/apps`, target: '_blank', rel: 'noopener' })
  })

  it('steps through the suggestions on the page, round and back, and Esc closes the open one', async () => {
    const { server } = await openGarden()
    const bar = wrapper!.find('.review-bar')
    const step = (name: string) => bar.find(`button[aria-label="${name} suggestion"]`).trigger('click')
    const open = () => wrapper!.find('.suggestion-popover').attributes('aria-label')
    expect(bar.find('output').text()).toBe('')
    await step('Next')
    expect(open()).toBe('Suggested change: Replace')
    expect(bar.find('output').text()).toBe('1 of 2')
    await step('Next')
    expect(open()).toBe('Suggested change: Add section')
    expect(bar.find('output').text()).toBe('2 of 2')
    await step('Next')
    expect(bar.find('output').text()).toBe('1 of 2')
    await step('Previous')
    expect(open()).toBe('Suggested change: Add section')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await settle()
    expect(wrapper!.find('.suggestion-popover').exists()).toBe(false)
    expect(bar.find('output').text()).toBe('')
    await step('Previous')
    expect(open()).toBe('Suggested change: Add section')
    expect(writes(server)).toEqual([])
  })

  it('accepts all suggestions from the bar, which goes once none is left', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { server, plan } = await openGarden()
    expect(wrapper!.find('.review-all').text()).toBe('Accept all')
    await wrapper!.find('.review-all').trigger('click')
    await settle()
    await vi.advanceTimersByTimeAsync(1000)
    await settle()
    expect(server.body(plan)).toContain('a new roof in February')
    expect(server.body(plan)).toContain('Watering while I am in Lisbon')
    expect(writes(server).filter(w => w.startsWith('DELETE'))).toHaveLength(2)
    expect(wrapper!.find('.review-bar').exists()).toBe(false)
  })

  it('shows the words of a change that no longer fits, and accepts nothing for it', async () => {
    const { server, plan } = await openGarden(40)
    server.change(plan, { body: '# Garden plan\n\nThe shed roof waits until April.\n' })
    for (let i = 0; i < 40 && !wrapper!.find('.ProseMirror').text().includes('April'); i++) await settle()
    await settle()
    await wrapper!.find('.review-bar button[aria-label="Next suggestion"]').trigger('click')
    const popover = wrapper!.find('.suggestion-popover')
    expect(popover.find('.stale').text()).toBe('The text this change was for is no longer in the page.')
    expect(popover.text()).toContain('Replace: "before March" with "in February')
    expect(popover.find('.primary').attributes('disabled')).toBeDefined()
    expect(server.body(plan)).toBe('# Garden plan\n\nThe shed roof waits until April.\n')
  })

  it('opens the pages when Hypersona refuses the to-dos and decks, as with a grant from before Docs linked them', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    await openGarden(0, ['shapehub/todo', 'docs@1.0.0#Deck'])
    const page = wrapper!
    expect(page.find('.page-title').text()).toBe('Garden plan for spring')
    expect(page.find('.properties .mention').text()).toBe('Anna Peeters')
    expect(page.text()).not.toContain('Could not read your docs')
    expect(page.find('.linked-todo').exists()).toBe(false)
    expect(warn).toHaveBeenCalled()
    warn.mockRestore()
  })

  it('shows the pages before the to-dos and decks are read, and the links once they are', async () => {
    const story = garden()
    window.location.hash = encodeURIComponent(story.plan)
    let release: () => void = () => undefined
    const held = new Promise<void>(resolve => { release = resolve })
    const slow: typeof fetch = async (input, init) => {
      const request = new Request(input, init)
      if (request.method === 'POST' && new URL(request.url).pathname.endsWith('/types/search')) {
        const filter = await request.clone().text()
        if (filter.includes('shapehub/todo/') || filter.includes('docs/1.0.0#Deck')) await held
      }
      return story.server.fetch(request)
    }
    const sync = { store: new MemoryStore(), outbox: new MemoryStore(), leaderElection, onlineDetector: new Network(), broadcast: false, live: false, refreshEvery: 0 }
    wrapper = mount(docsHarness(slow, sync).Harness, { attachTo: document.body })
    for (let i = 0; i < 100 && wrapper.find('.tc-del').exists() === false; i++) await settle()
    expect(wrapper.find('.page-title').text()).toBe('Garden plan for spring')
    expect(wrapper.find('.properties .mention').text()).toBe('Anna Peeters')
    expect(wrapper.text()).not.toContain('Reading your docs')
    release()
    await settle()
    expect(wrapper.text()).not.toContain('Could not read your docs')
  })

  it('shows the empty state as Slides does when there are no pages, and adds no page by itself', async () => {
    const server = new StandIn()
    window.location.hash = ''
    const sync = { store: new MemoryStore(), outbox: new MemoryStore(), leaderElection, onlineDetector: new Network(), broadcast: false, live: false, refreshEvery: 0 }
    wrapper = mount(docsHarness(server.fetch, sync).Harness, { attachTo: document.body })
    for (let i = 0; i < 40 && !wrapper.find('[data-state=empty]').exists(); i++) await settle()
    expect(wrapper.find('[data-state=empty] h2').text()).toBe('No pages yet')
    expect(wrapper.find('[data-state=empty] .primary').text()).toBe('New page')
    expect([...server.resources.values()].filter(r => r.kind === 'file')).toEqual([])
  })

  /** Folio with no page yet, and New page pressed there. */
  async function openNew(): Promise<StandIn> {
    const server = new StandIn()
    window.location.hash = ''
    const sync = { store: new MemoryStore(), outbox: new MemoryStore(), leaderElection, onlineDetector: new Network(), broadcast: false, live: false, refreshEvery: 0 }
    wrapper = mount(docsHarness(server.fetch, sync).Harness, { attachTo: document.body })
    for (let i = 0; i < 40 && !wrapper.find('[data-state=empty]').exists(); i++) await settle()
    await wrapper.find('[data-state=empty] .primary').trigger('click')
    await settle()
    return server
  }
  const files = (server: StandIn) => [...server.resources.values()].filter(r => r.kind === 'file')
  const inText = () => document.activeElement?.closest('.ProseMirror') != null

  it('opens a new page at once, with the cursor in its title (THU-1437)', async () => {
    await openNew()
    const title = wrapper!.find('textarea.page-title')
    expect(document.activeElement).toBe(title.element)
    expect(title.attributes('placeholder')).toBe('New page')
    expect(wrapper!.find('.page-link.current').text()).toBe('New page')
    expect(window.location.hash).toBe('#new')
  })

  it('makes a new page with its title, and Enter goes on in the text', async () => {
    const server = await openNew()
    await wrapper!.find('textarea.page-title').setValue('Seeds')
    await wrapper!.find('textarea.page-title').trigger('keydown', { key: 'Enter' })
    for (let i = 0; i < 40 && !inText(); i++) await settle()
    expect(inText()).toBe(true)
    expect(wrapper!.find('h1.page-title').text()).toBe('Seeds')
    // Once Hypersona has stored the page, it is shown as stored: the cursor stays in it.
    for (let i = 0; i < 40; i++) await settle()
    expect(inText()).toBe(true)
    expect(files(server).map(r => String(r.body))).toContain('---\ntitle: "Seeds"\n---\n')
    expect(window.location.hash).not.toBe('#new')
  })

  it('stores the title a moment after the person stops typing it, and keeps the cursor there', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const server = await openNew()
    await wrapper!.find('textarea.page-title').setValue('Seeds')
    await vi.advanceTimersByTimeAsync(1000)
    await settle()
    await wrapper!.find('textarea.page-title').setValue('Seeds to order')
    await vi.advanceTimersByTimeAsync(1000)
    await settle()
    expect(document.activeElement).toBe(wrapper!.find('textarea.page-title').element)
    expect(wrapper!.findAll('.page-link').map(link => link.text())).toEqual(['Seeds to order'])
    expect(files(server).filter(r => String(r.body).startsWith('---')).map(r => String(r.body))).toEqual(['---\ntitle: "Seeds to order"\n---\n'])
  })

  it('stores nothing of a new page nobody wrote on', async () => {
    const server = await openNew()
    await wrapper!.find('.more .icon-button').trigger('click')
    await wrapper!.findAll('[role=menuitem]').find(item => item.text() === 'Delete page')!.trigger('click')
    await settle()
    expect(wrapper!.find('[data-state=empty]').exists()).toBe(true)
    expect(wrapper!.find('.docs-toast').exists()).toBe(false)
    expect(files(server)).toEqual([])
  })

  it('makes a new page of an icon alone, which has no title yet', async () => {
    const server = await openNew()
    await wrapper!.find('.add-icon').trigger('click')
    await wrapper!.find('.icon-picker .emoji-grid button').trigger('click')
    for (let i = 0; i < 20; i++) await settle()
    expect(files(server).map(r => String(r.body)).filter(body => body.startsWith('---'))).toEqual([expect.stringMatching(/^---\nicon: "[^"]+"\n---\n$/)])
    expect(wrapper!.find('textarea.page-title').attributes('placeholder')).toBe('New page')
    expect(wrapper!.findAll('.page-link')).toHaveLength(1)
  })

  it('takes a new page from its first letter, before any pause, but not from a space', async () => {
    const server = await openNew()
    for (let i = 0; i < 40 && wrapper!.findComponent(Editor).vm.view() === undefined; i++) await settle()
    const view = wrapper!.findComponent(Editor).vm.view()!
    view.dispatch(view.state.tr.insertText(' '))
    await settle()
    expect(window.location.hash).toBe('#new')
    view.dispatch(view.state.tr.insertText('B'))
    await settle()
    expect(window.location.hash).not.toBe('#new')
    expect(files(server).length).toBeGreaterThan(0)
  })

  it('shows the title as a heading after an icon first, then a title and Enter', async () => {
    const server = await openNew()
    await wrapper!.find('.add-icon').trigger('click')
    await wrapper!.find('.icon-picker .emoji-grid button').trigger('click')
    for (let i = 0; i < 20; i++) await settle()
    await wrapper!.find('textarea.page-title').trigger('focus')
    await wrapper!.find('textarea.page-title').setValue('Seeds')
    await wrapper!.find('textarea.page-title').trigger('keydown', { key: 'Enter' })
    for (let i = 0; i < 20 && !wrapper!.find('h1.page-title').exists(); i++) await settle()
    expect(wrapper!.find('h1.page-title').text()).toBe('Seeds')
    const stored = () => files(server).filter(r => String(r.body).includes('title: "Seeds"'))
    for (let i = 0; i < 40 && stored().length === 0; i++) await settle()
    expect(stored()).toHaveLength(1)
  })

  describe('a title that changes in another app while the page is open (THU-1437)', () => {
    const titled = (plan: string, title: string) => `<${plan}> <http://purl.org/dc/terms/conformsTo> <${DOCUMENT}> ; <http://purl.org/dc/terms/title> "${title}" .`
    const listed = async (title: string) => {
      for (let i = 0; i < 100 && !wrapper!.findAll('.page-link').some(link => link.text() === title); i++) await settle()
      expect(wrapper!.findAll('.page-link').map(link => link.text())).toContain(title)
    }
    const field = () => wrapper!.find('textarea.page-title')

    it('stays when the person was in the field, typed nothing and pressed Esc', async () => {
      const { server, plan } = await openGarden(40)
      await wrapper!.find('h1.page-title').trigger('click')
      await settle()
      server.meta(plan, titled(plan, 'Beds for spring'))
      await listed('Beds for spring')
      expect((field().element as HTMLTextAreaElement).value).toBe('Beds for spring')
      await field().trigger('keydown', { key: 'Escape' })
      for (let i = 0; i < 20; i++) await settle()
      expect(wrapper!.find('h1.page-title').text()).toBe('Beds for spring')
      expect(writes(server)).toEqual([])
    })

    it('shows on a page that began blank', async () => {
      const { server, plan } = await openGarden(40)
      await wrapper!.find('.folio-add').trigger('click')
      for (let i = 0; i < 40 && wrapper!.findComponent(Editor).vm.view()?.state.doc.textContent !== ''; i++) await settle()
      wrapper!.findComponent(Editor).vm.focus()
      const view = wrapper!.findComponent(Editor).vm.view()!
      view.dispatch(view.state.tr.insertText('Words first'))
      const made = () => [...server.resources.keys()].find(iri => iri !== plan && server.body(iri).includes('Words first'))
      for (let i = 0; i < 100 && (made() === undefined || wrapper!.find('.save-state').text() !== 'Saved'); i++) await settle()
      expect(field().exists()).toBe(true)
      server.meta(made()!, titled(made()!, 'Given elsewhere'))
      await listed('Given elsewhere')
      expect(field().exists()).toBe(false)
      expect(wrapper!.find('h1.page-title').text()).toBe('Given elsewhere')
    })
  })

  it('starts Rename empty on a page without a title', async () => {
    await openNew()
    for (let i = 0; i < 40 && wrapper!.findComponent(Editor).vm.view() === undefined; i++) await settle()
    const view = wrapper!.findComponent(Editor).vm.view()!
    view.dispatch(view.state.tr.insertText('Words'))
    await settle()
    await wrapper!.find('.more .icon-button').trigger('click')
    await wrapper!.findAll('[role=menuitem]').find(item => item.text() === 'Rename')!.trigger('click')
    await settle()
    expect((wrapper!.find('textarea.page-title').element as HTMLTextAreaElement).value).toBe('')
  })

  it('on a phone, shows the new page when New page is pressed in the empty state', async () => {
    onPhone()
    await openNew()
    expect(wrapper!.find('.folio').classes()).toContain('phone-main')
    expect(document.activeElement).toBe(wrapper!.find('textarea.page-title').element)
  })

  it.each([['#new', ''], ['#new=Seeds%20to%20order', 'Seeds to order'], ['a press on New page', '']])('opens a new page for %s, before the other pages are read', async (way, title) => {
    const story = garden()
    window.location.hash = way.startsWith('#') ? way : ''
    let release: () => void = () => undefined
    const held = new Promise<void>(resolve => { release = resolve })
    const slow: typeof fetch = async (input, init) => {
      await held
      return story.server.fetch(input, init)
    }
    const sync = { store: new MemoryStore(), outbox: new MemoryStore(), leaderElection, onlineDetector: new Network(), broadcast: false, live: false, refreshEvery: 0 }
    wrapper = mount(docsHarness(slow, sync).Harness, { attachTo: document.body })
    if (!way.startsWith('#')) await wrapper.find('.folio-add').trigger('click')
    for (let i = 0; i < 10; i++) await settle()
    if (title === '') {
      expect(document.activeElement).toBe(wrapper.find('textarea.page-title').element)
      await wrapper.find('textarea.page-title').setValue('Typed early')
      await wrapper.find('textarea.page-title').trigger('keydown', { key: 'Enter' })
    }
    release()
    const name = title === '' ? 'Typed early' : title
    const made = () => [...story.server.resources.values()].filter(r => String(r.body).startsWith(`---\ntitle: "${name}"`))
    for (let i = 0; i < 100 && made().length === 0; i++) await settle()
    expect(made()).toHaveLength(1)
    expect((wrapper.find('.page-title').element as HTMLTextAreaElement).value ?? wrapper.find('.page-title').text()).toBe(name)
    expect(inText()).toBe(true)
    expect(wrapper.findAll('.page-link').map(link => link.text())).toContain('Garden plan for spring')
  })

  it('on a phone, opens on the pages, with the first page open behind them', async () => {
    // Docs showed the page pane first, which is empty until the pages are read: the person saw an empty editor.
    onPhone()
    const story = garden()
    window.location.hash = ''
    const sync = { store: new MemoryStore(), outbox: new MemoryStore(), leaderElection, onlineDetector: new Network(), broadcast: false, live: false, refreshEvery: 0 }
    wrapper = mount(docsHarness(story.server.fetch, sync).Harness, { attachTo: document.body })
    expect(wrapper.find('.folio').classes()).toContain('phone-side')
    for (let i = 0; i < 100 && !wrapper.find('.page-link.current').exists(); i++) await settle()
    expect(wrapper.find('.page-link.current').exists()).toBe(true)
    expect(wrapper.find('.folio').classes()).toContain('phone-side')
    await wrapper.find('.page-link').trigger('click')
    expect(wrapper.find('.folio').classes()).toContain('phone-main')
    await wrapper.find('.docs-phone-back').trigger('click')
    expect(wrapper.find('.folio').classes()).toContain('phone-side')
  })

  it('on a phone, a link to a page opens that page', async () => {
    onPhone()
    await openGarden()
    expect(wrapper!.find('.folio').classes()).toContain('phone-main')
  })

  it('accepts a change: the page gets the new text and the suggestion is removed', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { server, plan } = await openGarden()
    await wrapper!.find('ins.tc-ins').trigger('click')
    await wrapper!.find('.suggestion-popover .primary').trigger('click')
    await settle()
    await vi.advanceTimersByTimeAsync(1000)
    await settle()
    expect(server.body(plan)).toContain('a new roof in February, when Anna\'s spare tiles arrive.')
    expect(server.body(plan)).not.toContain('before March')
    expect(writes(server).filter(w => w.startsWith('DELETE'))).toHaveLength(1)
    expect(reviewText()).toBe('Claude suggested 1 change')
    expect(wrapper!.find('.review-all').text()).toBe('Accept')
  })

  it('accepts a new section after the paragraph it follows', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { server, plan } = await openGarden()
    await openSuggestion(2)
    await wrapper!.find('.suggestion-popover .primary').trigger('click')
    await settle()
    await vi.advanceTimersByTimeAsync(1000)
    await settle()
    const body = server.body(plan)
    expect(body.indexOf('Watering while I am in Lisbon')).toBeGreaterThan(body.indexOf('seed potatoes.'))
    expect(body.indexOf('Watering while I am in Lisbon')).toBeLessThan(body.indexOf('Beds'))
  })

  it('marks the open suggestion in the bar and in the page', async () => {
    await openGarden()
    await openSuggestion(2)
    await settle()
    expect(wrapper!.find('.review-at').text()).toBe('2 of 2')
    expect(wrapper!.find('.tc-del').classes()).not.toContain('tc-active')
    expect(wrapper!.find('.tc-ins-block').classes()).toContain('tc-active')
  })

  it('rejects a change without touching the page', async () => {
    const { server, plan } = await openGarden()
    const before = server.body(plan)
    await openSuggestion(1)
    const reject = wrapper!.findAll('.suggestion-popover button').find(b => b.text() === 'Reject')!
    await reject.trigger('click')
    await settle()
    expect(server.body(plan)).toBe(before)
    expect(writes(server)).toHaveLength(1)
    expect(writes(server)[0]).toMatch(/^DELETE /)
  })

  it('replies to a change, in the suggestion for the agent to read', async () => {
    const { server } = await openGarden()
    await openSuggestion(1)
    await wrapper!.findAll('.suggestion-popover button').find(b => b.text() === 'Reply')!.trigger('click')
    await wrapper!.find('.popover-reply textarea').setValue('Only if the tiles are really free')
    await wrapper!.find('.popover-reply').trigger('submit')
    await settle()
    const put = writes(server).find(w => w.startsWith('PUT'))!
    const record = put.slice(4)
    expect(server.body(record)).toContain('Only if the tiles are really free')
    expect(server.body(record)).toContain('before March')
    expect(wrapper!.find('.popover-replies').text()).toContain('Only if the tiles are really free')
  })

  it('adds a page in a folder as a docs 1.1.0 Document with its title in its front matter and about the file, not <>', async () => {
    const { server } = await openGarden()
    const folder = wrapper!.findAll('.docs-folder').find(f => f.text().startsWith('Garden'))!
    await folder.find('.icon-button').trigger('click')
    await wrapper!.find('textarea.page-title').setValue('Seed order')
    await wrapper!.find('textarea.page-title').trigger('keydown', { key: 'Enter' })
    await settle()
    const created = [...server.resources.entries()]
      .find(([key, r]) => r.kind === 'file' && server.resources.has(`${key}/meta`) && server.body(`${key}/meta`).includes('"Seed order"'))!
    expect(String(created[1].body)).toBe('---\ntitle: "Seed order"\n---\n')
    expect(created[1].conformsTo).toEqual(['https://hypersona.org/shapehub/docs@1.1.0#Document'])
    const meta = server.body(`${created[0]}/meta`)
    expect(meta).toContain(`<${created[0]}> <http://purl.org/dc/terms/conformsTo>`)
    expect(meta).toContain('"Seed order"')
    expect(meta).not.toContain('<>')
    expect(wrapper!.find('.page-title').text()).toBe('Seed order')
  })

  it('renames a page in its metadata and keeps the people it mentions', async () => {
    const { server, plan } = await openGarden()
    await wrapper!.find('.page-title').trigger('click')
    await settle()
    expect(document.activeElement).toBe(wrapper!.find('textarea.page-title').element)
    await wrapper!.find('textarea.page-title').setValue('Garden plan for 2027')
    await wrapper!.find('textarea.page-title').trigger('keydown', { key: 'Enter' })
    await settle()
    const meta = server.body(`${plan}/meta`)
    expect(meta).toContain('"Garden plan for 2027"')
    expect(meta).toContain('<https://schema.org/mentions>')
    expect(server.body(plan)).toMatch(/^---\ntitle: "Garden plan for 2027"\n---\n/)
    expect(wrapper!.find('.page-title').text()).toBe('Garden plan for 2027')
  })

  it('sets a Folio cover and an emoji icon in the metadata and the front matter, keeping the title and mentions (round v126, THU-1181)', async () => {
    const { server, plan } = await openGarden()
    const body = server.body(plan)
    expect(wrapper!.find('.cover').exists()).toBe(false)
    await wrapper!.find('.add-cover').trigger('click')
    await wrapper!.findAll('.cover-choice')[1]!.trigger('click')
    await wrapper!.find('.add-icon').trigger('click')
    await wrapper!.find('.icon-search').setValue('garden')
    const emoji = wrapper!.findAll('.emoji-choice')
    expect(emoji.length).toBeGreaterThan(0)
    await emoji[0]!.trigger('click')
    await settle()
    const meta = server.body(`${plan}/meta`)
    expect(meta).toContain('<https://schema.org/image> <https://folio.hypersona.org/covers/sea.svg>')
    expect(meta).toMatch(/<https:\/\/hypersona\.org\/ns\/docs#icon> "\S+"/)
    expect(meta).toContain('"Garden plan for spring"')
    expect(meta).toContain('<https://schema.org/mentions>')
    const stored = server.body(plan)
    expect(stored).toMatch(/^---\ntitle: "Garden plan for spring"\nicon: "\S+"\nimage: "https:\/\/folio\.hypersona\.org\/covers\/sea\.svg"\n---\n/)
    expect(stored.endsWith(body)).toBe(true)
    expect(wrapper!.find('.cover img').attributes('src')).toContain('covers/sea.svg')
    // By night the same cover has a drawing of its own, and nothing is stored for it.
    turn()
    await settle()
    expect(wrapper!.find('.cover img').attributes('src')).toContain('covers/sea-night.svg')
    turn()
    await settle()
    expect(wrapper!.find('.cover img').attributes('src')).toContain('covers/sea.svg')
    expect(server.body(plan)).toBe(stored)
    expect(wrapper!.find('.doc-icon').exists()).toBe(true)
  })

  it('puts back what was typed just before the page was left, once, and beside what changed since (THU-1435)', async () => {
    const leaveWith = async (words: string) => {
      const { server, plan } = await openGarden()
      const base = server.body(plan)
      const view = (wrapper!.findComponent(Editor).vm as unknown as { view: () => EditorView }).view()
      view.dispatch(view.state.tr.insertText(words, 1))
      window.dispatchEvent(new Event('pagehide'))
      const notes = Object.entries(window.localStorage).filter(([name]) => name.startsWith('folio-docs-left:'))
      expect(notes).toHaveLength(1)
      wrapper!.unmount()
      wrapper = undefined
      return { base, plan, notes }
    }
    // The device kept nothing else: the story starts over with the page as it was, as after a save that came too late.
    const { plan } = await leaveWith('Just before. ')
    const again = await openGarden()
    expect(again.plan).toBe(plan)
    await vi.waitFor(() => expect(again.server.body(plan)).toContain('Just before. This year'), { timeout: 2000 })
    await vi.waitFor(() => expect(Object.keys(window.localStorage).filter(name => name.startsWith('folio-docs-left:'))).toEqual([]))
    expect(wrapper!.find('.note').exists()).toBe(false)
    wrapper!.unmount()
    // Another app changed the same line since: that line stays, and the words are offered.
    await leaveWith('My words. ')
    const changed = await openGarden(0, [], ({ server, plan }) => {
      server.resources.get(plan)!.body = server.body(plan).replace('This year', 'Next year')
    })
    await vi.waitFor(() => expect(wrapper!.find('.note').text()).toContain('This page changed in another app. Folio read it again.'))
    expect(changed.server.body(plan)).not.toContain('My words.')
    await wrapper!.find('.add-other').trigger('click')
    await vi.waitFor(() => expect(changed.server.body(plan)).toMatch(/Next year[^\n]*\n\nMy words\. This year/), { timeout: 2000 })
  })

  it('saves what was typed a moment ago when the tab goes to another page, is closed or goes out of sight (THU-1435)', async () => {
    for (const leave of ['pagehide', 'hidden'] as const) {
      const { server, plan } = await openGarden()
      const view = (wrapper!.findComponent(Editor).vm as unknown as { view: () => EditorView }).view()
      view.dispatch(view.state.tr.insertText(`Left by ${leave}. `, 1))
      if (leave === 'pagehide') window.dispatchEvent(new Event('pagehide'))
      else {
        const state = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
        document.dispatchEvent(new Event('visibilitychange'))
        state.mockRestore()
      }
      await flushPromises()
      expect(wrapper!.find('.save-state').text(), leave).not.toBe('')
      await vi.waitFor(() => expect(server.body(plan), leave).toContain(`Left by ${leave}. `), { timeout: 400 })
      wrapper!.unmount()
      wrapper = undefined
    }
  })

  it('reads the title, icon and cover from the front matter where the metadata has none, keeps it out of the editor and keeps it on a save (THU-1181)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const front = '---\ntitle: "Spring beds"\nicon: "🌱"\nimage: "https://folio.hypersona.org/covers/sea.svg"\nlang: nl\n---\n'
    const { server, plan } = await openGarden(0, [], ({ server, plan }) => {
      server.resources.get(plan)!.body = front + server.body(plan)
      // As on a page another app wrote: no title in the metadata.
      server.resources.get(`${plan}/meta`)!.body = server.body(`${plan}/meta`).replace(/ ; <http:\/\/purl\.org\/dc\/terms\/title> "[^"]*"/, '')
    })
    expect(wrapper!.find('.page-title').text()).toBe('Spring beds')
    expect(wrapper!.find('.cover img').attributes('src')).toContain('covers/sea.svg')
    expect(wrapper!.find('.doc-icon').exists()).toBe(true)
    expect(wrapper!.find('.ProseMirror').text()).not.toContain('title:')
    const editor = wrapper!.findComponent(Editor)
    const view = editor.vm.view()!
    view.dispatch(view.state.tr.setSelection(TextSelection.atEnd(view.state.doc)))
    editor.vm.insertBlock('divider')
    await settle()
    await vi.advanceTimersByTimeAsync(1000)
    await settle()
    const stored = server.body(plan)
    expect(stored.startsWith('---\ntitle: "Spring beds"\nicon: "🌱"\nimage: "https://folio.hypersona.org/covers/sea.svg"\nlang: nl\n---\n')).toBe(true)
    expect(stored.match(/title:/g)).toHaveLength(1)
  })

  it('shows the metadata title over the front matter and writes it back into the file on the next save (review of 27 Dec)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { server, plan } = await openGarden(0, [], ({ server, plan }) => {
      server.resources.get(plan)!.body = '---\ntitle: "Spring beds"\n---\n' + server.body(plan)
    })
    expect(wrapper!.find('.page-title').text()).toBe('Garden plan for spring')
    const editor = wrapper!.findComponent(Editor)
    const view = editor.vm.view()!
    view.dispatch(view.state.tr.setSelection(TextSelection.atEnd(view.state.doc)))
    editor.vm.insertBlock('divider')
    await settle()
    await vi.advanceTimersByTimeAsync(1000)
    await settle()
    expect(server.body(plan)).toMatch(/^---\ntitle: "Garden plan for spring"\n---\n/)
  })

  it('shows a title an assistant sets in the metadata after Folio wrote the page (review of 27 Dec)', async () => {
    const { server, plan } = await openGarden(30)
    await wrapper!.find('.page-title').trigger('click')
    await settle()
    await wrapper!.find('textarea.page-title').setValue('Mine')
    await wrapper!.find('textarea.page-title').trigger('keydown', { key: 'Enter' })
    await settle()
    expect(server.body(plan)).toMatch(/^---\ntitle: "Mine"\n---\n/)
    server.meta(plan, server.body(`${plan}/meta`).replace('"Mine"', '"Renamed by Claude"'))
    for (let i = 0; i < 100 && wrapper!.find('.page-title').text() !== 'Renamed by Claude'; i++) await settle()
    expect(wrapper!.find('.page-title').text()).toBe('Renamed by Claude')
  })

  it('keeps a rename made while another app changed the text (review of 27 Dec)', async () => {
    const { server, plan } = await openGarden(0, [], ({ server, plan }) => {
      server.resources.get(plan)!.body = '---\ntitle: "Garden plan for spring"\n---\n' + server.body(plan)
    })
    server.change(plan, { body: `${server.body(plan)}\nA line Claude added.\n` })
    await wrapper!.find('.page-title').trigger('click')
    await settle()
    await wrapper!.find('textarea.page-title').setValue('Mine')
    await wrapper!.find('textarea.page-title').trigger('keydown', { key: 'Enter' })
    for (let i = 0; i < 6; i++) await settle()
    expect(server.body(`${plan}/meta`)).toContain('"Mine"')
    expect(wrapper!.find('.page-title').text()).toBe('Mine')
  })

  it('adds a table and a divider from the slash menu, stored as a GFM table and --- in the Markdown (round v126)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { server, plan } = await openGarden()
    const editor = wrapper!.findComponent(Editor)
    const view = editor.vm.view()!
    view.dispatch(view.state.tr.setSelection(TextSelection.atEnd(view.state.doc)))
    editor.vm.insertBlock('divider')
    editor.vm.insertBlock('table')
    await settle()
    await vi.advanceTimersByTimeAsync(1000)
    await settle()
    const stored = server.body(plan)
    expect(stored).toContain('\n---\n')
    expect(stored).toMatch(/\n\| +\| +\| +\|\n\| :?-+ \| :?-+ \| :?-+ \|\n/)
    expect(wrapper!.find('.milkdown-table-block').exists()).toBe(true)
  })

  describe('the menu of a block (round v326)', () => {
    const open = async (words: string) => {
      const story = await openGarden()
      const view = wrapper!.findComponent(Editor).vm.view()!
      const caret = (words: string) => {
        let at = -1
        view.state.doc.descendants((node, pos) => {
          if (at < 0 && node.isText && node.text!.includes(words)) at = pos + node.text!.indexOf(words)
          return at < 0
        })
        view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, at)))
      }
      caret(words)
      const key = async (name: string, shiftKey = false) => {
        view.someProp('handleKeyDown', handle => handle(view, new KeyboardEvent('keydown', { key: name, ctrlKey: true, shiftKey })))
        await settle()
      }
      return { ...story, view, key, caret }
    }
    const item = (name: string) => wrapper!.findAll('.block-menu-item').find(each => each.text().startsWith(name))!

    it('opens on the keyboard, turns the block into a toggle, and closes with Esc', async () => {
      const { view, key } = await open('Beds')
      await key('/')
      expect(wrapper!.findAll('.block-menu-item').map(each => each.find('span').text())).toEqual(['Turn into', 'Duplicate', 'Move up', 'Move down', 'Delete'])
      await wrapper!.find('.block-menu').trigger('keydown', { key: 'Escape' })
      expect(wrapper!.find('.block-menu').exists()).toBe(false)
      await key('/')
      await item('Turn into').trigger('click')
      expect(wrapper!.find('.block-menu-item[aria-checked=true]').text()).toBe('Heading')
      await item('Toggle').trigger('click')
      await settle()
      expect(wrapper!.find('.block-menu').exists()).toBe(false)
      expect(wrapper!.find('.toggle.open summary').text()).toBe('Beds')
      expect(view.state.doc.textContent).toContain('Beds')
    })

    it('moves the block on the keyboard', async () => {
      const { view, key } = await open('Beds')
      const order = () => view.state.doc.children.map(each => each.textContent)
      const at = order().indexOf('Beds')
      await key('ArrowUp', true)
      expect(order().indexOf('Beds')).toBe(at - 1)
      await key('ArrowDown', true)
      expect(order().indexOf('Beds')).toBe(at)
    })

    it('brings a deleted block back from the note, which goes when the person types on', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true })
      const { view, key } = await open('Beds')
      const before = view.state.doc.textContent
      await key('/')
      await item('Delete').trigger('click')
      await vi.advanceTimersByTimeAsync(400)
      expect(view.state.doc.textContent).not.toContain('Beds')
      expect(wrapper!.find('.docs-toast').text()).toContain('Deleted this block')
      await wrapper!.find('.docs-toast .toast-action').trigger('click')
      expect(view.state.doc.textContent).toBe(before)
      await key('/')
      await item('Delete').trigger('click')
      await vi.advanceTimersByTimeAsync(400)
      view.dispatch(view.state.tr.insertText('More. '))
      await vi.advanceTimersByTimeAsync(400)
      await settle()
      expect(wrapper!.find('.docs-toast').exists()).toBe(false)
    })

    it('takes the note with Undo away when another page opens', async () => {
      const { key } = await open('Beds')
      await key('/')
      await item('Delete').trigger('click')
      await settle()
      expect(wrapper!.find('.docs-toast').text()).toContain('Deleted this block')
      await wrapper!.findAll('.page-link').find(each => !each.text().includes('Garden plan'))!.trigger('click')
      await settle()
      expect(wrapper!.find('.docs-toast').exists()).toBe(false)
    })

    it('stays with its block when another device adds a line above it, and closes when the block is gone', async () => {
      const { view, key, caret } = await open('Beds')
      const words = () => view.state.doc.children.map(each => each.textContent)
      const editor = wrapper!.findComponent(Editor).vm
      await key('/')
      const before = words()
      editor.become(editor.text()!.replace('## Beds', 'From the other phone.\n\n## Beds'), true)
      await settle()
      await item('Delete').trigger('click')
      await settle()
      expect(words()).toEqual(before.flatMap(each => each === 'Beds' ? ['From the other phone.'] : [each]))
      expect(wrapper!.find('.block-menu').exists()).toBe(false)
      await wrapper!.find('.docs-toast .toast-action').trigger('click')
      expect(words()).toContain('Beds')
      caret('Beds')
      await key('/')
      expect(wrapper!.find('.block-menu').exists()).toBe(true)
      editor.become(editor.text()!.replace('\n\n## Beds', ''), true)
      await settle()
      expect(wrapper!.find('.block-menu').exists()).toBe(false)
    })

    it('names the parts of the page once there are two headings', async () => {
      const { view } = await open('Beds')
      expect(wrapper!.find('.page-outline').exists()).toBe(false)
      const { schema } = view.state
      view.dispatch(view.state.tr.insert(view.state.doc.content.size, schema.nodes.heading!.create({ level: 3 }, schema.text('The shed'))))
      await settle()
      expect(wrapper!.findAll('.page-outline button').map(each => [each.text(), each.classes()])).toEqual([['Beds', ['level-2']], ['The shed', ['level-3']]])
    })

    it('shows what an agent suggests in a toggle that is closed', async () => {
      const { server, plan } = await openGarden(0, [], ({ server, plan }) => {
        const [first, ...rest] = server.body(plan).split('\n\n')
        server.resources.get(plan)!.body = `<details>\n<summary>This year</summary>\n\n${first}\n\n</details>\n\n<details>\n<summary>Other</summary>\n\nNothing.\n\n</details>\n\n${rest.join('\n\n')}`
      })
      expect(server.body(plan)).toContain('<summary>This year</summary>')
      expect(wrapper!.findAll('.toggle').map(each => each.classes().includes('open'))).toEqual([true, false])
      expect(wrapper!.find('.toggle .tc-del').exists()).toBe(true)
    })
  })

  it('puts a divider on a new empty line and keeps the line above it', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { server, plan } = await openGarden()
    const editor = wrapper!.findComponent(Editor)
    const view = editor.vm.view()!
    // A line, then a new empty line under it, as Enter makes one: the divider goes on the empty line.
    view.dispatch(view.state.tr.setSelection(TextSelection.atEnd(view.state.doc)))
    view.dispatch(view.state.tr.insertText('Beds for this year.'))
    view.dispatch(view.state.tr.split(view.state.selection.from))
    view.dispatch(view.state.tr.insertText('/divider'))
    editor.vm.clearSlash()
    editor.vm.insertBlock('divider')
    await settle()
    await vi.advanceTimersByTimeAsync(1000)
    await settle()
    expect(server.body(plan)).toMatch(/Beds for this year\.\n\n---\n/)
  })

  it('shows a picture of the person’s as the cover, and a Folio cover in its place once that is chosen', async () => {
    URL.createObjectURL = () => 'blob:picture'
    URL.revokeObjectURL = () => undefined
    await openGarden(0, [], ({ server, plan, shed }) => {
      server.meta(plan, server.body(`${plan}/meta`).replace(/ \.\s*$/, ` ; <https://schema.org/image> <${shed}> .`))
    })
    await vi.waitFor(() => expect(wrapper!.find('.cover img').attributes('src')).toBe('blob:picture'))
    await wrapper!.find('.change-cover').trigger('click')
    await wrapper!.findAll('.cover-choice')[1]!.trigger('click')
    await vi.waitFor(() => expect(wrapper!.find('.cover img').attributes('src')).toContain('covers/sea.svg'))
  })

  it('removes the cover and the icon again', async () => {
    const { server, plan } = await openGarden()
    await wrapper!.find('.add-cover').trigger('click')
    await wrapper!.findAll('.cover-choice')[0]!.trigger('click')
    await settle()
    await wrapper!.find('.change-cover').trigger('click')
    await wrapper!.find('.remove-cover').trigger('click')
    await settle()
    expect(server.body(`${plan}/meta`)).not.toContain('schema.org/image')
    expect(wrapper!.find('.cover').exists()).toBe(false)
  })

  it('keeps the cursor in the page when it shows what another app wrote to it', async () => {
    const { server, plan } = await openGarden(40)
    ;(wrapper!.find('.ProseMirror').element as HTMLElement).focus()
    expect(document.activeElement?.closest('.ProseMirror')).not.toBeNull()
    server.change(plan, { body: '# Garden plan\n\nThe shed roof waits until April.\n' })
    for (let i = 0; i < 40 && !wrapper!.find('.ProseMirror').text().includes('April'); i++) await settle()
    for (let i = 0; i < 40 && !document.activeElement?.closest('.ProseMirror'); i++) await settle()
    expect(document.activeElement?.closest('.ProseMirror')).not.toBeNull()
  })

  it('shows what another app wrote to the open page', async () => {
    const { server, plan } = await openGarden(40)
    server.change(plan, { body: '# Garden plan\n\nThe shed roof waits until April.\n' })
    for (let i = 0; i < 40 && !wrapper!.find('.ProseMirror').text().includes('April'); i++) await settle()
    expect(wrapper!.find('.ProseMirror').text()).toContain('The shed roof waits until April.')
    expect(writes(server)).toEqual([])
  })

  describe('a page that changes in another app while the person writes in it (THU-1434)', { timeout: 30000 }, () => {
    const PAGE = '# Beds\n\nThe shed roof waits.\n\nBuy string.\n\nCall Jonas.\n\nAll of it before March.\n'
    const start = (refreshEvery = 0) => openGarden(refreshEvery, [], ({ server, plan }) => { server.resources.get(plan)!.body = PAGE })
    const view = () => wrapper!.findComponent(Editor).vm.view()!
    const text = () => wrapper!.find('.ProseMirror').text()
    /** Puts the caret right after these words in the page. */
    function caretAfter(words: string) {
      let at = -1
      view().state.doc.descendants((node, pos) => {
        const found = node.isText ? node.text!.indexOf(words) : -1
        if (found >= 0) at = pos + found + words.length
      })
      expect(at, words).toBeGreaterThan(0)
      view().dispatch(view().state.tr.setSelection(TextSelection.create(view().state.doc, at)))
    }
    const type = (words: string) => view().dispatch(view().state.tr.insertText(words))
    const beforeCaret = () => view().state.selection.$from.parent.textContent.slice(0, view().state.selection.$from.parentOffset)
    async function until(done: () => boolean) {
      for (let i = 0; i < 100 && !done(); i++) await settle()
      expect(done()).toBe(true)
    }

    it('keeps the words typed before a save that finds the page changed, and what the other app wrote', async () => {
      const { server, plan } = await start()
      server.change(plan, { body: PAGE.replace('Call Jonas.', 'Call Jonas on Friday.') })
      caretAfter('Buy string')
      type(' and twelve canes')
      await until(() => server.body(plan).includes('twelve canes'))
      expect(server.body(plan)).toContain('Buy string and twelve canes.')
      expect(server.body(plan)).toContain('Call Jonas on Friday.')
      expect(text()).toContain('Buy string and twelve canes.')
      expect(text()).toContain('Call Jonas on Friday.')
      expect(beforeCaret()).toBe('Buy string and twelve canes')
      expect(wrapper!.find('.note').exists()).toBe(false)
    })

    it('never writes over what another app stored while the person was typing', async () => {
      const { server, plan } = await start(30)
      caretAfter('Buy string')
      type(' and')
      await settle()
      server.change(plan, { body: PAGE.replace('The shed roof waits.', 'The shed roof is done.') })
      // Typed on, so the page is not saved before the other change is here.
      for (let i = 0; i < 8; i++) {
        type(' x')
        await settle()
      }
      await until(() => server.body(plan).includes('x x x'))
      expect(server.body(plan)).toContain('The shed roof is done.')
    })

    it.each([
      ['above', 'The shed roof waits.', 'A new first line.\n\nThe shed roof waits until April.'],
      ['below', 'Call Jonas.', 'Call Jonas and Anna.\n\nWater the beans.'],
      ['inside', 'Buy string.', 'Buy string. And canes.'],
    ])('keeps the caret, the editor and Undo when another app changes the page %s the block with the caret', async (_where, from, to) => {
      const { server, plan } = await start(30)
      const editor = view()
      caretAfter('Buy')
      type(' green')
      await until(() => server.body(plan).includes('Buy green string'))
      const stored = server.body(plan)
      server.change(plan, { body: stored.replace(from.replace('Buy', 'Buy green'), to.replace('Buy', 'Buy green')) })
      const last = to.split('\n').at(-1)!.replace('Buy', 'Buy green')
      await until(() => text().includes(last))
      expect(view()).toBe(editor)
      expect(beforeCaret()).toBe('Buy green')
      wrapper!.findComponent(Editor).vm.undo()
      expect(text()).not.toContain('Buy green')
      expect(text()).toContain(last.replace('Buy green', 'Buy'))
    })

    it('keeps the person\'s text where both changed the same block, and offers the other', async () => {
      const { server, plan } = await start()
      server.change(plan, { body: PAGE.replace('Buy string.', 'Buy wire.') })
      caretAfter('Buy string')
      type(' and twelve canes')
      await until(() => server.body(plan).includes('twelve canes'))
      expect(text()).not.toContain('Buy wire.')
      expect(wrapper!.find('.note').text()).toContain('changed in another app')
      await wrapper!.find('.note .add-other').trigger('click')
      expect(wrapper!.find('.note').exists()).toBe(false)
      await until(() => server.body(plan).includes('Buy wire.'))
      expect(server.body(plan)).toContain('Buy string and twelve canes.\n\nBuy wire.\n\nCall Jonas.')
    })

    it('keeps what was written offline when the page changed elsewhere meanwhile', async () => {
      const { server, plan } = await start()
      server.offline = true
      caretAfter('Buy string')
      type(' and twelve canes')
      await until(() => wrapper!.find('.save-state').text() === 'Saved on this device')
      server.change(plan, { body: PAGE.replace('Call Jonas.', 'Call Jonas on Friday.') })
      server.offline = false
      network.notifyOnline()
      await until(() => server.body(plan).includes('twelve canes'))
      expect(server.body(plan)).toContain('Call Jonas on Friday.')
      expect(text()).toContain('twelve canes')
    })

    it('keeps what was typed on while the save that clashes was under way', async () => {
      const { server, plan } = await start()
      server.change(plan, { body: PAGE.replace('Call Jonas.', 'Call Jonas on Friday.') })
      let release: (() => void) | undefined
      holdRequest = request => request.method === 'PUT' && request.url === plan && release === undefined
        ? new Promise<void>((resolve) => { release = resolve })
        : undefined
      caretAfter('Buy string')
      type(' and twelve canes')
      await until(() => release !== undefined)
      type(' of bamboo')
      await until(() => text().includes('bamboo') && wrapper!.find('.save-state').text() === 'Saving…')
      release!()
      await until(() => server.body(plan).includes('bamboo'))
      expect(server.body(plan).split('\n---\n')[1]).toBe(PAGE.replace('Buy string.', 'Buy string and twelve canes of bamboo.').replace('Call Jonas.', 'Call Jonas on Friday.'))
      expect(wrapper!.find('.note').exists()).toBe(false)
    })

    it('keeps everything when several saves waited for the connection and the first one clashes', async () => {
      const { server, plan } = await start()
      server.offline = true
      const waited = () => wrapper!.find('.save-state').text() === 'Saved on this device'
      for (const [after, words] of [['Buy string', ' and canes'], ['# Beds'.slice(2), ' and paths'], ['shed roof', ' and gutter']] as const) {
        caretAfter(after)
        type(words)
        await until(() => !waited())
        await until(waited)
      }
      server.change(plan, { body: PAGE.replace('Call Jonas.', 'Call Jonas on Friday.') })
      server.offline = false
      network.notifyOnline()
      await until(() => server.body(plan).includes('on Friday') && server.body(plan).includes('gutter'))
      expect(server.body(plan).split('\n---\n')[1]).toBe('# Beds and paths\n\nThe shed roof and gutter waits.\n\nBuy string and canes.\n\nCall Jonas on Friday.\n\nAll of it before March.\n')
    })

    it('puts back what was written offline when the page was closed before the clash showed', async () => {
      const { server, plan } = await start()
      server.offline = true
      caretAfter('Buy string')
      type(' and twelve canes')
      await until(() => wrapper!.find('.save-state').text() === 'Saved on this device')
      const shed = [...server.resources].find(([, r]) => String(r.body).startsWith('# Shed checklist'))![0]
      const [here, other] = [true, false].map(current => wrapper!.findAll('.page-link').find(link => link.classes('current') === current)!)
      await other!.trigger('click')
      server.change(plan, { body: PAGE.replace('Call Jonas.', 'Call Jonas on Friday.') })
      server.offline = false
      network.notifyOnline()
      for (let i = 0; i < 20; i++) await settle()
      await here!.trigger('click')
      await until(() => server.body(plan).includes('twelve canes'))
      expect(server.body(plan)).toContain('Call Jonas on Friday.')
      expect(text()).toContain('Buy string and twelve canes.')
      expect(server.body(plan)).not.toContain('Measure the roof')
      expect(server.body(shed)).toBe('# Shed checklist\n\n- [ ] Measure the roof\n')
    })

    it.each([['the sidebar of another part', 'side'], ['Home', 'home']])('merges what was written offline in several saves when %s sent the page', async (_who, who) => {
      const { server, plan } = await start()
      server.offline = true
      network.online = false
      caretAfter('Buy string')
      type(' and twelve canes')
      await until(() => wrapper!.find('.save-state').text() === 'Saved on this device')
      type(' of bamboo')
      for (let i = 0; i < 20; i++) await settle()
      wrapper!.unmount()
      await settle()

      server.change(plan, { body: PAGE.replace('Call Jonas.', 'Call Jonas on Friday.') })
      server.offline = false
      network = new Network()
      const client = createClient({ base: BASE, persona: PERSONA, fetch: server.fetch })
      const sync = { ...device, leaderElection, onlineDetector: network, broadcast: false, live: false, refreshEvery: 0 }
      const other = who === 'side' ? new SideList(client, { sync }) : new Library(client, { sync })
      if (other instanceof SideList) other.start()
      else await other.open()
      await until(() => window.localStorage.getItem(basesKey(PERSONA))?.includes('of bamboo') === true)
      // Until nothing waits any more: otherwise Docs would send the page itself, and hear of the clash.
      await until(() => ![...device.outbox.values.keys()].some(key => key.includes('tx:')))
      await settle()
      other.close()
      expect(server.body(plan)).not.toContain('bamboo')

      await openAgain(server.fetch, plan, '.ProseMirror')
      await until(() => server.body(plan).includes('bamboo'))
      expect(server.body(plan).split('\n---\n')[1]).toBe('# Beds\n\nThe shed roof waits.\n\nBuy string and twelve canes of bamboo.\n\nCall Jonas on Friday.\n\nAll of it before March.\n')
      expect(text()).toContain('Call Jonas on Friday.')
      expect(wrapper!.text()).not.toContain('Add the other text')
      await until(() => window.localStorage.getItem(basesKey(PERSONA)) === null)
    })

    it('leaves the words on the page when Hypersona refuses to store them', async () => {
      const { server, plan } = await start()
      refusePage = plan
      caretAfter('Buy string')
      type(' and twelve canes')
      await until(() => wrapper!.find('.note').exists())
      for (let i = 0; i < 5; i++) await settle()
      expect(wrapper!.find('.note').text()).toContain('Could not save the page')
      expect(text()).toContain('Buy string and twelve canes.')
      refusePage = undefined
      type(' of bamboo')
      await until(() => server.body(plan).includes('Buy string and twelve canes of bamboo.'))
      await until(() => !wrapper!.find('.note').exists())
    })

    it.each(['another page is opened after the refusal', 'another page is opened before the refusal', 'Docs is closed after the refusal'])('brings refused words back when %s, and offers what another app wrote there (HYP-433)', async (how) => {
      const { server, plan } = await start(30)
      const [here, other] = [true, false].map(current => wrapper!.findAll('.page-link').find(link => link.classes('current') === current)!)
      const calm = async () => { for (let i = 0; i < 20; i++) await settle() }
      const early = how.includes('before')
      let release = () => {}
      const sent = new Promise<void>((resolve) => { release = resolve })
      if (early) holdRequest = request => request.method === 'PUT' && request.url === plan ? sent : undefined
      refusePage = plan
      caretAfter('Buy string')
      type(' and twelve canes')
      await until(() => early || wrapper!.find('.note').exists())
      // The other app changes the same line and another one while the page is not open.
      const change = () => server.change(plan, { body: server.body(plan).replace('Buy string.', 'Buy string of hemp.').replace('Call Jonas.', 'Call Jonas on Friday.') })
      if (how.includes('closed')) {
        const app = wrapper!
        const unmount = app.unmount.bind(app)
        app.unmount = () => { unmount(); change() }
        await openAgain(server.fetch, plan)
      }
      else {
        await other!.trigger('click')
        await settle()
        release()
        await calm()
        change()
        await calm()
        await here!.trigger('click')
      }
      await until(() => wrapper!.find('.ProseMirror').exists() && text().includes('twelve canes') && text().includes('on Friday'))
      await calm()
      expect(server.body(plan)).not.toContain('twelve canes')
      refusePage = undefined
      caretAfter('twelve canes')
      type(' of bamboo')
      await until(() => server.body(plan).includes('Buy string and twelve canes of bamboo.'))
      await until(() => !wrapper!.find('.note').text().includes('Could not save'))
      expect(server.body(plan)).toContain('Call Jonas on Friday.')
      await wrapper!.find('.add-other').trigger('click')
      await until(() => server.body(plan).includes('hemp'))
      expect(server.body(plan).split('\n---\n').at(-1)).toBe(PAGE.replace('Buy string.', 'Buy string and twelve canes of bamboo.\n\nBuy string of hemp.').replace('Call Jonas.', 'Call Jonas on Friday.'))
      expect(Object.keys(window.localStorage).filter(name => name.startsWith('folio-docs-left:'))).toEqual([])
    })

    it('brings the last words back when the save is refused only after Docs opened again, on another page (HYP-433)', async () => {
      const { server, plan } = await start(30)
      const toOther = () => wrapper!.findAll('.page-link').find(link => !link.classes('current'))!.trigger('click')
      await toOther()
      const address = decodeURIComponent(window.location.hash.slice(1))
      await toOther()
      await until(() => wrapper!.find('.ProseMirror').exists() && text().includes('Buy string'))
      let release = () => {}
      const sent = new Promise<void>((resolve) => { release = resolve })
      holdRequest = request => request.method === 'PUT' && request.url === plan ? sent : undefined
      refusePage = plan
      caretAfter('Buy string')
      type(' and twelve canes')
      window.dispatchEvent(new Event('pagehide'))
      for (let i = 0; i < 20; i++) await settle()
      await openAgain(server.fetch, address, '.ProseMirror')
      release()
      for (let i = 0; i < 20; i++) await settle()
      expect(server.body(plan)).not.toContain('twelve canes')
      refusePage = undefined
      await toOther()
      await until(() => server.body(plan).includes('Buy string and twelve canes.'))
      await until(() => Object.keys(window.localStorage).every(name => !name.startsWith('folio-docs-left:')))
    })

    it('does not bring words back that were stored after all, though another app took them out since (HYP-433)', async () => {
      const { server, plan } = await start(30)
      const [here, other] = [true, false].map(current => wrapper!.findAll('.page-link').find(link => link.classes('current') === current)!)
      caretAfter('Buy string')
      type(' and twelve canes')
      await other!.trigger('click')
      await until(() => server.body(plan).includes('twelve canes'))
      for (let i = 0; i < 10; i++) await settle()
      server.change(plan, { body: server.body(plan).replace(' and twelve canes', '') })
      for (let i = 0; i < 20; i++) await settle()
      await here!.trigger('click')
      for (let i = 0; i < 20; i++) await settle()
      expect(text()).not.toContain('twelve canes')
      expect(server.body(plan)).not.toContain('twelve canes')
      expect(wrapper!.find('.note').exists()).toBe(false)
    })

    it.each(['another page and back', 'closed and opened'])('leaves words typed offline on the page when they are refused after %s', async (how) => {
      const { server, plan } = await start(30)
      const [here, other] = [true, false].map(current => wrapper!.findAll('.page-link').find(link => link.classes('current') === current)!)
      network.online = false
      caretAfter('Buy string')
      type(' and twelve canes')
      await until(() => wrapper!.find('.save-state').text() === 'Saved on this device')
      if (how === 'closed and opened') await openAgain(server.fetch, plan)
      else {
        await other!.trigger('click')
        await settle()
        await here!.trigger('click')
      }
      await until(() => wrapper!.find('.ProseMirror').exists() && text().includes('twelve canes'))
      refusePage = plan
      network.online = true
      network.notifyOnline()
      await until(() => wrapper!.find('.note').exists())
      for (let i = 0; i < 20; i++) await settle()
      expect(text()).toContain('Buy string and twelve canes.')
      refusePage = undefined
      caretAfter('twelve canes')
      type(' of bamboo')
      await until(() => server.body(plan).includes('Buy string and twelve canes of bamboo.'))
    })

    it.each([['before', true], ['together with', false]])('stores what another app wrote after a refused save, when it came %s the next words', async (_when, first) => {
      const { server, plan } = await start(30)
      refusePage = plan
      caretAfter('Buy string')
      type(' and twelve canes')
      await until(() => wrapper!.find('.note').exists())
      server.change(plan, { body: server.body(plan).replace('Call Jonas.', 'By noon: call Jonas.') })
      if (first) await until(() => text().includes('By noon'))
      refusePage = undefined
      type(' of bamboo')
      await until(() => server.body(plan).includes('of bamboo') && !wrapper!.find('.note').exists())
      expect(server.body(plan).split('\n---\n').at(-1)).toBe(PAGE.replace('Buy string.', 'Buy string and twelve canes of bamboo.').replace('Call Jonas.', 'By noon: call Jonas.'))
    })

    it.each([['a space', () => type(' and '), 'canes', 'Buy string. and canes'], ['a line break', () => {
      const { state, dispatch } = view()
      dispatch(state.tr.replaceSelectionWith(state.schema.nodes.hardbreak!.create()))
    }, 'And canes', 'Buy string.\\\nAnd canes']])('keeps %s at the caret when another app changes another line', async (_what, end, more, line) => {
      const { server, plan } = await start(30)
      caretAfter('Buy string.')
      end()
      for (const day of ['Friday', 'Monday', 'Tuesday']) {
        server.change(plan, { body: server.body(plan).replace(/Call Jonas.*/, `Call Jonas on ${day}.`) })
        await until(() => text().includes(day))
      }
      type(more)
      await until(() => server.body(plan).includes('anes'))
      expect(server.body(plan)).toContain(`\n\n${line}\n\nCall Jonas on Tuesday.`)
    })

    it('puts the other text under its line when the person typed on in it, and only its newest version', async () => {
      const { server, plan } = await start(30)
      caretAfter('Buy string')
      type(' a')
      for (const theirs of ['Buy wire and.', 'Buy wire and two rolls.', 'Buy wire and two rolls of tape.']) {
        server.change(plan, { body: server.body(plan).replace(/Buy .*/, theirs) })
        for (let i = 0; i < 6; i++) {
          type(' x')
          await settle()
        }
        for (let i = 0; i < 20; i++) await settle()
      }
      type(' end')
      await wrapper!.find('.note .add-other').trigger('click')
      await until(() => / end\.\n/.test(server.body(plan)) && server.body(plan).includes('tape'))
      expect(server.body(plan).split('\n---\n').at(-1)).toMatch(/\n\nBuy string a( x)+ end\.\n\nBuy wire and two rolls of tape\.\n\nCall Jonas\./)
      expect(server.body(plan)).not.toContain('Buy wire and.')
    })

    it('keeps the other text with its page while another page is open', async () => {
      const { server, plan } = await start()
      server.change(plan, { body: PAGE.replace('Buy string.', 'Buy wire.') })
      caretAfter('Buy string')
      type(' and twelve canes')
      await until(() => wrapper!.find('.add-other').exists())
      const [here, other] = [true, false].map(current => wrapper!.findAll('.page-link').find(link => link.classes('current') === current)!)
      await other!.trigger('click')
      for (let i = 0; i < 5; i++) await settle()
      expect(wrapper!.find('.note').exists()).toBe(false)
      await here!.trigger('click')
      await until(() => wrapper!.find('.add-other').exists() && wrapper!.findComponent(Editor).vm.view() !== undefined)
      await wrapper!.find('.note .add-other').trigger('click')
      await until(() => server.body(plan).includes('Buy string and twelve canes.\n\nBuy wire.'))
    })

    it('ticks no to-do because the other app ticked its line, also when the person wrote meanwhile', async () => {
      const { server, plan, todo } = await openGarden(30, [], ({ server, plan }) => {
        const first = [...server.resources].find(([, r]) => r.kind === 'file' && String(r.body).includes('PotentialActionStatus'))![0]
        server.resources.get(plan)!.body = `${PAGE}\n- [ ] [Order it](${first}#todo)\n`
      }).then(story => ({ ...story, todo: [...story.server.resources].find(([, r]) => r.kind === 'file' && String(r.body).includes('PotentialActionStatus'))![0] }))
      const before = server.body(todo)
      caretAfter('Buy string')
      type(' and')
      server.change(plan, { body: server.body(plan).replace('- [ ]', '- [x]') })
      await until(() => server.body(plan).includes('Buy string and.'))
      expect(server.body(todo)).toBe(before)
    })

    it('keeps the last words when the person opens another page at once', async () => {
      const { server, plan } = await start()
      caretAfter('Buy string')
      type(' and twelve canes')
      const other = wrapper!.findAll('.page-link').find(link => !link.classes('current'))!
      await other.trigger('click')
      await until(() => server.body(plan).includes('twelve canes'))
    })
  })

  it('keeps a change on this device while offline and stores it when the connection is back', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { server, plan } = await openGarden()
    server.offline = true
    await wrapper!.find('ins.tc-ins').trigger('click')
    await wrapper!.find('.suggestion-popover .primary').trigger('click')
    await vi.advanceTimersByTimeAsync(1000)
    await settle()
    expect(server.body(plan)).toContain('before March')
    expect(wrapper!.find('.save-state').text()).toBe('Saved on this device')
    server.offline = false
    network.notifyOnline()
    for (let i = 0; i < 40 && server.body(plan).includes('before March'); i++) await settle()
    expect(server.body(plan)).not.toContain('before March')
    for (let i = 0; i < 40 && wrapper!.find('.save-state').text() !== 'Saved'; i++) await settle()
    expect(wrapper!.find('.save-state').text()).toBe('Saved')
  })

  it('adds a picture from Hypersona to the page, by its address, and writes nothing to the picture', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { server, plan, shed } = await openGarden()
    await wrapper!.find('.more .icon-button').trigger('click')
    await wrapper!.find('.more-menu .add-picture').trigger('click')
    for (let i = 0; i < 40 && !wrapper!.find('.cell').exists(); i++) await settle()
    expect(wrapper!.find('.cell-name').text()).toBe('shed-roof.png')
    await wrapper!.find('#alt-text').setValue('The new shed roof')
    await wrapper!.find('.insert').trigger('click')
    await settle()
    expect(wrapper!.find('.cell').exists()).toBe(false)
    await vi.advanceTimersByTimeAsync(1000)
    for (let i = 0; i < 40 && !server.body(plan).includes(shed); i++) await settle()
    expect(server.body(plan)).toContain(`![The new shed roof](${shed})`)
    expect(writes(server).filter(w => w.includes(shed))).toEqual([])
  })

  it('on a phone, shows the bar of frame 467:8946 and goes back to the pages and the apps', async () => {
    onPhone()
    await openGarden()
    const page = wrapper!
    const bar = page.find('.docs-phone-bar')
    expect(bar.find('.docs-phone-back').text()).toBe('Garden')
    expect(bar.find('.docs-phone-back svg').exists()).toBe(true)
    expect(page.find('.folio').classes()).toContain('phone-main')
    // The page menu lives in the phone bar, since the shell's top bar is hidden.
    await bar.find('.more [aria-label=More]').trigger('click')
    expect(bar.find('.more-menu .link-todos').exists()).toBe(true)
    // Share sits in this menu on a phone (round v235, 1253:324) and opens its bottom sheet. Its list of shares is not
    // served here: answer it as off, as a server without sharing does.
    const real = globalThis.fetch
    vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) =>
      String(input instanceof Request ? input.url : input).includes('/shared-by-me') ? Promise.resolve(new Response(null, { status: 404 })) : real(input, init))
    await bar.find('.more-menu .menu-share').trigger('click')
    await settle()
    expect(document.querySelector('.share-panel h2')?.textContent).toBe('Share Garden plan for spring')
    document.querySelector<HTMLElement>('.phone-sheet button[aria-label="Close"], .sheet-close')?.click()
    await settle()
    await bar.find('.more [aria-label=More]').trigger('click')
    await bar.find('.docs-phone-back').trigger('click')
    expect(page.find('.folio').classes()).toContain('phone-side')
    expect(page.findAll('.folio-apps .folio-nav-name').map(a => a.text())).toEqual(['Home', 'To-dos', 'Slides', 'Memories'])
    const other = page.findAll('.page-link').find(b => b.text() === 'Shed checklist')!
    await other.trigger('click')
    await settle()
    expect(page.find('.folio').classes()).toContain('phone-main')
    expect(page.find('.page-title').text()).toBe('Shed checklist')
  })

  it('opens a new page when Home or another part sent the person for one, and Home then knows the page', async () => {
    const story = garden()
    window.location.hash = 'new'
    network = new Network()
    device = { store: new MemoryStore(), outbox: new MemoryStore() }
    const sync = { ...device, leaderElection, onlineDetector: network, broadcast: false, live: false, refreshEvery: 0 }
    wrapper = mount(docsHarness(story.server.fetch, sync).Harness, { attachTo: document.body })
    for (let i = 0; i < 100 && !wrapper.find('.page-link').exists(); i++) await settle()
    await wrapper.get('textarea.page-title').setValue('Seeds to order')
    await wrapper.get('textarea.page-title').trigger('keydown', { key: 'Enter' })
    await settle()
    expect(wrapper.get('.page-title').text()).toBe('Seeds to order')
    const made = [...story.server.resources].find(([iri]) => story.server.body(`${iri}/meta`)?.includes('Seeds to order'))![0]
    await vi.waitFor(() => expect(JSON.parse(window.localStorage.getItem('folio.recent.home') ?? '[]')[0]).toBe(made))
  })

  describe('deleting a page', () => {
    const HELD = `folio-docs-held:${PERSONA}`
    const toast = () => wrapper!.find('.docs-toast')
    const titles = () => wrapper!.findAll('.page-link').map(link => link.text())
    /** Deletes the open page from its menu, with the clock in the test's hands from there. */
    async function remove() {
      await wrapper!.get('.more .icon-button').trigger('click')
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true })
      await wrapper!.get('.more-menu .danger').trigger('click')
      await settle()
    }

    it('takes the page away at once and offers Undo, and deletes it when the note goes', async () => {
      const { server, plan } = await openGarden()
      await remove()
      expect(toast().text()).toContain('Deleted “Garden plan for spring”')
      expect(toast().get('.toast-action').text()).toBe('Undo')
      expect(titles()).not.toContain('Garden plan for spring')
      expect(wrapper!.get('.page-title').text()).not.toBe('Garden plan for spring')
      expect(server.resources.has(plan)).toBe(true)
      expect(writes(server)).toEqual([])
      await vi.advanceTimersByTimeAsync(6000)
      await vi.waitFor(() => expect(server.resources.has(plan)).toBe(false))
      expect(toast().exists()).toBe(false)
    })

    it('brings the page back on Undo, with its address and what was typed last', async () => {
      const { server, plan } = await openGarden()
      const view = (wrapper!.findComponent(Editor).vm as unknown as { view: () => EditorView }).view()
      view.dispatch(view.state.tr.insertText('Just before. ', 1))
      await remove()
      await toast().get('.toast-action').trigger('click')
      await settle()
      expect(toast().exists()).toBe(false)
      expect(wrapper!.get('.page-title').text()).toBe('Garden plan for spring')
      expect(wrapper!.get('.ProseMirror').text()).toContain('Just before. This year')
      await vi.advanceTimersByTimeAsync(10_000)
      await settle()
      expect(server.body(plan)).toContain('Just before. This year')
      expect(writes(server).filter(write => write.startsWith('DELETE'))).toEqual([])
      expect(window.localStorage.getItem(HELD)).toBeNull()
    })

    it('deletes the page on the next visit when the tab was closed while Undo showed', async () => {
      const { plan } = await openGarden()
      await remove()
      window.dispatchEvent(new Event('pagehide'))
      await settle()
      expect(toast().exists()).toBe(false)
      expect(Object.keys(JSON.parse(window.localStorage.getItem(HELD)!) as object)).toEqual([plan])
      wrapper!.unmount()
      // The device kept nothing else: the story starts over with the page as it was, as after a delete that came too late.
      const again = await openGarden(0, [], ({ server }) => expect(server.resources.has(plan)).toBe(true), '.page-title')
      expect(titles()).not.toContain('Garden plan for spring')
      await vi.advanceTimersByTimeAsync(10_000)
      await vi.waitFor(() => expect(again.server.resources.has(plan)).toBe(false))
      await vi.advanceTimersByTimeAsync(2000)
      expect(window.localStorage.getItem(HELD)).toBeNull()
    })

    it('deletes it once the connection is back when the person was offline, and undoes it offline too', async () => {
      const { server, plan } = await openGarden()
      server.offline = true
      await remove()
      await toast().get('.toast-action').trigger('click')
      await settle()
      expect(titles()).toContain('Garden plan for spring')
      await wrapper!.get('.more .icon-button').trigger('click')
      await wrapper!.get('.more-menu .danger').trigger('click')
      await vi.advanceTimersByTimeAsync(6000)
      await settle()
      expect(titles()).not.toContain('Garden plan for spring')
      expect(server.resources.has(plan)).toBe(true)
      server.offline = false
      network.notifyOnline()
      await vi.waitFor(() => expect(server.resources.has(plan)).toBe(false))
    })
  })

  describe('links to Folio Tasks and Folio Slides', () => {
    async function openLinked(refreshEvery = 0) {
      const story = await openGarden(refreshEvery)
      for (let i = 0; i < 40 && !wrapper!.find('.linked-todo .todo-list').text().includes('Garden tasks'); i++) await settle()
      return story
    }

    it('shows the linked list, the deck and the to-dos with their due tag and list, and writes nothing', async () => {
      const { server, deck } = await openLinked()
      const page = wrapper!
      expect(page.find('.linked-list').text()).toBe('Garden tasks· 4 linked')
      // Folio's own lists, decks and to-dos open in Folio itself, not in a new tab (THU-1435).
      for (const link of page.findAll('.linked-list, .linked-deck, .linked-todo')) expect(link.attributes('target')).toBeUndefined()
      expect(page.find('.linked-list').attributes('href')).toMatch(/^http:\/\/tasks\.test\/\?persona=persona-1#/)
      expect(page.find('.linked-deck').text()).toBe('Allotment season 2027')
      expect(page.find('.linked-deck').attributes('href')).toBe(`http://slides.test/?persona=persona-1#${encodeURIComponent(deck)}`)
      // In the order the person linked them, as the page's mentions keep them.
      const rows = page.findAll('.linked-todo')
      expect(rows.map(r => r.find('.todo-name').text())).toEqual(['Order seed potatoes', 'Plant the garlic', 'Dig over bed 2', 'Fix the rain barrel tap'])
      expect(rows.map(r => r.find('.due-tag').exists() ? r.find('.due-tag').classes().filter(c => c !== 'due-tag')[0] : undefined)).toEqual(['soon', 'later', undefined, undefined])
      expect(rows[2]!.classes()).toContain('done')
      expect(rows.every(r => r.find('.todo-list').text() === 'Garden tasks')).toBe(true)
      // The to-dos and the deck are not people: the People row shows only Anna.
      expect(page.findAll('.properties .mention').map(m => m.text())).toEqual(['Anna Peeters'])
      expect(page.find('.properties').text()).not.toContain('Tags')
      expect(writes(server)).toEqual([])
    })

    it('links and unlinks a to-do in the page metadata, and never writes the to-do', async () => {
      const { server, plan, other, todos } = await openLinked()
      await wrapper!.find('.more .icon-button').trigger('click')
      await wrapper!.find('.more-menu .link-todos').trigger('click')
      await settle()
      const row = (name: string) => wrapper!.findAll('.link-dialog .link-row').find(r => r.text().includes(name))!
      expect(wrapper!.findAll('.link-dialog h3').map(h => h.text())).toEqual(['Garden tasks', 'Lisbon in May'])
      await row('Book the train to Lisbon').find('[data-slot=switch]').trigger('click')
      await settle()
      for (let i = 0; i < 40 && !server.body(`${plan}/meta`).includes(other); i++) await settle()
      expect(server.body(`${plan}/meta`)).toContain(`<${other}>`)
      expect(wrapper!.findAll('.linked-list').map(l => l.text())).toEqual(['Garden tasks· 4 linked', 'Lisbon in May· 1 linked'])
      await row('Plant the garlic').find('[data-slot=switch]').trigger('click')
      await settle()
      for (let i = 0; i < 40 && server.body(`${plan}/meta`).includes(todos[1]!); i++) await settle()
      expect(server.body(`${plan}/meta`)).not.toContain(`<${todos[1]}>`)
      expect(wrapper!.find('.linked-list').text()).toBe('Garden tasks· 3 linked')
      expect(writes(server).filter(w => [...todos, other].some(t => w.endsWith(t)))).toEqual([])
    })

    it('names the lists in the folder Hypersona made for to-dos, which has another title (THU-1220)', async () => {
      await openGarden(0, [], ({ server, todos }) => {
        const home = server.folder(server.root, 'Todos')
        server.homes.set(TODO, home)
        const kitchen = server.folder(home, 'Kitchen')
        for (const todo of todos) server.resources.get(todo)!.parent = kitchen
        server.resources.get(todos[1]!)!.parent = home
      })
      for (let i = 0; i < 40 && !wrapper!.find('.linked-todo .todo-list').exists(); i++) await settle()
      expect(wrapper!.findAll('.linked-todo').map(row => row.find('.todo-list').text())).toEqual(['Kitchen', 'Inbox', 'Kitchen', 'Kitchen'])
      expect(wrapper!.findAll('.linked-list').map(list => list.text())).toEqual(['Kitchen· 3 linked', 'Inbox· 1 linked'])
    })

    it('links another deck in place of the one the page had', async () => {
      const { server, plan, deck, otherDeck } = await openLinked()
      await wrapper!.find('.more .icon-button').trigger('click')
      await wrapper!.find('.more-menu .link-deck').trigger('click')
      await settle()
      const linked = wrapper!.findAll('.link-dialog .deck-row').map(r => [r.find('.link-name').text(), r.attributes('aria-pressed')])
      expect(linked).toEqual([['Allotment season 2027', 'true'], ['Home renovation budget', 'false']])
      await wrapper!.findAll('.link-dialog .deck-row')[1]!.trigger('click')
      for (let i = 0; i < 40 && !server.body(`${plan}/meta`).includes(otherDeck); i++) await settle()
      expect(server.body(`${plan}/meta`)).toContain(`<${otherDeck}>`)
      expect(server.body(`${plan}/meta`)).not.toContain(`<${deck}>`)
      expect(wrapper!.find('.linked-deck').text()).toBe('Home renovation budget')
    })

    it('shows a to-do as Folio Tasks changed it', async () => {
      const { server, todos } = await openLinked(40)
      server.change(todos[3]!, { body: String(server.body(todos[3]!)).replace('PotentialActionStatus', 'CompletedActionStatus') })
      const row = () => wrapper!.findAll('.linked-todo').find(r => r.text().includes('Fix the rain barrel tap'))!
      for (let i = 0; i < 60 && !row().classes().includes('done'); i++) await settle()
      expect(row().classes()).toContain('done')
    })
  })

  describe('to-do lines that are Folio Tasks to-dos (round v56)', { timeout: 30000 }, () => {
    const view = () => (wrapper!.findComponent(Editor).vm as unknown as { view: () => EditorView }).view()
    const openPage = async (title: string) => {
      await wrapper!.findAll('.page-link').find(b => b.text() === title)!.trigger('click')
      for (let i = 0; i < 40 && wrapper!.find('.page-title').text() !== title; i++) await settle()
      for (let i = 0; i < 40 && (wrapper!.findComponent(Editor).vm as unknown as { view: () => EditorView | undefined }).view() === undefined; i++) await settle()
    }
    /** Puts the caret at the end of the first text that says `text`, as a click there does. */
    const caretAfter = (text: string) => {
      const v = view()
      let at = -1
      v.state.doc.descendants((node, pos) => {
        if (at < 0 && node.isText && node.text!.includes(text)) at = pos + node.text!.indexOf(text) + text.length
        return at < 0
      })
      v.dispatch(v.state.tr.setSelection(TextSelection.create(v.state.doc, at)))
    }
    const caretAtStart = () => {
      const v = view()
      v.dispatch(v.state.tr.setSelection(TextSelection.create(v.state.doc, 1)))
    }
    const type = (text: string) => {
      const v = view()
      v.dispatch(v.state.tr.insertText(text))
    }
    /** A page with one line that is the "Fix the rain barrel tap" to-do, and that mentions it. */
    const withLinePage = (story: ReturnType<typeof garden>) => {
      const folder = [...story.server.resources.keys()].find(iri => story.server.body(`${iri}/meta`).includes('"Garden"'))
      const page = story.server.file(folder, `## Jobs\n\n- [ ] [Fix the rain barrel tap](${story.todos[3]})\n`, 'text/markdown', ['https://hypersona.org/shapehub/docs/1.0.0#Document'])
      story.server.meta(page, `<${page}> <http://purl.org/dc/terms/conformsTo> <https://hypersona.org/shapehub/docs/1.0.0#Document> ; <http://purl.org/dc/terms/title> "Allotment jobs" ; <https://schema.org/mentions> <${story.todos[3]}> .`)
      return page
    }

    it('shows a line another app wrote as no to-do yet, and writes nothing on opening', async () => {
      const { server } = await openGarden()
      await openPage('Shed checklist')
      await settle()
      const line = wrapper!.find('.page-editor li[data-item-type="task"]')
      expect(line.classes()).toContain('todo-plain')
      expect(line.find('.todo-not-yet').text()).toBe('Not in Tasks yet')
      expect(writes(server)).toEqual([])
    })

    it.each(['New page', 'another page', 'another page and back'])('adds a line the person was in when they pressed %s, and links it on the page they left', async (way) => {
      vi.useFakeTimers({ shouldAdvanceTime: true })
      const { server } = await openGarden()
      await openPage('Shed checklist')
      const page = [...server.resources.keys()].find(iri => server.body(`${iri}/meta`).includes('"Shed checklist"'))!
      wrapper!.findComponent(Editor).vm.focus()
      caretAfter('Measure the roof')
      type(' and the gutter')
      if (way === 'New page') await wrapper!.find('.folio-add').trigger('click')
      else await wrapper!.findAll('.page-link').find(b => b.text() === 'Garden plan for spring')!.trigger('click')
      if (way === 'another page and back') await openPage('Shed checklist')
      const added = () => [...server.resources.keys()].find(iri => !iri.endsWith('/meta') && server.body(iri).includes('Measure the roof and the gutter') && server.body(iri).includes('actionStatus'))
      for (let i = 0; i < 60 && (added() === undefined || !server.body(`${page}/meta`).includes(added()!)); i++) {
        await vi.advanceTimersByTimeAsync(800)
        await settle()
      }
      expect(added()).toBeDefined()
      expect(server.body(page)).toContain(`[Measure the roof and the gutter](${added()})`)
      expect(server.body(`${page}/meta`)).toContain(added()!)
    })

    it('leaves every row of a table as it is when the person types elsewhere on the page', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true })
      const { server } = await openGarden()
      const page = [...server.resources.keys()].find(iri => server.body(`${iri}/meta`).includes('"Shed checklist"'))!
      const table = '| Bed | What grows there |\n| - | - |\n| 1 | Garlic |\n| 2 | Beans and peas |\n'
      server.change(page, { body: `${server.body(page).trimEnd()}\n\n${table}` })
      await openPage('Shed checklist')
      caretAfter('Measure the roof')
      type(' first')
      for (let i = 0; i < 20 && !server.body(page).includes('first'); i++) {
        await vi.advanceTimersByTimeAsync(400)
        await settle()
      }
      expect(server.body(page)).toContain('Measure the roof first')
      expect(server.body(page)).toContain(table)
    })

    // HYP-472: the to-do has no address before there is a connection, and the line waited only as long as a flush takes.
    describe('a line typed without a connection', () => {
      const offline = async (words: string, tabs?: 'two') => {
        vi.useFakeTimers({ shouldAdvanceTime: true })
        const { server } = await openGarden(0, [], undefined, undefined, tabs)
        await openPage('Shed checklist')
        const page = [...server.resources.keys()].find(iri => server.body(`${iri}/meta`).includes('"Shed checklist"'))!
        server.offline = true
        network.online = false
        wrapper!.findComponent(Editor).vm.focus()
        caretAfter('Measure the roof')
        type(words)
        caretAtStart()
        await pass(2000)
        expect(wrapper!.text()).not.toContain('could not add the to-do')
        const todos = () => [...server.resources.keys()].filter(iri => !iri.endsWith('/meta') && server.body(iri).includes('Measure the roof') && server.body(iri).includes('actionStatus'))
        /** The connection comes back, and there is time until `done`. */
        const back = async (done: () => boolean) => {
          server.offline = false
          network.online = true
          network.notifyOnline()
          for (let i = 0; i < 40 && !done(); i++) await pass(800)
        }
        const online = async (name: string) => {
          await back(() => todos().length > 0 && server.body(page).includes(`[${name}](${todos()[0]})`) && server.body(todos()[0]!).includes(name) && server.body(`${page}/meta`).includes(todos()[0]!))
          expect(todos()).toHaveLength(1)
          expect(server.body(page)).toContain(`[ ] [${name}](${todos()[0]})`)
          expect(JSON.parse(server.body(todos()[0]!)).name).toBe(name)
          expect(server.body(`${page}/meta`)).toContain(todos()[0]!)
          expect(wrapper!.text()).not.toContain('could not add the to-do')
          expect(window.localStorage.getItem(linesKey(PERSONA))).toBeNull()
        }
        return { server, page, todos, back, online }
      }
      const pass = async (ms: number) => {
        await vi.advanceTimersByTimeAsync(ms)
        await settle()
      }
      const other = () => wrapper!.findAll('.page-link').find(b => b.text() === 'Garden plan for spring')!.trigger('click')

      it('links to its to-do once the connection is back, and a later change renames that one', async () => {
        const { online } = await offline(' and the gutter')
        caretAfter('and the gutter')
        type(' today')
        caretAtStart()
        await pass(1000)
        await online('Measure the roof and the gutter today')
      })

      it('links on the page the person left', async () => {
        const { online } = await offline(' and the gutter')
        await other()
        await pass(1000)
        await online('Measure the roof and the gutter')
      })

      it('links after the person came back and typed on in it', async () => {
        const { online } = await offline(' and the gutter')
        await other()
        await pass(1000)
        await openPage('Shed checklist')
        caretAfter('and the gutter')
        type(' today')
        caretAtStart()
        await pass(1000)
        await online('Measure the roof and the gutter today')
      })

      it('links on the page left after the person came back and typed on in it', async () => {
        const { online } = await offline(' and the gutter')
        await other()
        await openPage('Shed checklist')
        caretAfter('and the gutter')
        type(' today')
        await other()
        await pass(1000)
        await online('Measure the roof and the gutter today')
      })

      it.each([['the same page', true], ['another page', false]])('links after Folio was closed and opened again on %s', async (_where, same) => {
        const { server, page, online } = await offline(' and the gutter')
        const plan = [...server.resources.keys()].find(iri => server.body(`${iri}/meta`).includes('"Garden plan for spring"'))!
        await openAgain(server.fetch, same ? page : plan, '.ProseMirror')
        await pass(1000)
        await online('Measure the roof and the gutter')
      })

      /** Ticks the line that waits, as a press on its tick does. */
      const tickIt = () => {
        const v = view()
        v.state.doc.descendants((node, pos) => {
          if (node.type.name === 'list_item' && node.textContent.includes('and the gutter')) v.dispatch(v.state.tr.setNodeAttribute(pos, 'checked', true))
        })
      }

      it.each([['open', true], ['left', false]])('takes a tick made meanwhile along to the to-do, on a page that is %s', async (_how, stays) => {
        const { server, page, todos, back } = await offline(' and the gutter')
        tickIt()
        await pass(1000)
        if (!stays) await other()
        await pass(1000)
        await back(() => todos().length > 0 && server.body(todos()[0]!).includes('"CompletedActionStatus"') && server.body(page).includes(todos()[0]!))
        expect(server.body(page)).toContain(`[x] [Measure the roof and the gutter](${todos()[0]})`)
        expect(JSON.parse(server.body(todos()[0]!)).actionStatus).toBe('CompletedActionStatus')
      })

      it('leaves a to-do done that was ticked in Folio Tasks before its line has the link', async () => {
        const { server, page, todos, back } = await offline(' and the gutter')
        // Another tab has the line, and has not linked it yet when the to-do is stored and ticked.
        window.localStorage.setItem(linesKey(PERSONA), window.localStorage.getItem(linesKey(PERSONA))!.replace(/"tab":"[^"]*"/, '"tab":"another"'))
        vi.spyOn(navigator, 'locks', 'get').mockReturnValue({ request: async () => undefined, query: async () => ({ held: [{ name: 'another' }], pending: [] }) } as unknown as LockManager)
        await back(() => todos().length > 0)
        wrapper!.findComponent(Editor).vm.$emit('tick', todos()[0], true)
        for (let i = 0; i < 40 && !server.body(todos()[0]!).includes('CompletedActionStatus'); i++) await pass(800)
        expect(server.body(page)).not.toContain(todos()[0]!)
        vi.restoreAllMocks()
        for (let i = 0; i < 40 && !server.body(page).includes(todos()[0]!); i++) await pass(800)
        await pass(3000)
        expect(JSON.parse(server.body(todos()[0]!)).actionStatus).toBe('CompletedActionStatus')
        expect(server.body(page)).toContain(`[x] [Measure the roof and the gutter](${todos()[0]})`)
      })

      it.each([
        ['brackets', ' and [2] gutters', 'Measure the roof and \\[2\\] gutters'],
        ['signs', ' ~ 50% \\ #tag *go*', undefined],
      ])('links a line with %s on the page the person left', async (_what, words, link) => {
        const { server, page, todos, back } = await offline(words)
        await other()
        await pass(1000)
        await back(() => todos().length > 0 && server.body(page).includes(todos()[0]!))
        if (link !== undefined) expect(server.body(page)).toContain(`[ ] [${link}](${todos()[0]})`)
        await openPage('Shed checklist')
        expect(wrapper!.findAll('.page-editor li[data-item-type="task"]').find(line => line.text().includes(`Measure the roof${words}`))!.classes()).not.toContain('todo-plain')
      })

      describe('with Folio open in two tabs', () => {
        beforeEach(() => void vi.spyOn(navigator, 'locks', 'get').mockReturnValue(browserLocks()))
        afterEach(() => void vi.restoreAllMocks())
        /** Docs in a second tab, on `page`. */
        const secondTab = async (server: StandIn, page: string) => {
          const first = wrapper!
          window.location.hash = encodeURIComponent(page)
          const sync = { ...device, onlineDetector: network, live: false, refreshEvery: 0 }
          wrapper = mount(docsHarness(refusingTodoCreates(server.fetch), sync).Harness, { attachTo: document.body })
          for (let i = 0; i < 100 && !wrapper.find('.ProseMirror').exists(); i++) await pass(50)
          return first
        }
        const plan = (server: StandIn) => [...server.resources.keys()].find(iri => server.body(`${iri}/meta`).includes('"Garden plan for spring"'))!

        it.each([['the same page', true], ['another page', false]])('leaves the line to the tab it was typed in, with the other on %s', async (_where, same) => {
          const { server, page, online } = await offline(' and the gutter', 'two')
          const first = await secondTab(server, same ? page : plan(server))
          await pass(20_000)
          expect(window.localStorage.getItem(linesKey(PERSONA))).not.toBeNull()
          await online('Measure the roof and the gutter')
          first.unmount()
        })

        it('links it in the other tab when the one it was typed in is closed', async () => {
          const { server, online } = await offline(' and the gutter', 'two')
          const first = await secondTab(server, plan(server))
          first.unmount()
          await pass(1000)
          await online('Measure the roof and the gutter')
        })

        it('no longer waits for a to-do that is gone, once no other tab can have it', async () => {
          const { server } = await openGarden()
          vi.useFakeTimers({ shouldAdvanceTime: true })
          const others = [hold('folio-tab this'), hold('folio-tab other')]
          const note = JSON.stringify({ line: { page: plan(server), todo: 'urn:uuid:gone', name: 'Gone', text: 'Gone', tab: 'a closed one' } })
          window.localStorage.setItem(linesKey(PERSONA), note)
          await openAgain(server.fetch, plan(server), '.ProseMirror')
          await pass(30_000)
          expect(window.localStorage.getItem(linesKey(PERSONA))).toBe(note)
          others[1]!.release()
          await pass(5000)
          expect(window.localStorage.getItem(linesKey(PERSONA))).toBeNull()
        })
      })

      it('says it when Hypersona refuses the to-do, and leaves the line as it is', async () => {
        const { server, page } = await offline(' and the gutter')
        refuseTodoCreates = true
        server.offline = false
        network.online = true
        network.notifyOnline()
        for (let i = 0; i < 40 && !wrapper!.find('.note').exists(); i++) await pass(800)
        expect(wrapper!.find('.note').text()).toContain('could not add the to-do')
        expect(server.body(page)).toContain('[ ] Measure the roof and the gutter')
        expect(window.localStorage.getItem(linesKey(PERSONA))).toBeNull()
      })
    })

    it('adds a line the person changed to the Folio Tasks Inbox, links the line to it, and mentions it', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true })
      const { server } = await openGarden()
      await openPage('Shed checklist')
      const page = [...server.resources.keys()].find(iri => server.body(`${iri}/meta`).includes('"Shed checklist"'))!
      caretAfter('Measure the roof')
      type(' and the gutter')
      caretAtStart()
      const inbox = [...server.resources.keys()].find(iri => server.body(`${iri}/meta`).includes(`"${TASKS_HOME}"`))!
      let added: string | undefined
      for (let i = 0; i < 60 && added === undefined; i++) {
        await vi.advanceTimersByTimeAsync(800)
        await settle()
        added = [...server.resources.keys()].find(iri => !iri.endsWith('/meta') && String(server.body(iri)).includes('Measure the roof and the gutter') && String(server.body(iri)).includes('actionStatus'))
      }
      // Added directly in the To-dos folder of Folio Tasks: its Inbox.
      expect(writes(server)).toContain(`POST ${inbox}`)
      expect(added).toBeDefined()
      expect(server.body(added!)).toContain('PotentialActionStatus')
      expect(server.body(`${added}/meta`)).toContain(TODO)
      for (let i = 0; i < 60 && !server.body(page).includes(added!); i++) {
        await vi.advanceTimersByTimeAsync(800)
        await settle()
      }
      expect(server.body(page)).toMatch(new RegExp(`[*-] \\[ \\] \\[Measure the roof and the gutter\\]\\(${added!.replace(/[.]/g, '\\.')}\\)`))
      for (let i = 0; i < 40 && !server.body(`${page}/meta`).includes(added!); i++) await settle()
      expect(server.body(`${page}/meta`)).toContain(`<${added}>`)
      expect(wrapper!.find('.docs-toast').text()).toContain('Added “Measure the roof and the gutter” to Folio Tasks, Inbox')
      const line = wrapper!.find('.page-editor li[data-item-type="task"]')
      expect(line.classes()).toContain('todo-linked')
      expect(line.find('.todo-list').text()).toBe('Inbox')
    })

    // THU-549: the person changes the line while its to-do is still being added (slow or offline). The line is found by
    // the key set when the add started, not by its text: it links to that to-do, which takes the new text, and leaving
    // the line again adds no second one.
    it('links a line changed while its to-do is being added to that to-do, which takes the new text', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true })
      const { server } = await openGarden()
      await openPage('Shed checklist')
      const page = [...server.resources.keys()].find(iri => server.body(`${iri}/meta`).includes('"Shed checklist"'))!
      let release: () => void = () => undefined
      const gate = new Promise<void>(resolve => { release = resolve })
      let held = false
      holdRequest = async (request) => {
        if (held || request.method !== 'POST' || !(await request.text()).includes('Measure the roof and the gutter')) return
        held = true
        await gate
      }
      caretAfter('Measure the roof')
      type(' and the gutter')
      caretAtStart()
      for (let i = 0; i < 60 && !held; i++) {
        await vi.advanceTimersByTimeAsync(100)
        await settle()
      }
      expect(held).toBe(true)
      // While the to-do is on its way: the person adds to the line and leaves it again.
      caretAfter('and the gutter')
      type(' today')
      caretAtStart()
      await vi.advanceTimersByTimeAsync(800)
      await settle()
      release()

      const todos = () => [...server.resources.keys()].filter(iri => !iri.endsWith('/meta') && String(server.body(iri)).includes('Measure the roof') && String(server.body(iri)).includes('actionStatus'))
      for (let i = 0; i < 80 && !(todos().length === 1 && String(server.body(todos()[0]!)).includes('gutter today') && server.body(page).includes(todos()[0]!)); i++) {
        await vi.advanceTimersByTimeAsync(800)
        await settle()
      }
      expect(todos()).toHaveLength(1)
      const added = todos()[0]!
      expect(JSON.parse(server.body(added)).name).toBe('Measure the roof and the gutter today')
      expect(server.body(page)).toMatch(new RegExp(`[*-] \\[ \\] \\[Measure the roof and the gutter today\\]\\(${added.replace(/[.]/g, '\\.')}\\)`))
      expect(wrapper!.find('.page-editor li[data-item-type="task"]').classes()).toContain('todo-linked')
    })

    it('ticks the to-do from its line, and the line follows', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true })
      let page = ''
      const { server, todos } = await openGarden(0, [], (story) => { page = withLinePage(story) })
      await openPage('Allotment jobs')
      for (let i = 0; i < 40 && !wrapper!.find('li.todo-linked').exists(); i++) await settle()
      const line = wrapper!.find('li.todo-linked')
      expect(line.attributes('data-todo')).toBe(todos[3])
      expect(line.find('.todo-list').text()).toBe('Garden tasks')
      // The to-do shows once, on its line, not again after the page.
      expect(wrapper!.findAll('.linked-todo').map(r => r.find('.todo-name').text())).not.toContain('Fix the rain barrel tap')
      await line.trigger('click', { clientX: -100 })
      for (let i = 0; i < 60 && !server.body(todos[3]!).includes('CompletedActionStatus'); i++) {
        await vi.advanceTimersByTimeAsync(800)
        await settle()
      }
      expect(server.body(todos[3]!)).toContain('CompletedActionStatus')
      for (let i = 0; i < 60 && !server.body(page).includes('- [x]'); i++) {
        await vi.advanceTimersByTimeAsync(800)
        await settle()
      }
      expect(server.body(page)).toContain(`[x] [Fix the rain barrel tap](${todos[3]})`)
    })

    // HYP-475: every change of the to-dos put the last stored name back in the line, over the words typed since.
    it.each([['words', ' today'], ['a space', ' ']])('keeps %s typed on in the line while the to-dos change', async (_what, more) => {
      vi.useFakeTimers({ shouldAdvanceTime: true })
      let page = ''
      const { server, todos } = await openGarden(40, [], (story) => { page = withLinePage(story) })
      const pass = async (ms: number) => {
        await vi.advanceTimersByTimeAsync(ms)
        await settle()
      }
      const line = () => view().state.doc.textContent
      await openPage('Allotment jobs')
      caretAfter('tap')
      type(' and hose')
      for (let i = 0; i < 40 && !server.body(todos[3]!).includes('tap and hose'); i++) await pass(200)
      type(more)
      // Another to-do is renamed, and this one is done, in Folio Tasks.
      server.change(todos[2]!, { body: server.body(todos[2]!).replace('Dig over bed 2', 'Dig over bed 3') })
      server.change(todos[3]!, { body: server.body(todos[3]!).replace('PotentialActionStatus', 'CompletedActionStatus') })
      for (let i = 0; i < 60 && !wrapper!.find('.page-editor li[data-checked="true"]').exists(); i++) await pass(10)
      expect(line()).toContain(`tap and hose${more}`)
      await pass(2000)
      expect(line()).toContain(`tap and hose${more}`)
      type('!')
      for (let i = 0; i < 40 && !server.body(todos[3]!).includes('!'); i++) await pass(200)
      expect(JSON.parse(server.body(todos[3]!))).toMatchObject({ name: `Fix the rain barrel tap and hose${more}!`, actionStatus: 'CompletedActionStatus' })
      expect(server.body(page)).toContain(`[x] [Fix the rain barrel tap](${todos[3]}) and hose${more}!`)
    })

    it('keeps what is typed on in a line that just got its link, and the to-do takes it', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true })
      const { server, todos } = await openGarden(40)
      const pass = async (ms: number) => {
        await vi.advanceTimersByTimeAsync(ms)
        await settle()
      }
      await openPage('Shed checklist')
      wrapper!.findComponent(Editor).vm.focus()
      caretAfter('Measure the roof')
      type(' today')
      caretAtStart()
      for (let i = 0; i < 200 && !wrapper!.find('li.todo-linked').exists(); i++) await pass(10)
      expect(wrapper!.find('li.todo-linked').text()).toContain('Measure the roof today')
      caretAfter('roof today')
      type(' and')
      // The to-dos change before the page is stored again.
      server.change(todos[2]!, { body: server.body(todos[2]!).replace('Dig over bed 2', 'Dig over bed 3') })
      const known = () => wrapper!.findComponent(Editor).props('todos')?.some(todo => todo.name === 'Dig over bed 3')
      for (let i = 0; i < 60 && known() !== true; i++) await pass(10)
      expect(known()).toBe(true)
      expect(view().state.doc.textContent).toContain('Measure the roof today and')
      type(' tomorrow')
      const added = () => [...server.resources.keys()].filter(iri => !iri.endsWith('/meta') && server.body(iri).includes('Measure the roof') && server.body(iri).includes('actionStatus'))
      for (let i = 0; i < 40 && !server.body(added()[0]!).includes('tomorrow'); i++) await pass(200)
      expect(added().map(iri => JSON.parse(server.body(iri)).name)).toEqual(['Measure the roof today and tomorrow'])
    })

    it('shows the tick and the name of a to-do that changed while its page was not open, and a change of the line keeps them', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true })
      let page = ''
      const { server, todos } = await openGarden(40, [], (story) => {
        page = withLinePage(story)
        story.server.change(story.todos[3]!, { body: story.server.body(story.todos[3]!).replace('PotentialActionStatus', 'CompletedActionStatus').replace('Fix the rain barrel tap', 'Fix the barrel tap') })
      })
      await openPage('Allotment jobs')
      for (let i = 0; i < 40 && !wrapper!.find('li.todo-linked').exists(); i++) await settle()
      expect(wrapper!.find('li.todo-linked').classes()).toContain('todo-done')
      expect(view().state.doc.textContent).toContain('Fix the barrel tap')
      caretAfter('tap')
      type(' too')
      for (let i = 0; i < 40 && !server.body(todos[3]!).includes('too'); i++) {
        await vi.advanceTimersByTimeAsync(800)
        await settle()
      }
      expect(JSON.parse(server.body(todos[3]!))).toMatchObject({ name: 'Fix the barrel tap too', actionStatus: 'CompletedActionStatus' })
      expect(server.body(page)).toContain('[x] [Fix the barrel tap]')
    })

    it('names the to-do of a line with bold and code without their marks, and the line keeps them', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true })
      let page = ''
      const { server, todos } = await openGarden(40, [], (story) => {
        page = withLinePage(story)
        story.server.change(page, { body: story.server.body(page).replace('[Fix the rain barrel tap]', '[Fix the **rain** barrel `tap`]') })
      })
      await openPage('Allotment jobs')
      for (let i = 0; i < 40 && !wrapper!.find('li.todo-linked').exists(); i++) await settle()
      caretAfter('tap')
      type(' too')
      for (let i = 0; i < 40 && !(server.body(todos[3]!).includes('too') && server.body(page).includes('too')); i++) {
        await vi.advanceTimersByTimeAsync(800)
        await settle()
      }
      expect(JSON.parse(server.body(todos[3]!)).name).toBe('Fix the rain barrel tap too')
      expect(server.body(page)).toContain('[Fix the **rain** barrel `tap')
      expect(wrapper!.find('li.todo-linked strong').text()).toBe('rain')
      expect(view().state.doc.textContent).toContain('Fix the rain barrel tap too')
    })

    it('keeps what is typed after a line break in a line, and names the to-do by what is before it', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true })
      let page = ''
      const { server, todos } = await openGarden(40, [], (story) => { page = withLinePage(story) })
      await openPage('Allotment jobs')
      for (let i = 0; i < 40 && !wrapper!.find('li.todo-linked').exists(); i++) await settle()
      const said = async (words: string) => {
        for (let i = 0; i < 40 && !server.body(page).includes(words); i++) {
          await vi.advanceTimersByTimeAsync(800)
          await settle()
        }
        await vi.advanceTimersByTimeAsync(3000)
        await settle()
        expect(server.body(page)).toContain(words)
        expect(view().state.doc.textContent).toContain(words)
      }
      caretAfter('tap')
      view().dispatch(view().state.tr.replaceSelectionWith(view().state.schema.nodes.hardbreak!.create()))
      type('with tape')
      await said('with tape')
      type(' and string')
      await said('with tape and string')
      caretAfter('tap')
      type(' today')
      for (let i = 0; i < 20 && !server.body(todos[3]!).includes('today'); i++) {
        await vi.advanceTimersByTimeAsync(800)
        await settle()
      }
      expect(JSON.parse(server.body(todos[3]!)).name).toBe('Fix the rain barrel tap today')
      expect(server.body(page)).toContain('with tape and string')
    })

    it('keeps the bold of a line whose to-do gets another name elsewhere', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true })
      let page = ''
      const { server, todos } = await openGarden(40, [], (story) => {
        page = withLinePage(story)
        story.server.change(page, { body: story.server.body(page).replace('[Fix the rain barrel tap]', '[Fix the **rain** barrel tap]') })
        story.server.change(story.todos[3]!, { body: story.server.body(story.todos[3]!).replace('Fix the rain barrel tap', 'Fix the rain barrel and its tap 🚰') })
      })
      await openPage('Allotment jobs')
      for (let i = 0; i < 40 && !server.body(page).includes('its tap'); i++) {
        await vi.advanceTimersByTimeAsync(800)
        await settle()
      }
      expect(server.body(page)).toContain(`[Fix the **rain** barrel and its tap 🚰](${todos[3]!})`)
      for (const [from, to] of [['tap 🚰', 'tap 🚿'], [' and its tap 🚿', '']] as const) {
        server.change(todos[3]!, { body: server.body(todos[3]!).replace(from, to) })
        for (let i = 0; i < 60 && server.body(page).includes(from); i++) {
          await vi.advanceTimersByTimeAsync(800)
          await settle()
        }
        expect(server.body(page)).toContain(`[Fix the **rain** barrel${to === '' ? '' : ` and its ${to}`}](${todos[3]!})`)
      }
    })

    it('links only what is before a line break once the person leaves a line they broke in two', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true })
      let page = ''
      const { server, todos } = await openGarden(40, [], (story) => { page = withLinePage(story) })
      await openPage('Allotment jobs')
      for (let i = 0; i < 40 && !wrapper!.find('li.todo-linked').exists(); i++) await settle()
      caretAfter('Fix the rain ')
      view().dispatch(view().state.tr.replaceSelectionWith(view().state.schema.nodes.hardbreak!.create()))
      caretAtStart()
      for (let i = 0; i < 20 && !server.body(todos[3]!).includes('"Fix the rain"'); i++) {
        await vi.advanceTimersByTimeAsync(800)
        await settle()
      }
      expect(JSON.parse(server.body(todos[3]!)).name).toBe('Fix the rain')
      expect(server.body(page)).toMatch(new RegExp(String.raw`\[Fix the rain\]\(${todos[3]!}\) ?\\\n\s*barrel tap\n`))
      expect(wrapper!.find('.docs-toast').exists()).toBe(false)
    })

    it.each(['[Fix the rain barrel tap]', '[Fix the rain\n  barrel tap]'])('puts a name with a line end in it on one line, once: %j', async (line) => {
      vi.useFakeTimers({ shouldAdvanceTime: true })
      let page = ''
      const { server, todos } = await openGarden(40, [], (story) => {
        page = withLinePage(story)
        story.server.change(page, { body: story.server.body(page).replace('[Fix the rain barrel tap]', line) })
        story.server.change(story.todos[3]!, { body: story.server.body(story.todos[3]!).replace('Fix the rain barrel tap', 'Fix the rain\\nbarrel tap') })
      })
      await openPage('Allotment jobs')
      for (let i = 0; i < 20; i++) {
        await vi.advanceTimersByTimeAsync(800)
        await settle()
      }
      expect(server.body(page)).toContain(`- [ ] [Fix the rain barrel tap](${todos[3]!})\n`)
      expect(view().state.doc.textContent).toBe('JobsFix the rain barrel tap')
    })

    it('leaves a line its to-do when the person puts a line break at its start', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true })
      let page = ''
      const { server, todos } = await openGarden(40, [], (story) => { page = withLinePage(story) })
      await openPage('Allotment jobs')
      for (let i = 0; i < 40 && !wrapper!.find('li.todo-linked').exists(); i++) await settle()
      caretAfter('Fix')
      const { state } = view()
      view().dispatch(state.tr.setSelection(TextSelection.create(state.doc, state.selection.from - 3)))
      view().dispatch(view().state.tr.replaceSelectionWith(view().state.schema.nodes.hardbreak!.create()))
      caretAtStart()
      for (let i = 0; i < 10; i++) {
        await vi.advanceTimersByTimeAsync(800)
        await settle()
      }
      expect(server.body(page)).toContain(`[Fix the rain barrel tap](${todos[3]!})`)
      expect(wrapper!.find('li.todo-linked').text()).toContain('Fix the rain barrel tap')
      expect(wrapper!.find('.docs-toast').exists()).toBe(false)
      caretAfter('barrel tap')
      type(' today')
      for (let i = 0; i < 20 && !server.body(todos[3]!).includes('today'); i++) {
        await vi.advanceTimersByTimeAsync(800)
        await settle()
      }
      expect(JSON.parse(server.body(todos[3]!)).name).toBe('Fix the rain barrel tap today')
      expect(view().state.doc.textContent).toBe('Jobs\nFix the rain barrel tap today')
    })

    it('ticks and renames the line when Folio Tasks changes the to-do', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true })
      let page = ''
      const { server, todos } = await openGarden(40, [], (story) => { page = withLinePage(story) })
      await openPage('Allotment jobs')
      for (let i = 0; i < 40 && !wrapper!.find('li.todo-linked').exists(); i++) await settle()
      server.change(todos[3]!, { body: String(server.body(todos[3]!)).replace('PotentialActionStatus', 'CompletedActionStatus').replace('Fix the rain barrel tap', 'Fix the barrel tap') })
      for (let i = 0; i < 80 && !server.body(page).includes('[x] [Fix the barrel tap]'); i++) {
        await vi.advanceTimersByTimeAsync(800)
        await settle()
      }
      expect(server.body(page)).toContain(`[x] [Fix the barrel tap](${todos[3]})`)
      expect(wrapper!.find('li.todo-linked').classes()).toContain('todo-done')
    })

    it('puts the cursor in the date field when Change due date is chosen from a line\'s menu', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true })
      await openGarden(0, [], (story) => { withLinePage(story) })
      await openPage('Allotment jobs')
      for (let i = 0; i < 40 && !wrapper!.find('.todo-menu-button').exists(); i++) await settle()
      await wrapper!.find('.todo-menu-button').trigger('click')
      const change = wrapper!.findAll('.line-menu button').find(b => b.text().includes('Change due date'))!
      await change.trigger('click')
      await settle()
      const field = wrapper!.find('.line-menu-due input[type="date"]')
      expect(field.exists()).toBe(true)
      expect(document.activeElement).toBe(field.element)
    })

    it('removes a line from the page with its menu: the page no longer mentions the to-do, which stays in Folio Tasks', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true })
      let page = ''
      const { server, todos } = await openGarden(0, [], (story) => { page = withLinePage(story) })
      await openPage('Allotment jobs')
      for (let i = 0; i < 40 && !wrapper!.find('.todo-menu-button').exists(); i++) await settle()
      await wrapper!.find('.todo-menu-button').trigger('click')
      expect(wrapper!.find('.line-menu').text()).toContain('In Folio Tasks · Garden tasks')
      expect(wrapper!.find('.line-menu-note').text()).toBe('The to-do stays in Folio Tasks.')
      await wrapper!.find('.line-menu .remove-line').trigger('click')
      for (let i = 0; i < 60 && server.body(page).includes('Fix the rain barrel tap'); i++) {
        await vi.advanceTimersByTimeAsync(800)
        await settle()
      }
      expect(server.body(page)).not.toContain('Fix the rain barrel tap')
      for (let i = 0; i < 40 && server.body(`${page}/meta`).includes(todos[3]!); i++) await settle()
      expect(server.body(`${page}/meta`)).not.toContain(`<${todos[3]}>`)
      expect(server.resources.has(todos[3]!)).toBe(true)
      expect(wrapper!.find('.docs-toast').text()).toContain('Removed “Fix the rain barrel tap” from this page. It stays in Folio Tasks.')
    })

    it('leaves the line as it is when Hypersona refuses the to-do, keeps no to-do of it and does not try again', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true })
      const { server } = await openGarden()
      refuseTodoCreates = true
      await openPage('Shed checklist')
      const page = [...server.resources.keys()].find(iri => server.body(`${iri}/meta`).includes('"Shed checklist"'))!
      const before = wrapper!.findAll('.linked-todo').length
      caretAfter('Measure the roof')
      type(' and the gutter')
      caretAtStart()
      for (let i = 0; i < 40 && !wrapper!.find('.note').exists(); i++) {
        await vi.advanceTimersByTimeAsync(800)
        await settle()
      }
      expect(wrapper!.find('.note').text()).toContain('could not add the to-do')
      for (let i = 0; i < 10; i++) {
        await vi.advanceTimersByTimeAsync(5000)
        await settle()
      }
      expect(refusedCreates).toBe(1)
      expect([...server.resources.keys()].filter(iri => String(server.body(iri)).includes('Measure the roof and the gutter') && String(server.body(iri)).includes('actionStatus'))).toEqual([])
      const line = wrapper!.find('.page-editor li[data-item-type="task"]')
      expect(line.classes()).toContain('todo-plain')
      expect(server.body(page)).toMatch(/\[ \] Measure the roof and the gutter\n/)
      // No row of it stays in the to-dos Docs reads, so the link dialog does not list it either.
      await wrapper!.find('.more .icon-button').trigger('click')
      await wrapper!.find('.more-menu .link-todos').trigger('click')
      await settle()
      expect(wrapper!.find('.link-dialog').text()).not.toContain('Measure the roof and the gutter')
      expect(wrapper!.findAll('.linked-todo')).toHaveLength(before)
    })

    // THU-547 and the stuck "Saving…" seen in the app scenarios: a change made while the earlier save of the page is
    // still being stored must be stored too, and the bar must end on Saved.
    it('stores a line removed while the save of an earlier change is still under way', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true })
      let page = ''
      let release: () => void = () => undefined
      const gate = new Promise<void>(resolve => { release = resolve })
      let held = 0
      const { server, todos } = await openGarden(0, [], (story) => {
        page = withLinePage(story)
        const inner = story.server.fetch
        ;(story.server as { fetch: typeof fetch }).fetch = async (input, init) => {
          const request = new Request(input, init)
          if (request.method === 'PUT' && request.url === page && held++ === 0) await gate
          return inner(request)
        }
      })
      await openPage('Allotment jobs')
      for (let i = 0; i < 40 && !wrapper!.find('.todo-menu-button').exists(); i++) await settle()
      caretAfter('Jobs')
      type(' for March')
      for (let i = 0; i < 60 && held === 0; i++) {
        await vi.advanceTimersByTimeAsync(800)
        await settle()
      }
      expect(held).toBe(1)
      await wrapper!.find('.todo-menu-button').trigger('click')
      await wrapper!.find('.line-menu .remove-line').trigger('click')
      await vi.advanceTimersByTimeAsync(900)
      release()
      for (let i = 0; i < 60 && server.body(page).includes('Fix the rain barrel tap'); i++) {
        await vi.advanceTimersByTimeAsync(800)
        await settle()
      }
      expect(server.body(page)).toContain('Jobs for March')
      expect(server.body(page)).not.toContain('Fix the rain barrel tap')
      for (let i = 0; i < 40 && server.body(`${page}/meta`).includes(todos[3]!); i++) await settle()
      expect(server.body(`${page}/meta`)).not.toContain(`<${todos[3]}>`)
      for (let i = 0; i < 40 && wrapper!.find('.save-state').text() !== 'Saved'; i++) await settle()
      expect(wrapper!.find('.save-state').text()).toBe('Saved')
    })

    it('never changes a to-do because a line another app wrote ticks or names it otherwise, when the person edits another line', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true })
      let page = ''
      const { server, todos } = await openGarden(0, [], (story) => {
        page = withLinePage(story)
        // An agent wrote the line ticked and with another name; the to-do is not done and keeps its name.
        story.server.change(page, { body: `## Jobs\n\n- [x] [Mend the tap](${story.todos[3]})\n\nThe barrel leaks.\n` })
      })
      const stored = server.body(todos[3]!)
      await openPage('Allotment jobs')
      for (let i = 0; i < 40 && !wrapper!.find('li.todo-linked').exists(); i++) await settle()
      caretAfter('The barrel leaks.')
      type(' Since Monday.')
      for (let i = 0; i < 60 && !server.body(page).includes('Since Monday.'); i++) {
        await vi.advanceTimersByTimeAsync(800)
        await settle()
      }
      expect(server.body(page)).toContain('Since Monday.')
      for (let i = 0; i < 5; i++) {
        await vi.advanceTimersByTimeAsync(800)
        await settle()
      }
      expect(server.body(todos[3]!)).toBe(stored)
      expect(writes(server).filter(w => w.endsWith(todos[3]!))).toEqual([])
    })
  })

  it('closes the page menu with Esc and with a press outside it', async () => {
    await openGarden()
    const more = () => wrapper!.get('.more .icon-button').trigger('click')
    await more()
    expect(wrapper!.find('.more-menu').exists()).toBe(true)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await settle()
    expect(wrapper!.find('.more-menu').exists()).toBe(false)
    await more()
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    await settle()
    expect(wrapper!.find('.more-menu').exists()).toBe(false)
  })

  it('opens another page after a page is deleted', async () => {
    await openGarden()
    const title = wrapper!.get('.page-title').text()
    expect(wrapper!.findAll('.page-link').length).toBeGreaterThan(1)
    await wrapper!.get('.more .icon-button').trigger('click')
    await wrapper!.get('.more-menu .danger').trigger('click')
    await settle()
    expect(wrapper!.get('.page-title').text()).not.toBe(title)
    expect(wrapper!.findAll('.page-link').map(link => link.text())).not.toContain(title)
  })
})
