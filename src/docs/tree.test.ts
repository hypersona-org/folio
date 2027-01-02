import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import type { VueWrapper } from '@vue/test-utils'
import Editor from './Editor.vue'
import type { Page } from './pages'
import { garden } from './test/garden'
import { docsHarness } from './test/mount'
import { PERSONA } from './test/stand-in'
import { DOCUMENT, INSIDE, POSITION } from './vocab'
import { fits, foldedKey, keepFolded, placeAfter, readFolded, treeOf } from './tree'
import { UNDO_FOR, heldKey } from '@/suite/held'
import { MemoryStore, Network } from '@/test/server'

const page = (key: string, more: Partial<Page> = {}): Page => ({ key, title: key, folder: 'home', details: { mentions: [] }, ...more })
const keys = (pages: readonly Page[]) => pages.map(each => each.key)

describe('pages in pages', () => {
  it('finds the page above by its key or its address, and lists the pages in one by place, then by title', () => {
    const [plan, a, b, c, deep] = [page('plan', { resource: 'https://h/plan' }), page('a', { inside: 'https://h/plan' }), page('b', { inside: 'plan', position: 1 }), page('c', { inside: 'plan', position: 0 }), page('deep', { inside: 'b' })]
    const tree = treeOf([plan, a, b, c, deep])
    expect(keys(tree.within(plan))).toEqual(['c', 'b', 'a'])
    expect(keys(tree.below(plan))).toEqual(['c', 'b', 'deep', 'a'])
    expect(keys(tree.path(deep))).toEqual(['plan', 'b'])
    expect(placeAfter(tree.within(plan))).toBe(2)
    expect(placeAfter([])).toBe(0)
    expect([fits(tree, plan, deep), fits(tree, plan, plan), fits(tree, a, deep)]).toEqual([false, false, true])
  })

  it('loses no page: one in a page that is gone, and pages that two devices put in each other, are at the top', () => {
    const pages = [page('lost', { inside: 'gone' }), page('x', { inside: 'y' }), page('y', { inside: 'x' }), page('self', { inside: 'self' }), page('in x', { inside: 'x' })]
    const tree = treeOf(pages)
    expect(keys(pages.filter(each => tree.above(each) === undefined))).toEqual(['lost', 'x', 'y', 'self'])
    expect(keys(tree.below(pages[1]!))).toEqual(['in x'])
    // One of them can only go into the other, or into a page in it, when the other goes out first.
    const [lost, x, y, , deep] = pages as [Page, Page, Page, Page, Page]
    expect([tree.closes(x, y)?.key, tree.closes(y, x)?.key, tree.closes(y, deep)?.key]).toEqual(['y', 'x', 'x'])
    expect([tree.closes(lost, x), tree.closes(x, lost), tree.closes(deep, lost)]).toEqual([undefined, undefined, undefined])
  })

  it('keeps which pages are folded on the device, and reads nothing from what it does not know', () => {
    keepFolded('p', new Set(['a']))
    expect([...readFolded('p')]).toEqual(['a'])
    keepFolded('p', new Set())
    expect(window.localStorage.getItem(foldedKey('p'))).toBeNull()
    for (const odd of ['{"a":1}', 'no json']) {
      window.localStorage.setItem(foldedKey('p'), odd)
      expect(readFolded('p').size).toBe(0)
    }
    window.localStorage.clear()
  })
})

