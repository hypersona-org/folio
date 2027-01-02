import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import type { VueWrapper } from '@vue/test-utils'
import type { OAuthSession } from '@hypersona-org/sdk'
import { createClient } from '@hypersona-org/sdk'
import SlidesApp from './SlidesApp.vue'
import { BASE, PERSONA, SlidesFake } from './test/fake'
import { opensWindows } from './test/window'
import { KINDS } from '@/suite/media'
import type { Config } from '@/session'
import { PARTS } from '@/suite/parts'
import type { Suite } from '@/suite/suite'
import { SUITE } from '@/suite/suite'
import { MemoryStore, Network } from '@/test/server'

import { DECK_THEMES } from './templates'

const AGENT_DECK = `---
marp: true
theme: folio
title: Allotment season 2027
author: Claude
---

# Allotment season 2027

---

## Three beds this season

- Bed 3: beans along the fence

<!-- Start with the garlic. -->
`

let wrapper: VueWrapper | undefined
afterEach(() => {
  wrapper?.unmount()
  vi.useRealTimers()
  window.localStorage.removeItem(HELD)
  window.localStorage.removeItem('folio.slides.view')
  window.history.replaceState(null, '', window.location.pathname)
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

/** Where a deck that still waits for its delete is noted. */
const HELD = `folio-slides-held:${PERSONA}`

/** A phone-sized window: the layout of the approved v53 frames. */
function onPhone() {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === '(max-width: 899px)' || query === '(hover: none)',
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
  }))
}

/** This tab always leads: the fixture has no other tabs. */
const leaderElection = { requestLeadership: async () => true, releaseLeadership: () => undefined, isLeader: () => true, onLeadershipChange: () => () => undefined }

async function settle() {
  for (let i = 0; i < 8; i++) {
    await flushPromises()
    await new Promise(resolve => setTimeout(resolve, 5))
  }
}

/** The test DOM draws no frames: words on a slide are typed in SlideStage.test.ts, and drawn in render.test.ts. */
const SlideFrame = { name: 'SlideFrame', props: ['slide'], methods: { doc: () => undefined, box: () => undefined, draw: () => undefined }, template: '<span class="frame" />' }

/**
 * Mounts Slides on `fake` and opens its first deck from the page with every deck, unless `at` says to stay there. The
 * deck shows on its own, or beside its Markdown.
 */
async function open(fake: SlidesFake, at: 'slides' | 'markdown' | 'place' = 'slides') {
  const client = createClient({ base: BASE, persona: PERSONA, fetch: fake.serve })
  const config: Config = { issuer: BASE, part: 'slides', parts: {} }
  const persona = { id: PERSONA, storage: `${BASE}/p/${PERSONA}/storage`, name: 'Personal' }
  const nothing = () => undefined
  const suite: Suite = {
    config, session: {} as OAuthSession, persona, part: PARTS.slides, lost: false, busy: false,
    lose: nothing, fail: nothing, connect: nothing, allowMemories: nothing, another: nothing, manage: nothing, disconnect: nothing, onDisconnect: nothing, beforeDisconnect: nothing,
  }
  wrapper = mount(SlidesApp, {
    props: {
      config,
      session: {} as OAuthSession,
      client,
      persona,
      fetch: fake.serve,
      sync: { store: new MemoryStore(), outbox: new MemoryStore(), leaderElection, onlineDetector: new Network(), broadcast: false, live: false, refreshEvery: 0 },
    },
    attachTo: document.body,
    global: { stubs: { SlideFrame }, provide: { [SUITE as symbol]: suite } },
  })
  await settle()
  if (at === 'place' || !wrapper.find('.pile').exists()) return wrapper
  await wrapper.find('.pile').trigger('click')
  await settle()
  if (at === 'markdown') await showView(wrapper, 'Markdown')
  return wrapper
}

/** A button by its name for a screen reader, or its words. */
const button = (w: VueWrapper, name: string) => w.findAll('button').find(b => (b.attributes('aria-label') ?? b.text()) === name)!

/** Shows the deck beside its Markdown, or on its own, with the button of the bar. */
async function showView(w: VueWrapper, name: 'Slides' | 'Markdown') {
  const markdown = button(w, 'Markdown')
  if ((markdown.attributes('aria-pressed') === 'true') !== (name === 'Markdown')) await markdown.trigger('click')
  await settle()
}

const vm = (w: VueWrapper) => w.vm as unknown as { settle: () => Promise<void>, refresh: () => Promise<void> }

/** The slides of the rail, by the name each one has for a screen reader. */
const titles = (w: VueWrapper) => w.findAll('.rail .thumb').map(t => /^Slide \d+: (.*?)(, has suggestions)?$/.exec(t.attributes('aria-label')!)?.[1])

/** Picks "Files and suggestions" in the deck's menu, or the item that hides them. */
async function togglePanel(w: VueWrapper) {
  await w.find('button.more[aria-label="More"]').trigger('click')
  await settle()
  const item = [...document.querySelectorAll<HTMLElement>('.deck-menu [role="menuitem"]')].find(each => /files and suggestions/i.test(each.textContent))
  const said = item?.textContent.trim()
  item?.click()
  await settle()
  return said
}

const SHED = { anchor: '- Bed 3: beans along the fence\n', after: '- Shed roof in February, when Anna\'s tiles arrive\n', author: 'Claude' }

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

