import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import type { VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'
import { garden, todo } from '@/docs/test/garden'
import { docsHarness } from '@/docs/test/mount'
import { PERSONA, StandIn } from '@/docs/test/stand-in'
import { TODO } from '@/docs/vocab'
import { heldKey } from '@/suite/held'
import { turn } from '@/suite/night'
import { recents } from '@/suite/switcher'
import { MemoryStore, Network } from '@/test/server'
import { firstWords, greeting } from './preview'

// Runs against the in-memory stand-in (src/docs/test/stand-in.ts), not a real server.

const leaderElection = { requestLeadership: async () => true, releaseLeadership: () => undefined, isLeader: () => true, onLeadershipChange: () => () => undefined }

let wrapper: VueWrapper | undefined
let device: { store: MemoryStore, outbox: MemoryStore }
beforeEach(() => {
  device = { store: new MemoryStore(), outbox: new MemoryStore() }
})
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  window.localStorage.clear()
  vi.restoreAllMocks()
})

async function until(ready: () => boolean) {
  for (let i = 0; i < 200 && !ready(); i++) {
    await flushPromises()
    await new Promise(resolve => setTimeout(resolve, 5))
  }
  expect(ready()).toBe(true)
}

function mounted(fetchImpl: typeof fetch) {
  const sync = { ...device, leaderElection, onlineDetector: new Network(), broadcast: false, live: false, refreshEvery: 0 }
  const harness = docsHarness(fetchImpl, sync, 'home')
  wrapper = mount(harness.Harness, { attachTo: document.body })
  return harness
}

/** The story of the garden plan, with three to-dos for today or before in its list. */
async function openHome(before: (story: ReturnType<typeof garden>) => void = () => {}) {
  const story = garden()
  const list = story.server.resources.get(story.todos[0]!)!.parent!
  const add = (name: string, due: number) => story.server.file(list, todo(name, { due }), 'text/turtle', [TODO])
  const today = [add('Water the seedlings', 0), add('Return the ladder', -3), add('Call the tiler', 0)]
  before(story)
  const harness = mounted(story.server.fetch)
  await until(() => wrapper!.findAll('.home-todos li a').length > 0 && wrapper!.findAll('.home-cards a').length === 4)
  return { ...story, today, ...harness }
}

const rows = () => wrapper!.findAll('.home-todos li')
const cards = () => wrapper!.findAll('.home-cards a')