describe('pages in pages, in Docs', () => {
  let wrapper: VueWrapper | undefined
  const network = new Network()
  const leaderElection = { requestLeadership: async () => true, releaseLeadership: () => undefined, isLeader: () => true, onLeadershipChange: () => () => undefined }
  afterEach(() => {
    wrapper?.unmount()
    wrapper = undefined
    window.localStorage.clear()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  async function settle() {
    for (let i = 0; i < 8; i++) {
      await flushPromises()
      await new Promise(resolve => setTimeout(resolve, 5))
    }
  }
  async function until(done: () => boolean) {
    for (let i = 0; i < 100 && !done(); i++) await settle()
    expect(done()).toBe(true)
  }

  const nameOf = (title: string) => `<http://purl.org/dc/terms/title> ${JSON.stringify(title)}`
  /** Docs with the story of the garden, and two pages in its plan: Seeds, then Beds. */
  async function start(refreshEvery = 0) {
    const story = garden()
    const { server, plan } = story
    const folder = server.resources.get(plan)!.parent!
    const inside = (title: string, position: number) => {
      const iri = server.file(folder, `About ${title}.\n`, 'text/markdown', [DOCUMENT])
      server.meta(iri, `<${iri}> <http://purl.org/dc/terms/conformsTo> <${DOCUMENT}> ; ${nameOf(title)} ; <${INSIDE}> <${plan}> ; <${POSITION}> ${position} .`)
      return iri
    }
    const [beds, seeds] = [inside('Beds', 1), inside('Seeds', 0)]
    window.location.hash = encodeURIComponent(plan)
    network.online = true
    const sync = { store: new MemoryStore(), outbox: new MemoryStore(), leaderElection, onlineDetector: network, broadcast: false, live: false, refreshEvery }
    wrapper = mount(docsHarness(server.fetch, sync).Harness, { attachTo: document.body })
    await until(() => wrapper!.find('.inside-pages').exists())
    return { ...story, beds, seeds, folder }
  }
  const rows = () => wrapper!.findAll('.page-row').map(row => `${'· '.repeat(Number((row.element as HTMLElement).style.getPropertyValue('--level')))}${row.get('.folio-nav-name').text()}`)
  const row = (title: string) => wrapper!.findAll('.page-row').find(each => each.get('.folio-nav-name').text() === title)!
  const chips = () => wrapper!.findAll('.inside-pages button').map(chip => chip.text())
  const meta = (server: { body: (iri: string) => string }, iri: string) => server.body(`${iri}/meta`)
  async function drag(title: string, into: string) {
    await row(title).trigger('dragstart')
    await row(into).trigger('dragover')
    const marked = row(into).classes('target')
    await row(into).trigger('drop')
    await row(title).trigger('dragend')
    await settle()
    return marked
  }

  it('lists them under their page and under its title, opens them, and goes back up from the top bar', async () => {
    await start()
    const plan = rows().findIndex(each => each.endsWith('Garden plan for spring'))
    expect(rows().slice(plan, plan + 3)).toEqual(['· Garden plan for spring', '· · Seeds', '· · Beds'])
    expect(chips()).toEqual(['Seeds', 'Beds'])
    await wrapper!.findAll('.inside-pages button')[1]!.trigger('click')
    await settle()
    expect(wrapper!.get('.page-title').text()).toBe('Beds')
    expect(wrapper!.find('.inside-pages').exists()).toBe(false)
    expect(wrapper!.findAll('.folio-top .folio-crumb').map(each => each.text()).filter(each => each !== '/')).toEqual(['Docs', 'Garden', 'Garden plan for spring', 'Beds'])
    await wrapper!.get('.folio-crumb-open').trigger('click')
    await settle()
    expect(wrapper!.get('.page-title').text()).toBe('Garden plan for spring')
  })

  it('goes back up from the bar on a phone: to the page it is in, and from there to the list', async () => {
    const media = globalThis.matchMedia
    vi.stubGlobal('matchMedia', (query: string) => query === '(max-width: 899px)' ? Object.assign(new EventTarget(), { matches: true, media: query }) : media(query))
    await start()
    await wrapper!.findAll('.inside-pages button')[1]!.trigger('click')
    await settle()
    const back = () => wrapper!.get('.docs-phone-back')
    expect(back().text()).toBe('Garden plan for spring')
    await back().trigger('click')
    await settle()
    expect(wrapper!.get('.page-title').text()).toBe('Garden plan for spring')
    expect(back().text()).toBe('Garden')
    await back().trigger('click')
    expect(wrapper!.get('.folio').classes()).toContain('phone-side')
  })

  it('folds them away on this device, and shows the open page all the same', async () => {
    const { plan } = await start()
    const fold = () => row('Garden plan for spring').get('.page-fold')
    expect(fold().attributes()).toMatchObject({ 'aria-expanded': 'true', 'aria-label': 'Pages in Garden plan for spring' })
    await fold().trigger('click')
    expect(rows().some(each => each.endsWith('Beds'))).toBe(false)
    expect([...readFolded(PERSONA)]).toEqual([plan])
    await wrapper!.findAll('.inside-pages button')[1]!.trigger('click')
    await settle()
    expect(rows().some(each => each.endsWith('Beds'))).toBe(true)
  })

  it('makes one from the plus of its page, last in it and in the same folder', async () => {
    const { server, plan, folder } = await start()
    await row('Garden plan for spring').get('.page-add').trigger('click')
    await settle()
    expect(wrapper!.get('.page-row .current .folio-nav-name').text()).toBe('New page')
    await wrapper!.get('textarea.page-title').setValue('Compost')
    await wrapper!.get('textarea.page-title').trigger('keydown', { key: 'Enter' })
    const made = () => [...server.resources].find(([iri, each]) => each.kind === 'file' && server.body(`${iri}/meta`).includes('"Compost"'))
    await until(() => made() !== undefined)
    expect(made()![1].parent).toBe(folder)
    expect(meta(server, made()![0])).toContain(`<${INSIDE}> <${plan}>`)
    expect(meta(server, made()![0])).toMatch(/schema\.org\/position> "?2\b/)
  })

  it('stores the address of a page that was made without a connection too, with the page in it', async () => {
    const { server } = await start()
    server.offline = true
    network.online = false
    const make = async (title: string) => {
      await wrapper!.get('textarea.page-title').setValue(title)
      await wrapper!.get('textarea.page-title').trigger('keydown', { key: 'Enter' })
      await settle()
    }
    await wrapper!.get('.folio-add').trigger('click')
    await make('Orchard')
    await row('Orchard').get('.page-add').trigger('click')
    await make('Pears')
    expect(rows().slice(rows().indexOf('Orchard'), rows().indexOf('Orchard') + 2)).toEqual(['Orchard', '· Pears'])
    server.offline = false
    network.online = true
    network.notifyOnline()
    const find = (title: string) => [...server.resources.keys()].find(iri => server.resources.has(`${iri}/meta`) && meta(server, iri).includes(`"${title}"`))
    await until(() => find('Pears') !== undefined)
    expect(meta(server, find('Pears')!)).toContain(`<${INSIDE}> <${find('Orchard')}>`)
    await settle()
    expect(rows().slice(rows().indexOf('Orchard'), rows().indexOf('Orchard') + 2)).toEqual(['Orchard', '· Pears'])
  })

  it('moves a page into another by dragging it, and back with Undo', async () => {
    const { server, seeds, beds } = await start()
    expect(await drag('Beds', 'Seeds')).toBe(true)
    await until(() => meta(server, beds).includes(`<${INSIDE}> <${seeds}>`))
    expect(chips()).toEqual(['Seeds'])
    expect(wrapper!.get('.docs-toast').text()).toContain('Moved to Seeds')
    await wrapper!.get('.docs-toast .toast-action').trigger('click')
    await settle()
    expect(chips()).toEqual(['Seeds', 'Beds'])
    expect(meta(server, beds)).toMatch(/schema\.org\/position> "?1\b/)
  })

  it('takes a page out that is dropped on the page it is in, and puts none in itself or in a page of its own', async () => {
    const { server, beds } = await start()
    expect(await drag('Garden plan for spring', 'Beds')).toBe(false)
    expect(await drag('Beds', 'Beds')).toBe(false)
    expect(server.log.filter(line => /^(PUT|PATCH)/.test(line))).toEqual([])
    await drag('Beds', 'Garden plan for spring')
    await until(() => !meta(server, beds).includes(INSIDE))
    expect(meta(server, beds)).not.toContain(POSITION)
    expect(rows()).toContain('· Beds')
    expect(wrapper!.get('.docs-toast').text()).toContain('Moved to Garden')
  })

  it('puts one of two pages in the other that two devices put in each other, and takes the other out', async () => {
    const { server, beds, seeds } = await start(40)
    server.meta(beds, `<${beds}> <http://purl.org/dc/terms/conformsTo> <${DOCUMENT}> ; ${nameOf('Beds')} ; <${INSIDE}> <${seeds}> .`)
    server.meta(seeds, `<${seeds}> <http://purl.org/dc/terms/conformsTo> <${DOCUMENT}> ; ${nameOf('Seeds')} ; <${INSIDE}> <${beds}> .`)
    await until(() => rows().includes('· Beds') && rows().includes('· Seeds'))
    await drag('Beds', 'Seeds')
    expect(rows().slice(rows().indexOf('· Seeds'))).toEqual(expect.arrayContaining(['· Seeds', '· · Beds']))
    await until(() => meta(server, beds).includes(`<${INSIDE}> <${seeds}>`) && !meta(server, seeds).includes(INSIDE))
  })

  it('gives the drag a type of its own, so that a page dropped on the text writes nothing there', async () => {
    await start()
    const dataTransfer = new DataTransfer()
    row('Beds').element.dispatchEvent(Object.assign(new Event('dragstart', { bubbles: true }), { dataTransfer }))
    expect(dataTransfer.types).toEqual(['application/x-folio-page'])
  })

  const remove = async () => {
    await wrapper!.get('.more .icon-button').trigger('click')
    await wrapper!.get('.more-menu .menu-delete').trigger('click')
    await settle()
  }

  it('leaves a page that another device took out of the deleted one before the time for Undo was over', async () => {
    const { server, plan, beds, seeds } = await start(40)
    const deep = server.file(server.resources.get(plan)!.parent!, 'About compost.\n', 'text/markdown', [DOCUMENT])
    server.meta(deep, `<${deep}> <http://purl.org/dc/terms/conformsTo> <${DOCUMENT}> ; ${nameOf('Compost')} ; <${INSIDE}> <${beds}> .`)
    await until(() => rows().includes('· · · Compost'))
    vi.useFakeTimers({ shouldAdvanceTime: true })
    await remove()
    expect(wrapper!.get('.docs-toast').text()).toContain('and the 3 pages in it')
    server.meta(beds, `<${beds}> <http://purl.org/dc/terms/conformsTo> <${DOCUMENT}> ; ${nameOf('Beds')} .`)
    // This device reads the change while the note shows, and still shows neither.
    for (let i = 0; i < 10; i++) await settle()
    expect(rows().filter(each => /Beds|Compost/.test(each))).toEqual([])
    await vi.advanceTimersByTimeAsync(UNDO_FOR)
    await until(() => [plan, seeds].every(iri => !server.resources.has(iri)))
    // It stands in the folder again, with the page in it, and no note is left to delete it later.
    expect(rows()).toEqual(expect.arrayContaining(['· Beds', '· · Compost']))
    await vi.advanceTimersByTimeAsync(UNDO_FOR)
    expect([beds, deep].every(iri => server.resources.has(iri))).toBe(true)
    expect(window.localStorage.getItem(heldKey('docs', PERSONA))).toBeNull()
  })

  it('deletes the pages in a page with it, says so, and brings all of them back', async () => {
    const { server, plan, beds, seeds } = await start()
    const before = rows()
    await remove()
    expect(wrapper!.get('.docs-toast').text()).toContain('Deleted “Garden plan for spring” and the 2 pages in it')
    expect(rows().filter(each => /Garden plan|Beds|Seeds/.test(each))).toEqual([])
    await wrapper!.get('.docs-toast .toast-action').trigger('click')
    await settle()
    expect(rows()).toEqual(before)
    vi.useFakeTimers({ shouldAdvanceTime: true })
    await remove()
    await vi.advanceTimersByTimeAsync(UNDO_FOR)
    await until(() => [plan, beds, seeds].every(iri => !server.resources.has(iri)))
  })

  it('starts one from the slash menu, also on a page that is not made yet', async () => {
    const { server, plan } = await start()
    const pick = async () => {
      wrapper!.findComponent(Editor).vm.$emit('slash', { rect: new DOMRect(0, 0, 10, 10), query: 'page' })
      await settle()
      const item = [...document.querySelectorAll<HTMLElement>('.slash-item')].find(each => each.textContent!.includes('A page inside this one'))!
      item.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))
      item.click()
      await settle()
    }
    await pick()
    await wrapper!.get('textarea.page-title').setValue('Compost')
    await wrapper!.get('textarea.page-title').trigger('keydown', { key: 'Enter' })
    await settle()
    expect(rows()).toContain('· · Compost')
    await row('Compost').get('.page-add').trigger('click')
    await settle()
    await pick()
    // The blank page was made, and the new one stands in it.
    expect(rows().slice(rows().indexOf('· · Compost'))).toEqual(expect.arrayContaining(['· · · New page', '· · · · New page']))
    expect([...server.resources.keys()].some(iri => iri.endsWith('/meta') && server.body(iri).includes(`<${INSIDE}> <${plan}>`))).toBe(true)
  })
})