describe('Folio Slides', () => {
  it('finds a deck with that name before those that only say it, and not by the settings of its file', async () => {
    const fake = new SlidesFake()
    for (let n = 0; n < 9; n++) fake.agentWrites(fake.root, `---\nmarp: true\npaginate: true\n---\n\n<!-- _class: cover -->\n\n# Talk ${n}\n\nIn the greenhouse.\n`)
    fake.agentWrites(fake.root, '# Zinc greenhouse\n')
    await open(fake)
    expect((await inFind('greenhouse')).slice(0, 2)).toEqual(['Zinc greenhouse, Deck', expect.stringMatching(/^Talk \d, “.*In the greenhouse.”$/)])
    for (const setting of ['paginate', 'cover']) expect(await inFind(setting)).toEqual([`New deck “${setting}”`])
  })

  it('opens the deck an agent wrote over MCP, and shows its next change without a reload', async () => {
    const fake = new SlidesFake()
    const iri = fake.agentWrites(fake.root, AGENT_DECK)
    const app = await open(fake)
    expect(titles(app)).toEqual(['Allotment season 2027', 'Three beds this season'])
    expect(await togglePanel(app)).toBe('Files and suggestions')
    expect(app.text()).toContain('Made by Claude')
    expect(app.text()).toContain('Marp format · 2 slides')

    fake.update(iri, `${AGENT_DECK}\n---\n\n## What it costs\n`, 'text/markdown')
    await vm(app).refresh()
    await settle()
    expect(titles(app)).toEqual(['Allotment season 2027', 'Three beds this season', 'What it costs'])
  })

  it('shows every deck first, and names the open one in the address', async () => {
    const fake = new SlidesFake()
    const iri = fake.agentWrites(fake.root, AGENT_DECK)
    const app = await open(fake, 'place')
    expect(app.find('.shelf h1').text()).toBe('Slides')
    expect(app.findAll('.pile-foot b').map(b => b.text())).toEqual(['Allotment season 2027'])
    expect(app.find('.pile-foot small').text()).toBe('2 slides')
    expect(app.find('.rail').exists()).toBe(false)
    await app.find('.pile').trigger('click')
    await settle()
    expect(titles(app)).toHaveLength(2)
    expect(window.location.hash).toBe(`#${encodeURIComponent(iri)}`)
    await app.find('.folio-apps button.current').trigger('click')
    await settle()
    expect(app.find('.shelf').exists()).toBe(true)
    expect(window.location.hash).toBe('')
  })

  it('opens a blank deck at once, and stores it with its first words, as a Deck in a Slides folder', async () => {
    const fake = new SlidesFake()
    const app = await open(fake)
    await button(app, 'New slides').trigger('click')
    await settle()
    const decks = () => [...fake.resources.values()].filter(r => r.conformsTo.includes(KINDS.deck))
    await vm(app).settle()
    expect(app.findAll('.rail .thumb')).toHaveLength(1)
    expect(decks()).toHaveLength(0)
    app.findComponent({ name: 'SlideStage' }).vm.$emit('write', '---\nmarp: true\n---\n\n# Orchard plan\n')
    await vm(app).settle()
    await settle()
    expect(decks()).toHaveLength(1)
    expect(decks()[0]!.body).toContain('# Orchard plan')
    expect(fake.metadataOf(decks()[0]!.parent!)).toContain('"Slides"')
    expect(app.find('.deck-name').text()).toBe('Orchard plan')
    // Stored, the deck is keyed by its address; it stays the open deck, marked in the list.
    expect(app.findAll('.folio-nav[aria-current="page"]').map(b => b.text())).toContain('Orchard plan')
    expect(window.location.hash).not.toBe('')
  })

  // Leaving Folio by a link of the sidebar or by closing the tab gives the device no time for what was not stored yet.
  it('stores a new deck at its first change, and goes on storing while the person types without a pause', async () => {
    const fake = new SlidesFake()
    const app = await open(fake)
    const stored = () => [...fake.resources.values()].filter(r => r.conformsTo.includes(KINDS.deck)).map(r => String(r.body))
    await button(app, 'New slides').trigger('click')
    await settle()
    const stage = app.findComponent({ name: 'SlideStage' })
    const type = (words: string) => stage.vm.$emit('write', `---\nmarp: true\n---\n\n# ${words}\n`)
    type('O')
    await settle()
    expect(stored()).toEqual([expect.stringContaining('# O\n')])
    // For two seconds no pause is as long as the 0.7 s after which a change is stored.
    for (let i = 1; i <= 20; i++) {
      type(`Orchard plan ${i}`)
      await new Promise(resolve => setTimeout(resolve, 100))
    }
    expect(stored()).toHaveLength(1)
    expect(stored()[0]).toMatch(/# Orchard plan 1\d\n/)
    // Pressing a link takes the caret out of the slide, and what was typed last is stored at once.
    type('Orchard plan, the end')
    await app.find('.slides-main').trigger('focusout')
    await settle()
    expect(stored()[0]).toContain('# Orchard plan, the end\n')
  })

  it('leaves nothing behind when a blank deck is left untouched', async () => {
    const fake = new SlidesFake()
    const app = await open(fake)
    await app.find('.folio-new').trigger('click')
    await settle()
    await app.find('.folio-apps button.current').trigger('click')
    await vm(app).settle()
    expect(app.find('.shelf').exists()).toBe(true)
    expect([...fake.resources.values()].some(r => r.conformsTo.includes(KINDS.deck))).toBe(false)
  })

  // THU-675: the browser went offline while the first read of the decks was still on its way, and "Folio could not
  // read your decks" took the place of the deck the person had just made.
  it('keeps a deck begun while the first read is on its way open when that read fails', async () => {
    const fake = new SlidesFake()
    let goOffline: () => void = () => undefined
    const offline = new Promise<void>(resolve => { goOffline = resolve })
    ;(fake as { serve: typeof fetch }).serve = async () => {
      await offline
      throw new TypeError('Failed to fetch')
    }
    const app = await open(fake)
    expect(app.text()).toContain('Opening your decks')
    await app.find('.folio-new').trigger('click')
    app.findComponent({ name: 'SlideStage' }).vm.$emit('write', '# Orchard plan\n')
    await settle()
    goOffline()
    await settle()
    expect(app.text()).not.toContain('could not read your decks')
    expect(titles(app)[0]).toBe('Orchard plan')
    expect(app.find('.deck-name').text()).toBe('Orchard plan')
  })

  it('says it could not read the decks when the first read fails and none is on this device', async () => {
    const fake = new SlidesFake()
    ;(fake as { serve: typeof fetch }).serve = async () => {
      throw new TypeError('Failed to fetch')
    }
    const app = await open(fake)
    expect(app.text()).toContain('could not read your decks')
  })

  it('makes a deck from a starter, in a theme, with the name typed (Figma v67)', async () => {
    const fake = new SlidesFake()
    const app = await open(fake)
    await button(app, 'From an example').trigger('click')
    await app.find('.new-field').setValue('Allotment season 2028')
    await app.find('[role="radio"][aria-label^="Night"]').trigger('click')
    await app.find('[role="radio"][aria-label^="Weekly review"]').trigger('click')
    await app.find('.new-deck').trigger('submit')
    await vm(app).settle()
    await settle()
    const deck = [...fake.resources.values()].find(r => r.conformsTo.includes(KINDS.deck))!
    expect(deck.body).toContain('theme: night')
    expect(deck.body).toContain('footer: Allotment season 2028')
    expect(titles(app)).toEqual(['Allotment season 2028', 'This week', 'Blocked', 'Next week'])
    expect(app.find('.folio-pages').text()).toContain('Allotment season 2028')
  })

  it('renames a deck in the top bar: the title, footer and cover change, and an empty name is not saved', async () => {
    const fake = new SlidesFake()
    const iri = fake.agentWrites(fake.root, AGENT_DECK)
    const app = await open(fake)
    await app.find('.deck-name').trigger('click')
    const field = app.find('.rename-field')
    await field.setValue('')
    await field.trigger('keydown', { key: 'Enter' })
    expect(app.text()).toContain('A deck needs a name')
    await field.setValue('Allotment season 2028')
    await field.trigger('keydown', { key: 'Enter' })
    await vm(app).settle()
    await settle()
    expect(titles(app)[0]).toBe('Allotment season 2028')
    expect(fake.resources.get(iri)!.body).toContain('title: Allotment season 2028')
    expect(fake.resources.get(iri)!.body).toContain('# Allotment season 2028')
    expect(app.find('.deck-name').text()).toBe('Allotment season 2028')
  })

  it('leaves a name from another device alone when the name field closes as it was', async () => {
    const fake = new SlidesFake()
    const iri = fake.agentWrites(fake.root, AGENT_DECK)
    const app = await open(fake)
    await app.find('.deck-name').trigger('click')
    fake.update(iri, AGENT_DECK.replaceAll('Allotment season 2027', 'The allotment'), 'text/markdown')
    await vm(app).refresh()
    await settle()
    await app.find('.rename-field').trigger('blur')
    await vm(app).settle()
    await settle()
    expect(app.find('.deck-name').text()).toBe('The allotment')
    expect(fake.resources.get(iri)!.body).not.toContain('Allotment season 2027')
  })

  it('stays on the open slide when slides come before it elsewhere', async () => {
    const fake = new SlidesFake()
    const iri = fake.agentWrites(fake.root, AGENT_DECK)
    const app = await open(fake)
    await app.findAll('.rail .thumb')[1]!.trigger('click')
    fake.update(iri, AGENT_DECK.replace('## Three beds this season', '## Why we garden\n\n---\n\n## Three beds this season'), 'text/markdown')
    await vm(app).refresh()
    await settle()
    expect(titles(app)).toEqual(['Allotment season 2027', 'Why we garden', 'Three beds this season'])
    expect(app.findAll('.rail .thumb').findIndex(each => each.attributes('aria-current') !== undefined)).toBe(2)
  })

  describe('a deck another app changes while the person writes in it', () => {
    /** What typing on a slide or in the Markdown hands to the app. */
    const typed = (app: VueWrapper, from: string, to: string) => {
      const state = (app.vm as unknown as { $: { setupState: { edit: (text: string) => void, text: string } } }).$.setupState
      state.edit(state.text.replace(from, to))
    }

    it('keeps both when the other change comes in before what is typed is stored', async () => {
      const fake = new SlidesFake()
      const iri = fake.agentWrites(fake.root, AGENT_DECK)
      const app = await open(fake)
      typed(app, 'Three beds', 'Four beds')
      fake.update(iri, AGENT_DECK.replace('# Allotment season 2027', '# Allotment season 2028').replace('- Bed 3', '- Bed 1: peas\n- Bed 3'), 'text/markdown')
      await vm(app).refresh()
      await settle()
      expect(titles(app)).toEqual(['Allotment season 2028', 'Four beds this season'])
      await vm(app).settle()
      await settle()
      const { body } = fake.resources.get(iri)!
      expect(body).toBe(AGENT_DECK.replace('# Allotment season 2027', '# Allotment season 2028').replace('- Bed 3', '- Bed 1: peas\n- Bed 3').replace('Three beds', 'Four beds'))
      expect(app.find('.slides-notice').exists()).toBe(false)
    })

    it('keeps both when the two are stored at the same moment', async () => {
      const fake = new SlidesFake()
      const iri = fake.agentWrites(fake.root, AGENT_DECK)
      const app = await open(fake)
      typed(app, 'Three beds', 'Four beds')
      fake.update(iri, AGENT_DECK.replace('# Allotment season 2027', '# Allotment season 2028'), 'text/markdown')
      await vm(app).settle()
      await settle()
      await vm(app).settle()
      await settle()
      expect(titles(app)).toEqual(['Allotment season 2028', 'Four beds this season'])
      expect(fake.resources.get(iri)!.body).toBe(AGENT_DECK.replace('# Allotment season 2027', '# Allotment season 2028').replace('Three beds', 'Four beds'))
      expect(app.find('.slides-notice').exists()).toBe(false)
    })

    it('keeps the words of the person where both changed the same text, and says so', async () => {
      const fake = new SlidesFake()
      const iri = fake.agentWrites(fake.root, AGENT_DECK)
      const app = await open(fake)
      typed(app, 'Three beds', 'Four beds')
      fake.update(iri, AGENT_DECK.replace('Three beds', 'Five beds'), 'text/markdown')
      await vm(app).settle()
      await settle()
      await vm(app).settle()
      await settle()
      expect(titles(app)).toEqual(['Allotment season 2027', 'Four beds this season'])
      expect(fake.resources.get(iri)!.body).toContain('Four beds')
      expect(app.find('.slides-notice').text()).toContain('Where you both changed the same text, yours is in the deck.')
    })
  })

  describe('deleting a deck', () => {
    /** Deletes the open deck from the deck menu. */
    async function remove(app: VueWrapper) {
      await app.find('button.more[aria-label="More"]').trigger('click')
      await settle()
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true })
      ;[...document.querySelectorAll<HTMLElement>('.deck-menu [role="menuitem"]')].find(each => each.textContent.trim() === 'Delete deck')!.click()
      await settle()
    }

    it('takes the deck away at once and offers Undo, and deletes it when the note goes', async () => {
      const fake = new SlidesFake()
      const iri = fake.agentWrites(fake.root, AGENT_DECK)
      const app = await open(fake)
      await remove(app)
      expect(app.find('.move-note').text()).toContain('Deleted “Allotment season 2027”')
      expect(app.find('.shelf').exists()).toBe(true)
      expect(app.findAll('.pile')).toHaveLength(0)
      expect(fake.resources.has(iri)).toBe(true)
      await vi.advanceTimersByTimeAsync(6000)
      await vm(app).settle()
      await settle()
      expect(app.find('.move-note').exists()).toBe(false)
      expect(fake.resources.has(iri)).toBe(false)
      expect(app.find('.shelf').exists()).toBe(true)
      expect(app.findAll('.pile')).toHaveLength(0)
    })

    it('brings the deck back on Undo, with its address and what was typed last', async () => {
      const fake = new SlidesFake()
      const iri = fake.agentWrites(fake.root, AGENT_DECK)
      const app = await open(fake)
      ;(app.vm as unknown as { $: { setupState: { edit: (text: string) => void } } }).$.setupState.edit(AGENT_DECK.replace('Three beds', 'Four beds'))
      await remove(app)
      await app.find('.move-note button').trigger('click')
      await settle()
      expect(titles(app)).toEqual(['Allotment season 2027', 'Four beds this season'])
      await vi.advanceTimersByTimeAsync(10_000)
      await vm(app).settle()
      expect(fake.resources.get(iri)!.body).toContain('Four beds this season')
      expect(window.localStorage.getItem(HELD)).toBeNull()
    })

    it('deletes a deck on the next visit when the tab was closed while Undo showed', async () => {
      const fake = new SlidesFake()
      const iri = fake.agentWrites(fake.root, AGENT_DECK)
      window.localStorage.setItem(HELD, JSON.stringify({ [iri]: Date.now() - 60_000 }))
      const app = await open(fake)
      await vm(app).settle()
      await settle()
      expect(app.find('.shelf').exists()).toBe(true)
      expect(app.findAll('.pile')).toHaveLength(0)
      expect(fake.resources.has(iri)).toBe(false)
    })
  })

  it('shows a suggestion as a tracked change, and changes the deck only when the person accepts it', async () => {
    const fake = new SlidesFake()
    const iri = fake.agentWrites(fake.root, AGENT_DECK)
    const suggestion = fake.agentSuggests(iri, SHED)
    const app = await open(fake)
    expect(app.find('.suggestion-bar').text()).toContain('Claude suggested 1 change')
    // The change is on slide 2: nothing to accept while slide 1 shows.
    expect(app.find('.suggestion-bar .bar-accept').exists()).toBe(false)
    await app.find('.suggestion-bar [aria-label="Next suggestion"]').trigger('click')
    expect(app.findAll('.rail .thumb')[1]!.attributes('aria-current')).toBe('true')
    expect(app.find('.suggestion-words').text()).toBe('Claude · Adds "Shed roof in February, when Anna\'s tiles arrive"')
    expect(app.findAll('.rail .rail-dot')).toHaveLength(1)
    expect(fake.resources.get(iri)!.body).not.toContain('Shed roof')

    await app.find('.suggestion-bar .bar-accept').trigger('click')
    await vm(app).settle()
    await settle()
    expect(fake.resources.get(iri)!.body).toContain('- Shed roof in February, when Anna\'s tiles arrive')
    expect(fake.resources.has(suggestion)).toBe(false)
    expect(app.find('.suggestion-bar').exists()).toBe(false)
    expect(app.findAll('.rail .rail-dot')).toHaveLength(0)
  })

  it('leaves the deck as it was when the person rejects a suggestion', async () => {
    const fake = new SlidesFake()
    const iri = fake.agentWrites(fake.root, AGENT_DECK)
    const suggestion = fake.agentSuggests(iri, { before: 'beans', after: 'peas' })
    const app = await open(fake)
    await app.findAll('.rail .thumb')[1]!.trigger('click')
    await app.find('.suggestion-bar .bar-reject').trigger('click')
    await vm(app).settle()
    await settle()
    expect(fake.resources.get(iri)!.body).toBe(AGENT_DECK)
    expect(fake.resources.has(suggestion)).toBe(false)
  })

  it('writes the deck\'s title into its metadata, about the deck by its full IRI', async () => {
    const fake = new SlidesFake()
    const iri = fake.agentWrites(fake.root, AGENT_DECK)
    const app = await open(fake)
    await showView(app, 'Markdown')
    const editor = app.findComponent({ name: 'MarkdownEditor' })
    editor.vm.$emit('update:modelValue', AGENT_DECK.replace('title: Allotment season 2027', 'title: Allotment plan 2027'))
    await vm(app).settle()
    await settle()
    expect(fake.resources.get(iri)!.body).toContain('title: Allotment plan 2027')
    expect(fake.metadataOf(iri)).toContain(`<${iri}> <http://purl.org/dc/terms/title> "Allotment plan 2027"`)
    expect(fake.metadataOf(iri)).toContain(KINDS.deck)
  })

  it('asks to read and remove suggestions only, and for its own kinds in full', () => {
    const asks = [PARTS.slides.access].flat()
    expect(asks.find(ask => ask.datatypes.includes(KINDS.deck))?.actions).toEqual(['read', 'create', 'modify', 'delete'])
    expect(asks.find(ask => ask.datatypes.some(kind => kind.endsWith('#Suggestion')))?.actions).toEqual(['read', 'delete'])
  })

  it('shows a deck beside its Markdown, without rail or panel (Figma v129), and remembers that on this device', async () => {
    const fake = new SlidesFake()
    fake.agentWrites(fake.root, AGENT_DECK)
    const app = await open(fake, 'markdown')
    expect(button(app, 'Markdown').attributes('aria-pressed')).toBe('true')
    expect(app.find('.split .editor').exists()).toBe(true)
    expect(app.find('.split-preview .slide-card').exists()).toBe(true)
    expect(app.find('.split-pager').text()).toContain('Slide 1 of 2')
    expect(app.find('.rail').exists()).toBe(false)
    expect(app.find('.panel').exists()).toBe(false)
    expect(window.localStorage.getItem('folio.slides.view')).toBe('markdown')
    await showView(app, 'Slides')
    expect(app.find('.rail').exists()).toBe(true)
    expect(app.find('.split').exists()).toBe(false)
  })

  it('says beside the slide that an agent suggested changes, and opens them in the Slides view (Figma v129)', async () => {
    const fake = new SlidesFake()
    const iri = fake.agentWrites(fake.root, AGENT_DECK)
    fake.agentSuggests(iri, SHED)
    const app = await open(fake, 'markdown')
    expect(app.find('.split-suggest').text()).toContain('Claude suggested 1 change')
    await app.find('.split-suggest').trigger('click')
    await settle()
    expect(app.findAll('.rail .thumb')[1]!.attributes('aria-current')).toBe('true')
    expect(app.find('.suggestion-bar .bar-accept').exists()).toBe(true)
    expect(app.find('.panel').exists()).toBe(false)
  })

  it('steps through the suggestions in the order of the slides, round and back', async () => {
    const fake = new SlidesFake()
    const iri = fake.agentWrites(fake.root, AGENT_DECK)
    fake.agentSuggests(iri, SHED)
    fake.agentSuggests(iri, { before: 'Start with the garlic.', after: 'Start with the onions.', author: 'Claude' })
    fake.agentSuggests(iri, { before: '# Allotment season 2027', after: '# Allotment season 2028', author: 'Claude' })
    const app = await open(fake)
    const step = (name: string) => app.find(`.suggestion-bar [aria-label="${name} suggestion"]`).trigger('click')
    const now = () => [app.find('.suggestion-bar output').text(), app.findAll('.rail .thumb').findIndex(t => t.attributes('aria-current') === 'true') + 1]
    expect(now()).toEqual(['1 of 3', 1])
    await step('Next')
    expect(now()).toEqual(['2 of 3', 2])
    await step('Next')
    expect(now()).toEqual(['3 of 3', 2])
    expect(app.find('.suggestion-words').text()).toContain('onions')
    await step('Next')
    expect(now()).toEqual(['1 of 3', 1])
    await step('Previous')
    expect(now()).toEqual(['3 of 3', 2])
  })

  it('says that a suggestion is out of date, and shows it in the panel', async () => {
    const fake = new SlidesFake()
    const iri = fake.agentWrites(fake.root, AGENT_DECK)
    fake.agentSuggests(iri, { before: 'tomatoes', after: 'peas', author: 'Claude' })
    const app = await open(fake)
    expect(app.find('.suggestion-words').text()).toBe('Claude suggested 1 change, now out of date')
    expect(app.find('.bar-accept').exists()).toBe(false)
    await app.find('.bar-open').trigger('click')
    expect(app.find('.panel .suggestion.stale').text()).toContain('The deck changed where this suggestion was.')
  })

  it('keeps the panel closed until the deck\'s menu opens it, also from the Markdown view', async () => {
    const fake = new SlidesFake()
    fake.agentWrites(fake.root, AGENT_DECK)
    const app = await open(fake)
    expect(app.find('.panel').exists()).toBe(false)
    expect(await togglePanel(app)).toBe('Files and suggestions')
    expect(app.find('.panel').exists()).toBe(true)
    expect(await togglePanel(app)).toBe('Hide files and suggestions')
    expect(app.find('.panel').exists()).toBe(false)
    await showView(app, 'Markdown')
    expect(await togglePanel(app)).toBe('Files and suggestions')
    expect(app.find('.rail').exists()).toBe(true)
    expect(app.find('.panel').exists()).toBe(true)
  })

  it('goes to the slide a suggestion is on from its card or from the button that holds its words', async () => {
    const fake = new SlidesFake()
    const iri = fake.agentWrites(fake.root, AGENT_DECK)
    fake.agentSuggests(iri, SHED)
    const app = await open(fake)
    await togglePanel(app)
    expect(app.find('article.suggestion button.card-focus').exists()).toBe(true)
    expect(app.findAll('.rail .thumb')[0]!.attributes('aria-current')).toBe('true')
    await app.find('article.suggestion').trigger('click')
    expect(app.findAll('.rail .thumb')[1]!.attributes('aria-current')).toBe('true')
    await app.findAll('.rail .thumb')[0]!.trigger('click')
    await app.find('article.suggestion button.card-focus').trigger('click')
    expect(app.findAll('.rail .thumb')[1]!.attributes('aria-current')).toBe('true')
  })

  it('shows suggested speaker notes as a tracked change, and opens the notes field when they are clicked', async () => {
    const fake = new SlidesFake()
    const iri = fake.agentWrites(fake.root, AGENT_DECK)
    fake.agentSuggests(iri, { before: 'Start with the garlic.', after: 'Start with the garlic and the onions.', author: 'Claude' })
    const app = await open(fake)
    await app.findAll('.rail .thumb')[1]!.trigger('click')
    const notes = app.find('p#speaker-notes')
    expect(notes.attributes('role')).toBe('button')
    expect(notes.find('ins.tracked-ins').exists()).toBe(true)
    await notes.trigger('click')
    expect(app.find('textarea#speaker-notes').exists()).toBe(true)
  })

  it('saves speaker notes into the deck\'s Markdown', async () => {
    const fake = new SlidesFake()
    const iri = fake.agentWrites(fake.root, AGENT_DECK)
    const app = await open(fake)
    await app.findAll('.rail .thumb')[1]!.trigger('click')
    await app.find('textarea#speaker-notes').setValue('Ask Anna about the fence.')
    await vm(app).settle()
    await settle()
    expect(fake.resources.get(iri)!.body).toContain('<!-- Ask Anna about the fence. -->')
    expect(fake.resources.get(iri)!.body).not.toContain('Start with the garlic')
  })

  describe('whole slides', () => {
    const THREE = '---\nmarp: true\n---\n\n# One\n\n---\n\n## Two\n\n---\n\n## Three\n'

    async function three() {
      const fake = new SlidesFake()
      const iri = fake.agentWrites(fake.root, THREE)
      const app = await open(fake)
      return { app, body: async () => { await vm(app).settle(); return fake.resources.get(iri)!.body as string } }
    }

    it('moves a slide with a drag and with Alt and an arrow key', async () => {
      const { app, body } = await three()
      await app.findAll('.rail .thumb')[2]!.trigger('dragstart')
      await app.findAll('.rail li')[0]!.trigger('drop')
      expect(titles(app)).toEqual(['Three', 'One', 'Two'])
      await app.findAll('.rail .thumb')[0]!.trigger('keydown', { key: 'ArrowDown', altKey: true })
      expect(titles(app)).toEqual(['One', 'Three', 'Two'])
      expect(app.findAll('.rail .thumb')[1]!.attributes('aria-current')).toBe('true')
      expect(await body()).toBe('---\nmarp: true\n---\n\n# One\n\n---\n\n## Three\n\n---\n\n## Two\n')
    })

    it('copies a slide, deletes one, and brings it back with Undo', async () => {
      const { app, body } = await three()
      await button(app, 'The same slide again').trigger('click')
      expect(titles(app)).toEqual(['One', 'One', 'Two', 'Three'])
      await button(app, 'Delete this slide').trigger('click')
      expect(titles(app)).toEqual(['One', 'Two', 'Three'])
      await app.findAll('.rail .thumb')[2]!.trigger('keydown', { key: 'Delete' })
      expect(titles(app)).toEqual(['One', 'Two'])
      expect(app.find('.move-note').text()).toContain('Deleted slide 3')
      await app.find('.move-note button').trigger('click')
      expect(app.find('.move-note').exists()).toBe(false)
      expect(await body()).toBe(THREE)
    })

    it('ends the offer to undo when the deck changed since', async () => {
      const { app } = await three()
      await button(app, 'Delete this slide').trigger('click')
      await app.find('textarea#speaker-notes').setValue('Say hello.')
      expect(app.find('.move-note').exists()).toBe(false)
    })

    it('gives a slide another layout and the deck another look', async () => {
      const { app, body } = await three()
      await app.findAll('.rail .thumb')[1]!.trigger('click')
      await button(app, 'Layout: Title and points').trigger('click')
      expect(app.find('[role="dialog"][aria-label="Layout of this slide"]').exists()).toBe(true)
      await app.find('.layout[aria-label^="Section"]').trigger('click')
      await button(app, 'Glaze').trigger('click')
      expect(button(app, 'Layout: Section').exists()).toBe(true)
      expect(button(app, 'Glaze').attributes('aria-pressed')).toBe('true')
      expect(await body()).toContain('<!-- _class: part -->\n\n## Two\n')
      expect(await body()).toContain('theme: glaze')
    })

    it('adds a slide after the open one', async () => {
      const { app } = await three()
      await app.find('.rail .add').trigger('click')
      await app.find('.blank').trigger('click')
      expect(titles(app)).toEqual(['One', 'New slide', 'Two', 'Three'])
    })
  })

  it('says why a slide with a suggestion on it cannot be typed on yet', async () => {
    const fake = new SlidesFake()
    const iri = fake.agentWrites(fake.root, AGENT_DECK)
    fake.agentSuggests(iri, SHED)
    const app = await open(fake)
    await app.findAll('.rail .thumb')[1]!.trigger('click')
    await app.find('.stage-press').trigger('click')
    expect(app.find('.slides-notice').text()).toContain('Accept or reject the suggestion first')
  })

  describe('presenting', () => {
    const key = async (name: string) => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: name }))
      await settle()
    }

    it('shows the slides alone, and starts from the page with every deck too', async () => {
      const { open: opens } = opensWindows()
      const fake = new SlidesFake()
      fake.agentWrites(fake.root, AGENT_DECK)
      const app = await open(fake, 'place')
      await button(app, 'Present Allotment season 2027').trigger('click')
      expect(app.find('[role="dialog"].present').exists()).toBe(true)
      await key('Escape')
      await button(app, 'Present').trigger('click')
      expect(app.find('[role="dialog"].present').exists()).toBe(true)
      expect(opens).not.toHaveBeenCalled()
    })

    it('opens the notes with a second window for the audience, and comes back at the slide it ended on', async () => {
      const { opened } = opensWindows()
      const fake = new SlidesFake()
      fake.agentWrites(fake.root, AGENT_DECK)
      const app = await open(fake)
      await button(app, 'Present').trigger('click')
      await app.findAll('.present .control').find(b => b.text() === 'Second window')!.trigger('click')
      await settle()
      expect(opened).toHaveLength(1)
      expect(opened[0]!.document.title).toBe('Allotment season 2027')
      expect(app.find('.present .count').text()).toBe('1 / 2')
      await key('ArrowRight')
      expect(app.find('.presenter .words').text()).toBe('Start with the garlic.')
      await key('Escape')
      expect(app.find('.presenter').exists()).toBe(false)
      expect(opened[0]!.closed).toBe(true)
      expect(app.findAll('.rail .thumb')[1]!.attributes('aria-current')).toBe('true')
    })

    it('goes from the slides to the notes and back, at the same slide', async () => {
      const { opened } = opensWindows()
      const fake = new SlidesFake()
      fake.agentWrites(fake.root, AGENT_DECK)
      const app = await open(fake)
      await button(app, 'Present').trigger('click')
      await key('ArrowRight')
      await key('s')
      expect(app.find('.presenter .small').text()).toBe('Slide 2 of 2')
      expect(opened).toHaveLength(0)
      await app.findAll('.present .control').find(b => b.text() === 'Notes')!.trigger('click')
      await settle()
      expect(app.find('.presenter').exists()).toBe(false)
      expect(app.find('.present .count').text()).toBe('2 / 2')
    })
  })

  describe('on a phone', () => {
    it('opens the notes from the slides, without another window', async () => {
      onPhone()
      const { open: opens } = opensWindows()
      const fake = new SlidesFake()
      fake.agentWrites(fake.root, AGENT_DECK)
      const app = await open(fake)
      await button(app, 'Present').trigger('click')
      expect(app.find('.present').text()).not.toContain('Second window')
      await app.findAll('.present .control').find(b => b.text() === 'Notes')!.trigger('click')
      await settle()
      expect(app.find('.presenter').classes()).toContain('phone')
      expect(app.find('.present').text()).not.toMatch(/second window/i)
      expect(opens).not.toHaveBeenCalled()
    })

    it('shares the deck from the menu, in a bottom sheet (round v235, 1253:324)', async () => {
      onPhone()
      const fake = new SlidesFake()
      fake.agentWrites(fake.root, AGENT_DECK)
      const app = await open(fake)
      await app.find('.slides-phone-more').trigger('click')
      await app.findAll('.menu [role="menuitem"]').find(each => each.text() === 'Share')!.trigger('click')
      await settle()
      expect(app.find('.menu').exists()).toBe(false)
      expect(document.querySelector('.share-panel h2')?.textContent).toMatch(/^Share /)
    })

    it.each([['says that the notes go along with the deck', '<!-- Ask Anna first. -->', true], ['says nothing of notes where there are none', '', false]])('%s', async (_, notes, said) => {
      onPhone()
      const fake = new SlidesFake()
      fake.agentWrites(fake.root, `---\nmarp: true\n---\n\n# The garden\n\n${notes}\n`)
      const app = await open(fake)
      await app.find('.slides-phone-more').trigger('click')
      await app.findAll('.menu [role="menuitem"]').find(each => each.text() === 'Share')!.trigger('click')
      await settle()
      expect(document.querySelector('.share-panel')!.textContent!.includes('Your speaker notes go along with the deck.')).toBe(said)
    })

    it('shows one row of controls, the slide, its notes and the slides as a strip', async () => {
      onPhone()
      const fake = new SlidesFake()
      fake.agentWrites(fake.root, AGENT_DECK)
      const app = await open(fake)
      expect(app.findAll('.desk-bar button').map(b => b.attributes('aria-label') ?? b.text()))
        .toEqual(['Layout: Title and points', ...DECK_THEMES.map(t => t.name), 'Add a picture or a file', 'Markdown', 'The same slide again', 'Delete this slide', 'Present'])
      await button(app, DECK_THEMES[1]!.name).trigger('click')
      expect(button(app, DECK_THEMES[1]!.name).attributes('aria-pressed')).toBe('true')
      expect(app.find('.panel').exists()).toBe(false)
      expect(app.findAll('.rail.strip .thumb')).toHaveLength(2)
      const slide = app.find('.slide-card')
      await slide.trigger('touchstart', { touches: [{ clientX: 300, clientY: 200 }] })
      await slide.trigger('touchend', { changedTouches: [{ clientX: 100, clientY: 210 }] })
      expect(app.findAll('.rail .thumb')[1]!.attributes('aria-current')).toBe('true')
    })

    it('opens on every deck, and goes back there from a deck', async () => {
      onPhone()
      const fake = new SlidesFake()
      fake.agentWrites(fake.root, AGENT_DECK)
      const app = await open(fake, 'place')
      expect(app.find('.folio').classes()).toContain('phone-main')
      expect(app.find('.shelf').exists()).toBe(true)
      expect(app.find('.slides-phone-bar').exists()).toBe(false)
      await app.find('.pile').trigger('click')
      await app.find('.slides-phone-back').trigger('click')
      expect(app.find('.shelf').exists()).toBe(true)
      await app.find('.pile').trigger('click')
      await app.findAll('.folio-tab').find(tab => tab.text() === 'Slides')!.trigger('click')
      expect(app.find('.shelf').exists()).toBe(true)
    })

    it('opens the deck a link names, such as one from Folio Docs', async () => {
      onPhone()
      const fake = new SlidesFake()
      const iri = fake.agentWrites(fake.root, AGENT_DECK)
      window.location.hash = encodeURIComponent(iri)
      try {
        const app = await open(fake, 'place')
        expect(app.find('.shelf').exists()).toBe(false)
        expect(titles(app)).toHaveLength(2)
      }
      finally {
        window.location.hash = ''
      }
    })

    it('accepts a suggestion from the sheet the suggestion bar opens', async () => {
      onPhone()
      const fake = new SlidesFake()
      const iri = fake.agentWrites(fake.root, AGENT_DECK)
      fake.agentSuggests(iri, SHED)
      const app = await open(fake)
      expect(app.find('.suggest-chip').text()).toContain('Claude suggested 1 change')
      await app.find('.suggest-chip').trigger('click')
      expect(app.find('[role="dialog"][aria-label="About this deck"]').exists()).toBe(true)
      await app.find('.suggestion .accept').trigger('click')
      await vm(app).settle()
      await settle()
      expect(fake.resources.get(iri)!.body).toContain('- Shed roof in February, when Anna\'s tiles arrive')
      expect(app.find('.suggest-chip').exists()).toBe(false)
    })

    /** A key of the bar above the keyboard. */
    const barKey = (app: VueWrapper, name: string) => app.find(`.typing-pill button[aria-label="${name}"]`)
    const textOf = (app: VueWrapper) => app.findComponent({ name: 'MarkdownEditor' }).props('modelValue') as string
    async function openText(fake = new SlidesFake()) {
      onPhone()
      fake.agentWrites(fake.root, AGENT_DECK)
      const app = await open(fake)
      await showView(app, 'Markdown')
      app.findComponent({ name: 'MarkdownEditor' }).vm.$emit('focus', true)
      await settle()
      return app
    }

    it('keeps the slide in sight of a deck as text, with one bar and Done while typing (round v336)', async () => {
      const app = await openText()
      expect(app.find('.preview-strip').text()).toContain('Slide 1 of 2')
      expect(app.find('.preview-strip .preview-slide').exists()).toBe(true)
      expect(app.find('.desk-bar').exists()).toBe(false)
      expect(app.find('.slides-phone-back').exists()).toBe(false)
      expect(app.findAll('.typing-pill button').map(each => each.attributes('aria-label'))).toEqual(['New slide', 'Bold', 'List', 'Picture', 'Speaker note', 'Undo'])
      await app.find('.slides-phone-done').trigger('click')
      app.findComponent({ name: 'MarkdownEditor' }).vm.$emit('focus', false)
      await settle()
      expect(app.find('.typing-pill').exists()).toBe(false)
      expect(app.find('.desk-bar').exists()).toBe(true)
    })

    it('writes Markdown with the keys of the bar, and takes it back', async () => {
      // The test DOM tells of a new selection in the middle of an update, which a focused CodeMirror refuses.
      vi.spyOn(HTMLElement.prototype, 'focus').mockImplementation(() => undefined)
      const app = await openText()
      const was = textOf(app)
      expect(barKey(app, 'Undo').attributes('aria-disabled')).toBe('true')
      await barKey(app, 'List').trigger('click')
      await settle()
      expect(textOf(app)).toBe(`- ${was}`)
      expect(barKey(app, 'Undo').attributes('aria-disabled')).toBe('false')
      await barKey(app, 'List').trigger('click')
      await settle()
      expect(textOf(app)).toBe(was)
      await barKey(app, 'Undo').trigger('click')
      await barKey(app, 'Undo').trigger('click')
      await settle()
      expect(textOf(app)).toBe(was)
      await barKey(app, 'Bold').trigger('click')
      await barKey(app, 'Speaker note').trigger('click')
      await barKey(app, 'New slide').trigger('click')
      await settle()
      expect(textOf(app)).toMatch(/^\*\*\*\*---\n<!-- {2}-->\n\n---\n\n## \n/)
      await barKey(app, 'Picture').trigger('click')
      await settle()
      expect(document.querySelector('[role="dialog"]')).not.toBeNull()
    })

    it('never brings the words of one deck into another with Undo, in the deck as text', async () => {
      vi.spyOn(HTMLElement.prototype, 'focus').mockImplementation(() => undefined)
      const fake = new SlidesFake()
      const app = await openText(fake)
      await barKey(app, 'List').trigger('click')
      await settle()
      expect(barKey(app, 'Undo').attributes('aria-disabled')).toBe('false')
      const other = fake.agentWrites(fake.root, '# Another deck\n')
      await vm(app).refresh()
      await settle()
      await app.findAll('.folio-pages button').find(each => each.text().includes('Another deck'))!.trigger('click')
      await settle()
      expect(textOf(app)).toBe('# Another deck\n')
      expect(app.find('.typing-pill').exists()).toBe(false)
      const editor = app.findComponent({ name: 'MarkdownEditor' })
      ;(editor.vm as unknown as { undo: () => void }).undo()
      await settle()
      expect(textOf(app)).toBe('# Another deck\n')
      expect(fake.resources.get(other)!.body).toBe('# Another deck\n')
    })

    it('has the tools step aside while typing on a slide, and a new slide in one tap, which Undo takes away', async () => {
      // The slide is drawn in the page itself: the test DOM has no document inside a frame.
      const drawn = new Map<HTMLElement, string>()
      vi.spyOn(SlideFrame.methods, 'box').mockReturnValue({ left: 0, top: 0 } as never)
      vi.spyOn(SlideFrame.methods, 'doc').mockImplementation(function (this: { $el: HTMLElement, slide: string }) {
        if (drawn.get(this.$el) !== this.slide) this.$el.innerHTML = this.slide
        drawn.set(this.$el, this.slide)
        return { querySelectorAll: (selector: string) => this.$el.querySelectorAll(selector) } as never
      } as never)
      onPhone()
      const fake = new SlidesFake()
      const iri = fake.agentWrites(fake.root, AGENT_DECK)
      const app = await open(fake)
      await app.find('.stage-press').trigger('click')
      await settle()
      const field = () => app.find<HTMLTextAreaElement>('.stage-field')
      expect(field().element.value).toBe('Allotment season 2027')
      expect(app.find('.desk-bar').exists()).toBe(false)
      expect(app.find('.rail.strip').exists()).toBe(false)
      expect(app.findAll('.typing-pill button').map(each => each.attributes('aria-label'))).toEqual(['New slide', 'Bold', 'Italic', 'List', 'Undo'])
      expect(barKey(app, 'List').attributes('aria-disabled')).toBe('true')

      await barKey(app, 'New slide').trigger('click')
      await settle()
      expect(field().element.value).toBe('New slide')
      await field().setValue('What is ready')
      await barKey(app, 'Italic').trigger('click')
      await vm(app).settle()
      await settle()
      expect(fake.resources.get(iri)!.body).toContain('# Allotment season 2027\n\n---\n\n## What is *ready*\n')
      for (const left of ['What is ready', 'New slide', 'Allotment season 2027']) {
        expect(barKey(app, 'Undo').attributes('aria-disabled')).toBe('false')
        await barKey(app, 'Undo').trigger('click')
        await settle()
        expect(field().element.value).toBe(left)
      }
      expect(barKey(app, 'Undo').attributes('aria-disabled')).toBe('true')
      await barKey(app, 'Bold').trigger('click')
      await barKey(app, 'List').trigger('click')
      await app.find('.slides-phone-done').trigger('click')
      await vm(app).settle()
      await settle()
      expect(fake.resources.get(iri)!.body).toBe(AGENT_DECK.replace('# Allotment season 2027', '# **Allotment season 2027**'))
      expect(app.find('.typing-pill').exists()).toBe(false)
      expect(titles(app)).toHaveLength(2)
    })

    it('adds a slide after the one shown from the end of the strip', async () => {
      onPhone()
      const fake = new SlidesFake()
      const iri = fake.agentWrites(fake.root, AGENT_DECK)
      const app = await open(fake)
      await app.find('.rail.strip .add').trigger('click')
      expect(app.text()).toContain('Add a slide after slide 1')
      await app.find('.blank-link').trigger('click')
      await vm(app).settle()
      await settle()
      expect(titles(app)).toEqual(['Allotment season 2027', 'New slide', 'Three beds this season'])
      expect(app.findAll('.rail .thumb')[1]!.attributes('aria-current')).toBe('true')
      expect(fake.resources.get(iri)!.body).toContain('# Allotment season 2027\n\n---\n\n## New slide\n')
    })

    it('adds a slide in a layout from the strip (Figma v67)', async () => {
      onPhone()
      const fake = new SlidesFake()
      const iri = fake.agentWrites(fake.root, AGENT_DECK)
      const app = await open(fake)
      await app.find('.rail.strip .add').trigger('click')
      await app.find('.layout[aria-label^="Big number"]').trigger('click')
      await vm(app).settle()
      await settle()
      expect(titles(app)).toEqual(['Allotment season 2027', '72%', 'Three beds this season'])
      expect(app.findAll('.rail .thumb')[1]!.attributes('aria-current')).toBe('true')
      expect(fake.resources.get(iri)!.body).toContain('<!-- _class: number -->\n\n# 72%')
    })

    it('stores a camera photo next to the deck without where it was taken, and puts it on the slide', async () => {
      onPhone()
      const fake = new SlidesFake()
      const iri = fake.agentWrites(fake.root, AGENT_DECK)
      const app = await open(fake)
      await button(app, 'Add a picture or a file').trigger('click')
      // A JPEG with an Exif block that names a place, as a phone camera writes one.
      const exif = [0x45, 0x78, 0x69, 0x66, 0, 0, 0x4D, 0x4D, 0, 42, 0, 0, 0, 8, 0, 0, ...new TextEncoder().encode('GPS Brussels')]
      const photo = new Uint8Array([0xFF, 0xD8, 0xFF, 0xE1, 0, exif.length + 2, ...exif, 0xFF, 0xDA, 0, 4, 1, 2, 0xFF, 0xD9])
      const input = app.find('.photo-input')
      Object.defineProperty(input.element, 'files', { value: [new File([photo], 'IMG_0001.jpg', { type: 'image/jpeg' })], configurable: true })
      await input.trigger('change')
      await settle()
      await vm(app).settle()
      await settle()
      const stored = [...fake.resources.entries()].find(([, r]) => r.mediaType === 'image/jpeg')
      expect(stored).toBeDefined()
      const body = stored![1].body as unknown
      const text = typeof body === 'string' ? body : new TextDecoder('latin1').decode(new Uint8Array(body instanceof Blob ? await body.arrayBuffer() : body as ArrayBuffer))
      expect(text).not.toContain('Brussels')
      expect(fake.resources.get(iri)!.body).toContain(`](${stored![0]})`)
    })

    it('stores a picture from the Upload tab without where it was taken too', async () => {
      onPhone()
      const fake = new SlidesFake()
      fake.agentWrites(fake.root, AGENT_DECK)
      const app = await open(fake)
      await button(app, 'Add a picture or a file').trigger('click')
      await app.findAll('.insert-row')[0]!.trigger('click')
      await settle()
      const uploadTab = app.findAll('.tab').find(t => t.text().includes('Upload'))!
      await uploadTab.trigger('mousedown', { button: 0 })
      await uploadTab.trigger('click')
      await settle()
      const exif = [0x45, 0x78, 0x69, 0x66, 0, 0, 0x4D, 0x4D, 0, 42, 0, 0, 0, 8, 0, 0, ...new TextEncoder().encode('GPS Brussels')]
      const photo = new Uint8Array([0xFF, 0xD8, 0xFF, 0xE1, 0, exif.length + 2, ...exif, 0xFF, 0xDA, 0, 4, 1, 2, 0xFF, 0xD9])
      const input = app.find('.file-input')
      Object.defineProperty(input.element, 'files', { value: [new File([photo], 'IMG_0002.jpg', { type: 'image/jpeg' })], configurable: true })
      await input.trigger('change')
      await settle()
      await vm(app).settle()
      await settle()
      const stored = [...fake.resources.values()].find(r => r.mediaType === 'image/jpeg')
      expect(stored).toBeDefined()
      const body = stored!.body as unknown
      const text = typeof body === 'string' ? body : new TextDecoder('latin1').decode(new Uint8Array(body instanceof Blob ? await body.arrayBuffer() : body as ArrayBuffer))
      expect(text).not.toContain('Brussels')
    })

    it('opens the add-media dialog on the link tab from the Link or embed row', async () => {
      onPhone()
      const fake = new SlidesFake()
      fake.agentWrites(fake.root, AGENT_DECK)
      const app = await open(fake)
      await button(app, 'Add a picture or a file').trigger('click')
      const rows = app.findAll('.insert-row')
      expect(rows.map(r => r.find('.insert-name').text())).toEqual(['Image', 'Video', 'File', 'Link or embed', 'Take a photo'])
      await rows[3]!.trigger('click')
      await settle()
      expect(app.find('.insert-row').exists()).toBe(false)
      expect(app.find('#link-address').exists()).toBe(true)
    })
  })
})
