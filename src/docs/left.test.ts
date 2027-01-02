import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import type { VueWrapper } from '@vue/test-utils'
import { TextSelection } from '@milkdown/kit/prose/state'
import type { EditorView } from '@milkdown/kit/prose/view'
import { MemoryStore, Network } from '@/test/server'
import Editor from './Editor.vue'
import { leftKey, leftWords } from './left'
import type { Words } from './left'
import { garden } from './test/garden'
import { docsHarness } from './test/mount'
import type { StandIn } from './test/stand-in'
import { PERSONA } from './test/stand-in'

// The last words of a page (THU-1435): a tab that is taken away, and Docs opened again on what the device had kept.
// Runs against the in-memory stand-in (src/docs/test/stand-in.ts), not a real server.

const open: Tab[] = []
afterEach(() => {
  open.splice(0).forEach(tab => tab.close())
  window.localStorage.clear()
  vi.restoreAllMocks()
})

/** Lets the app work for this long, in ms. */
const settle = async (ms = 50) => {
  for (const until = Date.now() + ms; Date.now() < until;) {
    await flushPromises()
    await new Promise(resolve => setTimeout(resolve, 5))
  }
}
const leaderElection = { requestLeadership: async () => true, releaseLeadership: () => undefined, isLeader: () => true, onLeadershipChange: () => () => undefined }
interface Device { store: MemoryStore, outbox: MemoryStore }
const copy = (from: MemoryStore) => {
  const to = new MemoryStore()
  from.values.forEach((value, key) => to.values.set(key, value))
  return to
}
const TEXT = '# Beds\n\nThe shed roof waits.\n\nBuy string.\n\nCall Jonas.\n'
const start = () => {
  const story = garden()
  story.server.resources.get(story.plan)!.body = TEXT
  const other = [...story.server.resources].find(([, r]) => typeof r.body === 'string' && r.body.startsWith('# Shed checklist'))![0]
  return { ...story, other }
}
const notes = () => Object.values(JSON.parse(window.localStorage.getItem(leftKey(PERSONA)) ?? '{}') as Record<string, Words>)

/** Hypersona's answer to a save the person may not make. */
const forbidden = () => new Response(JSON.stringify({ title: 'Forbidden' }), { status: 403, headers: { 'Content-Type': 'application/problem+json' } })

/** One browser tab with Docs open. `hold` keeps a request waiting, or answers it instead of the server. */
class Tab {
  readonly wrapper: VueWrapper
  private readonly device: Device
  private gone = false

  constructor(server: StandIn, page: string, device: Device = { store: new MemoryStore(), outbox: new MemoryStore() }, hold?: (request: Request) => Promise<void> | Response | undefined) {
    this.device = device
    window.location.hash = encodeURIComponent(page)
    const fetchImpl: typeof fetch = async (input, init) => {
      const request = new Request(input, init)
      const refused = await hold?.(request.clone())
      if (this.gone) await new Promise(() => undefined)
      return refused ?? server.fetch(request)
    }
    const sync = { ...device, leaderElection, onlineDetector: new Network(), broadcast: false, live: false, refreshEvery: 30 }
    this.wrapper = mount(docsHarness(fetchImpl, sync).Harness, { attachTo: document.body })
    open.push(this)
  }

  static async open(...given: ConstructorParameters<typeof Tab>) {
    const tab = new Tab(...given)
    await vi.waitFor(() => expect(tab.text()).toBeDefined(), { timeout: 5000 })
    await settle()
    return tab
  }

  private get editor() {
    const editor = this.wrapper.findComponent(Editor)
    return editor.exists() ? editor.vm as unknown as { text: () => string | undefined, view: () => EditorView } : undefined
  }

  text() {
    return this.editor?.text()
  }

  note() {
    return this.wrapper.find('.note').exists() ? this.wrapper.find('.note').text() : undefined
  }

