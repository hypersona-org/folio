// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, shallowRef } from 'vue'
import type { OAuthSession } from '@hypersona-org/sdk'
import { createClient } from '@hypersona-org/sdk'
import { garden } from '@/docs/test/garden'
import { BASE, PERSONA } from '@/docs/test/stand-in'
import type { Config, Persona } from '@/session'
import { turn } from '@/suite/night'
import { PARTS } from '@/suite/parts'
import type { Suite } from '@/suite/suite'
import { SUITE } from '@/suite/suite'
import type { Neighbour } from '@/test/neighbour'
import { neighbour } from '@/test/neighbour'
import SharedApp from './SharedApp.vue'
import { linkedPictures } from './pictures'
import { SHARED } from './shared'
import { sharedWithYou } from './withme'

// What Anna shares (src/test/neighbour.ts, synthetic), opened to look at.
const config: Config = { issuer: BASE, part: 'shared', parts: { docs: 'http://docs.test' } }
const persona: Persona = { id: PERSONA, name: 'Personal', storage: `${BASE}/p/${PERSONA}/storage` }
const session = { token: () => 't', fresh: async () => 't', visit: () => ({ token: () => 'v', fresh: async () => 'v' }) } as unknown as OAuthSession

let ending: (() => void)[] = []
beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:picture')
  URL.revokeObjectURL = vi.fn()
})
afterEach(() => {
  ending.forEach(end => end())
  ending = []
  document.body.innerHTML = ''
  window.localStorage.clear()
  window.location.hash = ''
})

function open(anna: Neighbour, key: string, before: (url: string) => Promise<Response | undefined> | undefined = () => undefined) {
  window.location.hash = key === '' ? '' : `#${encodeURIComponent(key)}`
  const { server } = garden()
  const answers: typeof fetch = async (input, init) => await before(input instanceof Request ? input.url : String(input)) ?? await anna.answer(input, init) ?? server.fetch(input, init)
  const shared = sharedWithYou(config, session, persona, answers)
  const client = createClient({ base: BASE, persona: PERSONA, fetch: answers })
  const lose = vi.fn()
  const suite = { config, session, persona, part: PARTS.shared, lost: false, busy: false, lose, fail: () => undefined, onDisconnect: () => undefined, beforeDisconnect: () => undefined } as unknown as Suite
  const wrapper = mount(SharedApp, { props: { config, session, client, persona }, global: { provide: { [SUITE as symbol]: suite, [SHARED as symbol]: shallowRef(shared) } }, attachTo: document.body })
  ending.push(() => {
    wrapper.unmount()
    shared.forget()
  })
  return { wrapper, shared, lose, main: () => wrapper.get('main') }
}
const until = (check: () => void) => vi.waitFor(check, { timeout: 5000 })

describe('Shared with you in the sidebar', () => {
  it('lists what others share with who shares it, and marks the one that is open', async () => {
    const anna = neighbour()
    const { wrapper } = open(anna, anna.list)
    await until(() => expect(wrapper.findAll('.shared-with-you li').map(row => row.text())).toEqual(['Allotment, who does what@anna', 'Garden tasks@anna', 'Allotment season 2027@anna']))
    expect(wrapper.get('.shared-with-you a.current').attributes()).toMatchObject({ 'aria-current': 'page', 'href': `/shared#${encodeURIComponent(anna.list)}` })
  })

  it('says where to turn it on while Folio may not see it, and is not there when nothing is shared', async () => {
    const off = open(neighbour(false), '')
    await until(() => expect(off.wrapper.get('.shared-off a').attributes('href')).toBe(`${BASE}/admin/apps/details?client=${encodeURIComponent(`${window.location.origin}/client.json`)}&persona=${PERSONA}`))
    expect(off.wrapper.find('.shared-with-you li').exists()).toBe(false)
    ending.pop()!()

    const none = neighbour()
    none.shared.shared = []
    const { wrapper, shared } = open(none, '')
    await until(() => expect(shared.state.list.state).toBe('ready'))
    expect(wrapper.find('.shared-with-you').exists()).toBe(false)
  })
})