describe('Home', () => {
  it('shows what is due today and before, the oldest first, with its list or how late it is, and writes nothing', async () => {
    const { server } = await openHome()
    expect(rows().map(row => [row.get('a').text(), row.get('.home-from').classes('late')])).toEqual([
      ['Return the ladder', true], ['Call the tiler', false], ['Water the seedlings', false],
    ])
    expect(rows()[1]!.get('.home-from').text()).toBe('Garden tasks')
    expect(rows()[1]!.get('a').attributes('href')).toMatch(/^http:\/\/tasks\.test\/.*#http/)
    expect(wrapper!.get('.folio-due').text()).toBe('3 due')
    expect(server.log.filter(line => !line.startsWith('GET') && !line.startsWith('HEAD') && !line.includes('/types/search'))).toEqual([])
  })

  it('ticks a to-do off in the person’s Hypersona, keeps it in sight, and brings it back', async () => {
    const { server, today } = await openHome()
    const tick = () => rows()[0]!.get('[role="checkbox"]')
    expect(tick().attributes('aria-label')).toBe('Done: Return the ladder')
    await tick().trigger('click')
    expect(tick().attributes('aria-checked')).toBe('true')
    expect(wrapper!.get('.folio-due').text()).toBe('2 due')
    await until(() => server.body(today[1]!).includes('CompletedActionStatus'))
    expect(rows()).toHaveLength(3)
    await tick().trigger('click')
    expect(tick().attributes('aria-checked')).toBe('false')
    await until(() => server.body(today[1]!).includes('PotentialActionStatus'))
  })

  it('says why when Hypersona refuses a tick, and shows what is stored', async () => {
    const story = garden()
    const list = story.server.resources.get(story.todos[0]!)!.parent!
    story.server.file(list, todo('Return the ladder', { due: -3 }), 'text/turtle', [TODO])
    mounted(async (input, init) => {
      const { method } = new Request(input, init)
      return method === 'PUT' ? new Response(JSON.stringify({ title: 'Forbidden', detail: 'This is not allowed.' }), { status: 403, headers: { 'Content-Type': 'application/problem+json' } }) : story.server.fetch(input, init)
    })
    await until(() => rows().some(row => row.text().includes('Return the ladder')))
    await rows()[0]!.get('[role="checkbox"]').trigger('click')
    await until(() => wrapper!.find('.home-problem').exists())
    expect(wrapper!.get('.home-problem').text()).toBe('Could not change “Return the ladder”: This is not allowed.')
    await until(() => rows()[0]!.get('[role="checkbox"]').attributes('aria-checked') === 'false')
  })

  it('shows six to-dos and says how many more there are', async () => {
    await openHome((story) => {
      const list = story.server.resources.get(story.todos[0]!)!.parent!
      for (let n = 1; n <= 5; n++) story.server.file(list, todo(`Later today ${n}`, { due: 0 }), 'text/turtle', [TODO])
    })
    await until(() => wrapper!.find('.home-more').exists())
    expect(rows()).toHaveLength(6)
    expect(wrapper!.get('.home-more').text()).toBe('2 more')
  })

  it('offers the pages and decks opened last first, each a link to where it lives', async () => {
    const { otherDeck, plan } = await openHome(({ otherDeck }) => recents('home').touch(otherDeck))
    expect(cards()[0]!.get('b').text()).toBe('Home renovation budget')
    expect(cards()[0]!.attributes('href')).toMatch(new RegExp(`^http://slides\\.test/.*#${encodeURIComponent(otherDeck)}$`))
    const page = cards().find(card => card.get('b').text() === 'Garden plan for spring')!
    expect(page.attributes('href')).toMatch(new RegExp(`^http://docs\\.test/.*#${encodeURIComponent(plan)}$`))
    expect(page.get('small').text()).toBe('Garden')
    expect(page.get('.home-words').text()).toContain('This year the allotment gets three beds')
    expect(page.get('.home-words').text()).toContain('Plan the beds with Anna Peeters on Saturday')
  })

  it('shows a picture of the person’s as the cover of a page, by day and by night, and nothing while it cannot be read', async () => {
    URL.createObjectURL = () => 'blob:picture'
    URL.revokeObjectURL = () => undefined
    await openHome(({ server, plan, other, shed }) => {
      const cover = (page: string, picture: string) => server.meta(page, server.body(`${page}/meta`).replace(/ \.\s*$/, ` ; <https://schema.org/image> <${picture}> .`))
      cover(plan, shed)
      cover(other, `${server.root}gone.png`)
    })
    const page = (title: string) => cards().find(card => card.get('b').text() === title)!
    await until(() => page('Garden plan for spring').find('img').exists())
    expect(page('Garden plan for spring').get('img').attributes('src')).toBe('blob:picture')
    turn()
    await nextTick()
    expect(page('Garden plan for spring').get('img').attributes('src')).toBe('blob:picture')
    turn()
    expect(cards().filter(card => card.find('img').exists())).toHaveLength(1)
  })

  it('shows a page’s own cover and icon', async () => {
    await openHome(({ server, plan }) => {
      server.meta(plan, server.body(`${plan}/meta`).replace(/ \.\s*$/, ' ; <https://schema.org/image> <https://folio.hypersona.org/covers/sea.svg> ; <https://hypersona.org/ns/docs#icon> "🌱" .'))
    })
    const page = cards().find(card => card.get('b').text() === 'Garden plan for spring')!
    expect(page.get('img').attributes('src')).toContain('covers/sea.svg')
    turn()
    await nextTick()
    expect(page.get('img').attributes('src')).toContain('covers/sea-night.svg')
    turn()
    await nextTick()
    expect(page.get('.home-icon').text()).toBe('🌱')
    expect(wrapper!.findAll('.page-link').find(link => link.text().includes('Garden plan'))!.get('.folio-emoji').text()).toBe('🌱')
  })

  it('lists the pages in their folders in the sidebar, as links', async () => {
    const { plan } = await openHome()
    expect(wrapper!.findAll('.docs-folder .folio-nav-name').map(each => each.text())).toContain('Garden')
    const link = wrapper!.findAll('a.page-link').find(each => each.text() === 'Garden plan for spring')!
    expect(link.attributes('href')).toContain(`#${encodeURIComponent(plan)}`)
    expect(wrapper!.find('.docs-folder button').exists()).toBe(false)
  })

  it('leaves out what was just deleted in To-dos and Slides, while Undo is still there', async () => {
    const story = garden()
    const list = story.server.resources.get(story.todos[0]!)!.parent!
    const gone = story.server.file(list, todo('Sell the old gate', { due: 0 }), 'text/turtle', [TODO])
    story.server.file(list, todo('Water the seedlings', { due: 0 }), 'text/turtle', [TODO])
    window.localStorage.setItem(heldKey('tasks', PERSONA), JSON.stringify({ [gone]: Date.now() }))
    window.localStorage.setItem(heldKey('slides', PERSONA), JSON.stringify({ [story.deck]: Date.now() }))
    mounted(story.server.fetch)
    await until(() => rows().some(row => row.text().includes('Water the seedlings')) && cards().length === 3)
    expect(rows().map(row => row.get('a').text())).toEqual(['Water the seedlings'])
    expect(cards().map(card => card.get('b').text())).not.toContain('Allotment season 2027')
  })

  it('sends a page that was just deleted in Docs before a disconnect (THU-1436)', async () => {
    const story = garden()
    window.localStorage.setItem(heldKey('docs', PERSONA), JSON.stringify({ [story.plan]: Date.now() + 6000 }))
    const { finishes } = mounted(story.server.fetch)
    await until(() => cards().length === 3)
    expect(cards().map(card => card.get('b').text())).not.toContain('Garden plan for spring')
    expect(story.server.resources.has(story.plan)).toBe(true)
    await Promise.all(finishes.map(finish => finish()))
    expect(story.server.resources.has(story.plan)).toBe(false)
  })

  it('finds pages, also by their words, lists and decks from its own field', async () => {
    await openHome()
    await wrapper!.get('.home-search').trigger('click')
    const field = document.body.querySelector<HTMLInputElement>('.switcher input')!
    const type = async (text: string) => {
      field.value = text
      field.dispatchEvent(new Event('input'))
      await flushPromises()
    }
    const options = () => [...document.body.querySelectorAll('[role="option"]')].map(option => option.getAttribute('aria-label'))
    await type('garden')
    expect(options()).toEqual(expect.arrayContaining(['Garden plan for spring, Garden', 'Garden tasks, List']))
    await type('allotment')
    expect(options()).toEqual(expect.arrayContaining(['Allotment season 2027, Slides']))
    expect(options().some(option => option?.startsWith('Garden plan for spring'))).toBe(true)
  })

  it('invites someone with nothing yet to start with a page', async () => {
    mounted(new StandIn().fetch)
    await until(() => wrapper!.findAll('.home-nothing').length === 2)
    expect(wrapper!.get('.home-todos .home-nothing').text()).toBe('Nothing for today.')
    expect(wrapper!.findAll('.home-nothing')[1]!.get('a').attributes('href')).toMatch(/#new$/)
    expect(cards()).toHaveLength(0)
  })

  it('says so when Hypersona no longer lets Folio in', async () => {
    const { lostCalls } = mounted((async () => new Response(null, { status: 401 })) as typeof fetch)
    await until(() => lostCalls.length > 0)
    expect(lostCalls[0]).toBe(false)
  })
})

describe('the words of a page on its card', () => {
  it('are plain: no marks, pictures, tables or link addresses', () => {
    expect(firstWords('# Trip\n\n![Sea](https://example.org/sea.png)\n\n- [x] **Book** the [train](https://example.org)\n> Pack *light*\n\n| a | b |\n| --- | --- |\n\n```js\n```\n1. `Go`'))
      .toBe('Trip\nBook the train\nPack light\nGo')
  })

  it('keep a character that is no mark, and leave out the HTML a page is stored with', () => {
    expect(firstWords('\\[draft\\] of snake_case and _this_ one\n\n2 \\* 3\n\n<br />\n\n- [ ] <br />\n\nA<br>B, 1 < 2'))
      .toBe('[draft] of snake_case and this one\n2 * 3\nA B, 1 < 2')
  })

  it('keep an address that stands between angle brackets', () => {
    expect(firstWords('Read <https://example.com/a_b> first, or ask <anna@example.com><br />today')).toBe('Read https://example.com/a_b first, or ask anna@example.com today')
  })

  it('end at a whole word', () => {
    expect(firstWords('one two three four', 9)).toBe('one two…')
    expect(firstWords('incomprehensibilities', 9)).toBe('incompreh…')
  })
})

describe('the greeting', () => {
  it.each([[4, 'Good evening'], [5, 'Good morning'], [11, 'Good morning'], [12, 'Good afternoon'], [17, 'Good afternoon'], [18, 'Good evening']])('at %i o’clock says %s', (hour, words) => {
    expect(greeting(new Date(2027, 0, 4, hour))).toBe(words)
  })
})