  /** Puts the caret after these words. */
  after(words: string) {
    const view = this.editor!.view()
    let at = -1
    view.state.doc.descendants((node, pos) => {
      if (node.isText && node.text!.includes(words)) at = pos + node.text!.indexOf(words) + words.length
    })
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, at)))
  }

  type(words: string) {
    const view = this.editor!.view()
    view.dispatch(view.state.tr.insertText(words))
  }

  async goTo(title: string) {
    await this.wrapper.findAll('.page-link').find(link => link.text().includes(title))!.trigger('click')
    await settle(1200)
  }

  /** The browser takes the tab away: the event, and nothing after it. Answers what the device had at that moment. */
  leave(): Device {
    window.dispatchEvent(new Event('pagehide'))
    const kept = { store: copy(this.device.store), outbox: copy(this.device.outbox) }
    this.close()
    return kept
  }

  close() {
    if (this.gone) return
    this.gone = true
    this.wrapper.unmount()
  }
}

// These wait longer than the device needs to keep a change, more than once.
describe('the last words of a page', { timeout: 20_000 }, () => {
  it('stay gone when they were stored and taken out on another device, whichever page opens first', async () => {
    const { server, plan, other } = start()
    const first = await Tab.open(server, plan)
    first.after('Buy string')
    first.type(' and canes')
    await vi.waitFor(() => expect(server.body(plan)).toContain('string and canes'), { timeout: 2000 })
    await vi.waitFor(() => expect(first.wrapper.find('.save-state').text()).toBe('Saved'))
    const device = first.leave()
    expect(notes()).toEqual([])
    server.change(plan, { body: server.body(plan).replace(' and canes', '') })
    const again = await Tab.open(server, other, device)
    await again.goTo('Garden plan')
    expect(again.text()).toBe(TEXT)
    expect(server.body(plan)).not.toContain('canes')
  })

  it('go from the note as soon as Docs opens and the device has them, and when another tab has them stored', async () => {
    const { server, plan, other } = start()
    let hold = true
    const first = await Tab.open(server, plan, undefined, request => hold && request.method === 'PUT' ? new Promise(() => undefined) : undefined)
    first.after('Buy string')
    first.type(' and canes')
    // The device keeps the change, but Hypersona did not answer yet.
    await settle(1000)
    window.dispatchEvent(new Event('pagehide'))
    const [left] = notes()
    expect(left).toMatchObject({ from: [TEXT], mine: TEXT.replace('string', 'string and canes') })
    hold = false
    const again = await Tab.open(server, other, first.leave())
    expect(notes()).toEqual([])
    await vi.waitFor(() => expect(server.body(plan)).toContain('string and canes'), { timeout: 2000 })
    // This tab stays open and has them stored; one closed a moment ago says it left them.
    await settle(1200)
    window.localStorage.setItem(leftKey(PERSONA), JSON.stringify({ [plan]: left }))
    window.dispatchEvent(new Event('storage'))
    expect(notes()).toEqual([])
    again.close()
  })

  it('are stored a little later when the person opens another page, and not put in twice when they open theirs', async () => {
    const { server, plan, other } = start()
    const mine = TEXT.replace('string', 'string and canes')
    window.localStorage.setItem(leftKey(PERSONA), JSON.stringify({ [plan]: { from: [TEXT], mine } }))
    const tab = await Tab.open(server, other)
    expect(server.body(plan)).not.toContain('canes')
    await vi.waitFor(() => expect(server.body(plan)).toContain('string and canes'), { timeout: 4000 })
    await vi.waitFor(() => expect(notes()).toEqual([]))
    await tab.goTo('Garden plan')
    expect(tab.text()).toBe(mine)
    expect(tab.note()).toBeUndefined()
  })

  it('are not offered with what another app wrote while the person typed on', async () => {
    const { server, plan } = start()
    const first = await Tab.open(server, plan)
    first.after('Buy string')
    first.type(' and')
    await settle(800)
    server.change(plan, { body: server.body(plan).replace('Call Jonas.', 'Call Jonas on Friday.') })
    first.type(' some')
    await vi.waitFor(() => expect(first.text()).toContain('on Friday'), { timeout: 2000 })
    await vi.waitFor(() => expect(server.body(plan)).toContain('string and some.'), { timeout: 2000 })
    first.type(' canes')
    const device = first.leave()
    expect(notes()[0]!.from.at(-1)).toContain('on Friday')
    server.change(plan, { body: server.body(plan).replace('on Friday', 'on Monday') })
    const again = await Tab.open(server, plan, device)
    await settle(1200)
    expect(again.text()).toContain('Call Jonas on Monday.')
    expect(again.text()).not.toContain('Friday')
    // The words are on the page, or offered; what the other app wrote before is neither.
    if (again.note() !== undefined) await again.wrapper.find('.add-other').trigger('click')
    expect(again.text()).toContain('Buy string and some canes.')
    expect(again.text()).not.toContain('Friday')
  })

  it.each([['that page', true], ['another page', false]] as const)('are all there when the save is refused after Docs opened again on %s', async (_, same) => {
    const { server, plan, other } = start()
    const first = await Tab.open(server, plan, undefined, request => request.method === 'PUT' ? new Promise(() => undefined) : undefined)
    // The device has the first words, but not the last ones, and Hypersona has none of them.
    first.after('Buy string')
    first.type(' and canes')
    await settle(3000)
    first.after('Call Jonas')
    first.type(' on Friday')
    const device = first.leave()
    expect(notes()).toEqual([{
      from: [TEXT.replace('string', 'string and canes')],
      mine: TEXT.replace('string', 'string and canes').replace('Jonas', 'Jonas on Friday'),
      stored: TEXT,
    }])
    const again = await Tab.open(server, same ? plan : other, device, request => request.method === 'PUT' ? forbidden() : undefined)
    await settle(1200)
    if (!same) await again.goTo('Garden plan')
    await vi.waitFor(() => expect(again.note()).toContain('Could not save the page'), { timeout: 4000 })
    expect(again.text()).toBe(TEXT.replace('string', 'string and canes').replace('Jonas', 'Jonas on Friday'))
  })

  it('leave a note with what Hypersona had when another page was opened just before the tab went', async () => {
    const { server, plan } = start()
    const first = await Tab.open(server, plan, undefined, request => request.method === 'PUT' ? new Promise(() => undefined) : undefined)
    first.after('Buy string')
    first.type(' and canes')
    await settle(3000)
    first.after('Call Jonas')
    first.type(' on Friday')
    await first.goTo('Shed checklist')
    first.leave()
    expect(notes()).toMatchObject([{ from: [TEXT.replace('string', 'string and canes')], stored: TEXT }])
  })

  it('stay in the note after they were put back and refused, also when another page is opened at once', async () => {
    const { server, plan } = start()
    const first = await Tab.open(server, plan, undefined, request => request.method === 'PUT' ? new Promise(() => undefined) : undefined)
    first.after('Buy string')
    first.type(' and canes')
    const again = await Tab.open(server, plan, first.leave(), request => request.method === 'PUT' ? forbidden() : undefined)
    await vi.waitFor(() => expect(again.note()).toContain('Could not save the page'), { timeout: 4000 })
    await again.goTo('Shed checklist')
    // Longer than the device needs to keep a change.
    await settle(2500)
    expect(notes()).toMatchObject([{ mine: TEXT.replace('string', 'string and canes'), stored: TEXT, unsaved: true }])
    await again.goTo('Garden plan')
    expect(again.text()).toContain('Buy string and canes.')
  })

  it.each([['brings them back with Undo', true], ['takes them away for good', false]] as const)('of a refused save: a delete of the page %s', async (_, undo) => {
    const { server, plan } = start()
    const tab = await Tab.open(server, plan, undefined, request => request.method === 'PUT' ? forbidden() : undefined)
    tab.after('Buy string')
    tab.type(' and canes')
    await vi.waitFor(() => expect(tab.note()).toContain('Could not save the page'), { timeout: 4000 })
    await tab.wrapper.find('button[aria-label="More"]').trigger('click')
    await tab.wrapper.find('.more-menu .menu-delete').trigger('click')
    await settle(2500)
    expect(tab.text()).not.toContain('Buy string')
    expect(notes()).toMatchObject([{ mine: TEXT.replace('string', 'string and canes') }])
    if (undo) {
      await tab.wrapper.find('button.toast-action').trigger('click')
      await settle()
      expect(tab.text()).toContain('Buy string and canes.')
      return
    }
    await vi.waitFor(() => expect(server.resources.has(plan)).toBe(false), { timeout: 6000 })
    expect(notes()).toEqual([])
    tab.leave()
    expect(notes()).toEqual([])
  })

  it('come back on a page made just before, which keeps its place once it is stored', async () => {
    const { server, plan } = start()
    let hold = false
    const first = await Tab.open(server, plan, undefined, request => hold && request.method === 'POST' && !request.url.includes('search') ? new Promise(() => undefined) : undefined)
    hold = true
    await first.wrapper.find('button.folio-new').trigger('click')
    await first.wrapper.find('textarea.page-title').setValue('Fresh page')
    await first.wrapper.find('textarea.page-title').trigger('keydown', { key: 'Enter' })
    await vi.waitFor(() => expect(first.wrapper.find('.page-title').text()).toBe('Fresh page'))
    await settle(800)
    first.type('First')
    await settle(1000)
    first.type(' words')
    const key = decodeURIComponent(window.location.hash.slice(1))
    expect(key).toMatch(/^urn:uuid:/)
    const again = await Tab.open(server, key, first.leave())
    expect(again.wrapper.find('.page-title').text()).toBe('Fresh page')
    const stored = () => [...server.resources].find(([, r]) => typeof r.body === 'string' && r.body.endsWith('First words\n'))
    await vi.waitFor(() => expect(stored()).toBeDefined(), { timeout: 4000 })
    await vi.waitFor(() => expect(decodeURIComponent(window.location.hash.slice(1))).toBe(stored()![0]))
    expect(again.text()).toBe('First words\n')
    await vi.waitFor(() => expect(notes()).toEqual([]))
  })

  it('go when the page is no longer there', async () => {
    const { server, plan, other } = start()
    const first = await Tab.open(server, plan)
    first.after('Buy string')
    first.type(' and canes')
    const device = first.leave()
    expect(notes()).toHaveLength(1)
    server.resources.delete(plan)
    server.resources.delete(`${plan}/meta`)
    await Tab.open(server, other, device)
    await vi.waitFor(() => expect(notes()).toEqual([]))
  })
})