describe('a thing someone shares', () => {
  it('shows a page with its icon and pictures, closed to typing, and its links to their own things as words', async () => {
    const anna = neighbour()
    const { main, wrapper } = open(anna, anna.page)
    await until(() => expect(main().find('.ProseMirror').exists()).toBe(true))
    expect(main().get('h1').text()).toBe('Allotment, who does what')
    expect(main().get('.shared-icon').text()).toBe('🥕')
    expect(main().get('.cover img').attributes('src')).toBe('/covers/garden.svg')
    turn()
    await nextTick()
    expect(main().get('.cover img').attributes('src')).toBe('/covers/garden-night.svg')
    turn()
    expect(wrapper.get('header .shared-by').text()).toContain('Shared by @anna · You can look')
    expect(main().get('.ProseMirror').attributes('contenteditable')).toBe('false')
    await until(() => expect(main().get('img.page-image').attributes('src')).toBe('blob:picture'))

    const went = vi.spyOn(window, 'open').mockReturnValue(null)
    const press = (words: string) => {
      const event = new MouseEvent('click', { bubbles: true, cancelable: true })
      main().findAll('.ProseMirror a').find(link => link.text() === words)!.element.dispatchEvent(event)
      return event.defaultPrevented
    }
    expect(press('plan of the beds')).toBe(true)
    expect(press('Anna Peeters')).toBe(true)
    expect(went).not.toHaveBeenCalled()
    expect(main().findAll('.closed-link').map(link => link.text())).toEqual(['Anna Peeters', 'plan of the beds'])
    expect(press('weather for growers')).toBe(true)
    expect(went).toHaveBeenCalledWith('https://weather.example/growers', '_blank', 'noopener,noreferrer')
    went.mockRestore()
  })

  it('shows a picture of theirs as the cover', async () => {
    const anna = neighbour()
    const picture = /!\[[^\]]*\]\((\S+)\)/.exec(anna.server.body(anna.page))![1]!
    anna.server.resources.get(anna.page)!.body = anna.server.body(anna.page).replace(/^image: .*$/m, `image: ${picture}`)
    const { main } = open(anna, anna.page)
    await until(() => expect(main().get('.cover img').attributes('src')).toBe('blob:picture'))
  })

  it('shows a list by what is still to do, the soonest first, with nothing to tick', async () => {
    const anna = neighbour()
    const { main } = open(anna, anna.list)
    await until(() => expect(main().findAll('.shared-name').map(name => name.text())).toEqual(['Mend the gate', 'Plant the garlic', 'Clean the water barrel', 'Order seed potatoes']))
    expect(main().get('.shared-count').text()).toBe('3 to do, 1 done')
    expect(main().get('.shared-when').text()).toBe('Today')
    expect(main().findAll('.shared-list button, .shared-list input')).toHaveLength(0)
  })

  it('shows a deck slide by slide and presents it, without the notes of the person who made it', async () => {
    const anna = neighbour()
    const { main } = open(anna, anna.deck)
    await until(() => expect(main().findAll('.shared-deck li button').map(slide => slide.attributes('aria-label'))).toEqual(['Slide 1: Allotment season 2027', 'Slide 2: What we grow', 'Slide 3: The shed']))
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
    await until(() => expect(main().get('.shared-deck li button.on').attributes('aria-label')).toBe('Slide 2: What we grow'))
    await main().get('.shared-present').trigger('click')
    const presenting = document.querySelector('.present')!
    expect(presenting.querySelector('.count')?.textContent).toContain('2 / 3')
    expect(presenting.textContent).not.toContain('Notes')
    expect(document.body.innerHTML).not.toContain('thank Jonas')
  })

  it('closes when the share stops, and says so', async () => {
    const anna = neighbour()
    const { main, shared } = open(anna, anna.page)
    await until(() => expect(main().find('.ProseMirror').exists()).toBe(true))
    anna.shared.shared = []
    await shared.refresh()
    await flushPromises()
    expect(main().text()).toContain('This is no longer shared with you')
    expect(main().find('.ProseMirror').exists()).toBe(false)
  })

  it('does not say a share stopped while Folio may not see it, and says where to turn that on', async () => {
    const anna = neighbour(false)
    const { main } = open(anna, anna.page)
    await until(() => expect(main().get('a.shared-again').attributes('href')).toBe(`${BASE}/admin/apps/details?client=${encodeURIComponent(`${window.location.origin}/client.json`)}&persona=${PERSONA}`))
    expect(main().text()).not.toContain('no longer shared')
  })

  it('offers to try again when it cannot be read, and opens it then', async () => {
    const anna = neighbour()
    anna.server.offline = true
    const { main } = open(anna, anna.page)
    await until(() => expect(main().get('[role="alert"]').text()).toContain('Folio could not read this'))
    anna.server.offline = false
    await main().get('.shared-again').trigger('click')
    await until(() => expect(main().get('h1').text()).toBe('Allotment, who does what'))
  })
})

describe('a thing that cannot be read for a moment', () => {
  const words = (main: () => { text: () => string }) => main().text()

  it('is not called no longer shared when the folder of a list does not answer, and opens once it does', async () => {
    const anna = neighbour()
    const [allotment, , season] = anna.shared.shared[0]!.things
    // A list is shared as a whole folder, which names no kinds.
    anna.shared.shared[0]!.things = [allotment!, { scope: 'collection', collection: anna.list, title: 'Garden tasks' }, season!]
    let busy = true
    const { main, shared, wrapper } = open(anna, anna.list, url => busy && url.startsWith(anna.list) ? Promise.resolve(new Response(null, { status: 503 })) : undefined)
    await until(() => expect(words(main)).toContain('Folio could not read this'))
    expect(wrapper.findAll('.shared-with-you li')).toHaveLength(2)
    await main().get('.shared-again').trigger('click')
    await flushPromises()
    await until(() => expect(words(main)).toContain('Folio could not read this'))
    busy = false
    await main().get('.shared-again').trigger('click')
    await until(() => expect(main().get('h1').text()).toBe('Garden tasks'))

    busy = true
    await shared.refresh()
    await flushPromises()
    expect(main().get('h1').text()).toBe('Garden tasks')
    anna.shared.shared = []
    await shared.refresh()
    await flushPromises()
    expect(words(main)).toContain('This is no longer shared with you')
  })

  it.each([['the list', '/shared-with-me'], ['the page', '/p/persona-2/r/']])('asks to connect again once Folio’s own access ended, as %s is read', async (_, part) => {
    const anna = neighbour()
    let over = false
    const { main, lose, shared } = open(anna, anna.page, url => over && (url.includes(part) || url.endsWith('/shared-with-me')) ? Promise.resolve(new Response(null, { status: 401 })) : undefined)
    await until(() => expect(main().find('.ProseMirror').exists()).toBe(true))
    over = true
    if (part === '/shared-with-me') void shared.refresh()
    else document.dispatchEvent(new Event('visibilitychange'))
    await until(() => expect(lose).toHaveBeenCalledWith(false))
    expect(words(main)).not.toContain('no longer shared')
  })

  it('shows nothing of a page that answers after the person went on to something else', async () => {
    const anna = neighbour()
    let answer!: () => void
    const slow = new Promise<undefined>((resolve) => { answer = () => resolve(undefined) })
    const { main } = open(anna, anna.page, url => url === anna.page ? slow : undefined)
    await flushPromises()
    window.location.hash = `#${encodeURIComponent(anna.deck)}`
    window.dispatchEvent(new HashChangeEvent('hashchange'))
    await until(() => expect(main().get('h1').text()).toBe('Allotment season 2027'))
    answer()
    await new Promise(resolve => setTimeout(resolve, 50))
    expect(main().get('h1').text()).toBe('Allotment season 2027')
    expect(main().find('.shared-deck').exists()).toBe(true)
  })

  it('says nothing of a page that could not be read after the person went on', async () => {
    const anna = neighbour()
    let answer!: () => void
    const slow = new Promise<Response>((resolve) => { answer = () => resolve(new Response(null, { status: 404 })) })
    const { main } = open(anna, anna.page, url => url === anna.page ? slow : undefined)
    await flushPromises()
    window.location.hash = `#${encodeURIComponent(anna.deck)}`
    window.dispatchEvent(new HashChangeEvent('hashchange'))
    await until(() => expect(main().find('.shared-deck').exists()).toBe(true))
    answer()
    await new Promise(resolve => setTimeout(resolve, 50))
    expect(words(main)).not.toContain('no longer shared')
    expect(main().find('.shared-deck').exists()).toBe(true)
  })

  it('leaves a quiet space for a picture that is not shared with the page', async () => {
    const anna = neighbour()
    const picture = /r\/[^)]+(?=\)\n\n## Who)/.exec(anna.server.body(anna.page))![0]
    const { main } = open(anna, anna.page, url => url.endsWith(picture) ? Promise.resolve(new Response(null, { status: 404 })) : undefined)
    await until(() => expect(main().get('img.page-image').classes()).toContain('missing'))
    expect(main().get('img.page-image').attributes('alt')).toBe('The shed roof in November')
  })
})

describe('linkedPictures', () => {
  it('names each picture and video a deck shows once, and no file it only links to', () => {
    const at = (id: string) => `${BASE}/p/persona-2/r/${id}`
    expect(linkedPictures(`# One\n\n![A shed](${at('a')})\n\n---\n\n![A shed](${at('a')})\n![video of the shed](${at('b')})\n[the plan](${at('c')})\n`))
      .toEqual([{ iri: at('a'), kind: 'image' }, { iri: at('b'), kind: 'video' }])
  })
})