describe('a link that takes the tab away', () => {
  /** Clicks a link. Answers whether Docs took over from the browser, which here opens nothing by itself. */
  const click = (tab: Tab, more: MouseEventInit = {}, link = '.linked-list') => {
    let taken = false
    window.addEventListener('click', (event) => {
      taken = event.defaultPrevented
      event.preventDefault()
    }, { once: true })
    tab.wrapper.find(link).element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ...more }))
    return taken
  }

  it('waits until the to-do line typed just before is a to-do, and its line links to it', async () => {
    const { server, plan } = start()
    server.resources.get(plan)!.body = '# Beds\n\n- [ ] First\n\nThe end.\n'
    const go = vi.spyOn(window.location, 'assign').mockImplementation(() => undefined)
    const tab = await Tab.open(server, plan)
    await vi.waitFor(() => expect(tab.wrapper.find('.linked-list').exists()).toBe(true))
    // Nothing waits: the browser opens the link itself. So it does with a link for a new tab, which ends nothing.
    expect(click(tab)).toBe(false)
    tab.after('First')
    tab.type(' and water the beans')
    expect(click(tab, { ctrlKey: true })).toBe(false)
    expect(click(tab)).toBe(true)
    expect(go).not.toHaveBeenCalled()
    await vi.waitFor(() => expect(go).toHaveBeenCalledTimes(1), { timeout: 1400 })
    expect(go).toHaveBeenCalledWith(tab.wrapper.find('.linked-list').attributes('href'))
    expect(server.body(plan)).toMatch(/- \[ \] \[First and water the beans\]\(http/)
    tab.leave()
    expect(notes()).toEqual([])
  })

  it('does not wait long for a slow server, opens the link pressed last, and stays when a page is opened meanwhile', async () => {
    const { server, plan } = start()
    const go = vi.spyOn(window.location, 'assign').mockImplementation(() => undefined)
    const tab = await Tab.open(server, plan, undefined, request => request.method === 'PUT' ? new Promise(() => undefined) : undefined)
    await vi.waitFor(() => expect(tab.wrapper.find('.linked-list').exists()).toBe(true))
    tab.after('Buy string')
    tab.type(' and canes')
    expect(click(tab)).toBe(true)
    expect(click(tab, {}, '.folio-apps a')).toBe(true)
    await vi.waitFor(() => expect(go).toHaveBeenCalledTimes(1), { timeout: 2500 })
    expect(go).toHaveBeenCalledWith(tab.wrapper.find<HTMLAnchorElement>('.folio-apps a').element.href)
    expect(click(tab)).toBe(true)
    await tab.goTo('Shed checklist')
    await new Promise(resolve => setTimeout(resolve, 1600))
    expect(go).toHaveBeenCalledTimes(1)
  })
})

// Typing on without a pause of 0.7 s: nothing is told by the editor, nor stored, until the tab goes.
describe('a new page the person types on without a pause', { timeout: 20_000 }, () => {
  const blank = async () => {
    const { server, plan } = start()
    const tab = await Tab.open(server, plan)
    await tab.wrapper.find('.folio-add').trigger('click')
    await vi.waitFor(() => expect(tab.text()).toBe(''), { timeout: 2000 })
    return { server, plan, tab }
  }
  const again = async (server: StandIn, plan: string, device: Device, title: string) => {
    const tab = await Tab.open(server, plan, device)
    await tab.goTo(title)
    return tab
  }

  it('is there with its words after the tab goes', async () => {
    const { server, plan, tab } = await blank()
    for (let n = 0; n < 20; n++) {
      tab.type(`word${n} `)
      await settle(100)
    }
    const back = await again(server, plan, tab.leave(), 'New page')
    expect(back.text()).toMatch(/^word0 .*word19\s*$/)
  })

  it('is there with its title after the tab goes', async () => {
    const { server, plan, tab } = await blank()
    const field = tab.wrapper.find('textarea.page-title')
    let title = 'Seeds'
    await field.setValue(title)
    for (let n = 0; n < 20; n++) {
      title += ` ${n}`
      await field.setValue(title)
      await settle(100)
    }
    // The device needs a moment to keep a title, so the last of it can be missing, but no more than that.
    const back = await again(server, plan, tab.leave(), 'Seeds 0 1 2 3 4 5')
    expect(back.wrapper.find('h1.page-title').text().length).toBeGreaterThan(title.length / 2)
  })
})

describe('the notes of a page after a disconnect', () => {
  it('are gone, and the page that closes then leaves none', () => {
    const left = leftWords(PERSONA)
    left.leave('a page', { from: [], mine: 'words' })
    expect(notes()).toHaveLength(1)
    left.forget()
    left.leave('a page', { from: [], mine: 'words', unsaved: true })
    expect(window.localStorage.getItem(leftKey(PERSONA))).toBeNull()
  })
})
