// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
// @ts-expect-error The build script is plain JavaScript, run by node after vite build.
import { config } from '../../scripts/site.mjs'
import FolioShell from './FolioShell.vue'
import { night } from './night'
import { PARTS } from './parts'
import type { StoredDetails } from './stored'
import type { Finder } from './switcher'
import { found } from './switcher'
import type { Suite } from './suite'
import { SUITE } from './suite'

const suite = {
  config: { issuer: 'https://app.example', part: 'docs', parts: { docs: 'https://docs.example', slides: 'https://slides.example' } },
  persona: { id: 'p1', name: 'Personal' },
  part: PARTS.docs,
  lost: false,
  busy: false,
} as unknown as Suite

const details: StoredDetails = {
  rows: [['Title', 'Garden plan'], ['Kind', 'Document, a Markdown file'], ['Folder', 'Personal / Docs / Garden']],
  address: 'https://app.example/p/p1/r/plan',
}

const mounted: { unmount: () => void }[] = []

function shell(props: { trail?: string[], details?: StoredDetails, finder?: Finder, due?: number, phonePane?: 'side' | 'main' }) {
  const wrapper = mount(FolioShell, { props, global: { provide: { [SUITE as symbol]: suite } }, attachTo: document.body })
  mounted.push(wrapper)
  return wrapper
}

afterEach(() => {
  // Unmounted, not only removed: a shell listens for Ctrl K on the window until it is gone.
  for (const wrapper of mounted.splice(0)) wrapper.unmount()
  document.body.innerHTML = ''
  window.localStorage.clear()
  vi.unstubAllGlobals()
})

describe('the top bar of the Folio shell', () => {
  async function openedDetails(): Promise<Element> {
    return vi.waitFor(() => {
      const card = document.body.querySelector('.folio-details')
      if (card === null) throw new Error('the details are not open')
      return card
    })
  }

  it('shows where the open thing is stored, and not the address of the page', () => {
    const top = shell({ trail: ['Docs', 'Garden', 'Garden plan'], details }).get('header')
    expect(top.findAll('.folio-crumb').map(crumb => crumb.text())).toEqual(['Docs', '/', 'Garden', '/', 'Garden plan'])
    expect(top.text()).not.toContain(window.location.host)
  })

  it('shows a view that is no place in storage by its name alone, without details', () => {
    const top = shell({ trail: ['Today'] }).get('header')
    expect(top.text()).toBe('Today')
    // The persona shows in the sidebar only: no avatar in the top bar.
    expect(top.find('button').exists()).toBe(false)
    expect(top.find('img').exists()).toBe(false)
  })

  it('opens the details from the name, and copies the address in storage', async () => {
    const writeText = vi.fn(async () => {})
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } })
    const wrapper = shell({ trail: ['Docs', 'Garden plan'], details })
    await wrapper.get('button[aria-label="Garden plan, details"]').trigger('click')
    // The popover content mounts a tick or more after the click (reka-ui 2.12).
    const card = await openedDetails()
    expect([...card.querySelectorAll('dt')].map(dt => dt.textContent)).toEqual(['Title', 'Kind', 'Folder'])
    expect([...card.querySelectorAll('dd')].map(dd => dd.textContent)).toEqual(['Garden plan', 'Document, a Markdown file', 'Personal / Docs / Garden'])
    // The address itself is not printed: it is long and means little. It is one click away.
    expect(card.textContent).not.toContain('https://app.example')
    card.querySelector('button')!.click()
    await vi.waitFor(() => expect(card.querySelector('[role="status"]')?.textContent).toBe('Copied'))
    expect(writeText).toHaveBeenCalledWith('https://app.example/p/p1/r/plan')
  })

  it('offers no copy for a thing that is not stored yet', async () => {
    const wrapper = shell({ trail: ['Docs', 'Garden plan'], details: { rows: details.rows } })
    await wrapper.get('button[aria-label="Garden plan, details"]').trigger('click')
    const card = await openedDetails()
    expect(card.querySelector('button')).toBeNull()
  })
})

describe('the quick switcher of the Folio shell', () => {
  const opened: string[] = []
  const finder: Finder = query => [{
    label: 'Pages',
    items: ['Garden plan', 'Weekend'].filter(title => found(title, query)).map(title => ({
      id: title, title, hint: 'Page', icon: 'page' as const, run: () => opened.push(title),
    })),
  }]
  const options = () => [...document.body.querySelectorAll<HTMLElement>('[role="option"]')]
  const field = () => document.body.querySelector<HTMLInputElement>('.switcher input')!
  async function type(text: string) {
    field().value = text
    field().dispatchEvent(new Event('input'))
    await nextTick()
  }
  const press = async (key: string, on: EventTarget = field(), more: KeyboardEventInit = {}) => {
    on.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...more }))
    await nextTick()
  }

  it('opens from the Find row and lists the things of the app, then the other places it can open', async () => {
    const wrapper = shell({ finder })
    expect(document.body.querySelector('.switcher')).toBeNull()
    await wrapper.get('button.folio-search').trigger('click')
    await nextTick()
    expect(options().map(option => option.getAttribute('aria-label'))).toEqual(['Garden plan, Page', 'Weekend, Page', 'Dark colours', 'Keyboard shortcuts', 'Open Home', 'Open Slides'])
    // Another place is a link with the persona in use, so it opens the same persona there.
    expect(options()[5]!.getAttribute('href')).toBe('https://slides.example/?persona=p1')
  })

  it('opens with Ctrl K and with Cmd K, and closes with the same keys', async () => {
    shell({ finder })
    await press('k', window, { ctrlKey: true })
    expect(document.body.querySelector('.switcher')).not.toBeNull()
    await press('k', window, { metaKey: true })
    await vi.waitFor(() => expect(document.body.querySelector('.switcher')).toBeNull())
    // A plain k is a letter someone types.
    await press('k', window)
    expect(document.body.querySelector('.switcher')).toBeNull()
  })

  it('leaves Ctrl K to an editor that took it, as the link field of a Docs page does', async () => {
    shell({ finder })
    const editor = document.createElement('div')
    document.body.append(editor)
    editor.addEventListener('keydown', event => event.preventDefault())
    await press('k', editor, { ctrlKey: true })
    editor.remove()
    expect(document.body.querySelector('.switcher')).toBeNull()
  })

  it('finds by what is typed, marks it, and Enter opens the chosen row', async () => {
    const wrapper = shell({ finder })
    await wrapper.get('button.folio-search').trigger('click')
    await nextTick()
    await type('week')
    expect(options().map(option => option.querySelector('.switcher-title')!.textContent)).toEqual(['Weekend'])
    expect(options()[0]!.querySelector('strong')!.textContent).toBe('Week')
    await type('')
    await press('ArrowDown')
    expect(options().map(option => option.getAttribute('aria-selected'))).toEqual(['false', 'true', 'false', 'false', 'false', 'false'])
    await press('Enter')
    expect(opened).toEqual(['Weekend'])
    await vi.waitFor(() => expect(document.body.querySelector('.switcher')).toBeNull())
  })

  it('opens a thing with an address of its own in a new tab on Ctrl Enter, and shows the key of an action', async () => {
    const tabs = vi.spyOn(window, 'open').mockReturnValue(null)
    const before = [...opened]
    const withAddress: Finder = () => [{
      label: 'Recent',
      items: [
        { id: 'plan', title: 'Garden plan', hint: 'Page', icon: 'page', address: '/#plan', run: () => opened.push('Garden plan') },
        { id: 'new', title: 'New to-do', icon: 'plus', keys: 'N', run: () => opened.push('new') },
      ],
    }]
    const wrapper = shell({ finder: withAddress })
    await wrapper.get('button.folio-search').trigger('click')
    await nextTick()
    expect(options()[1]!.querySelector('kbd')!.textContent).toBe('N')
    await press('Enter', field(), { ctrlKey: true })
    expect(tabs).toHaveBeenCalledWith('/#plan', '_blank', 'noopener')
    expect(opened).toEqual(before)
    tabs.mockRestore()
  })

  it('says so when nothing has that name', async () => {
    const wrapper = shell({ finder })
    await wrapper.get('button.folio-search').trigger('click')
    await nextTick()
    await type('zebra')
    expect(options()).toEqual([])
    expect(document.body.querySelector('.switcher [role="status"]')!.textContent).toContain('zebra')
  })

  it('lists the keyboard shortcuts from its last action, and from the ? key when nobody is typing', async () => {
    const list = () => document.body.querySelector('.shortcuts')
    const wrapper = shell({ finder })
    await wrapper.get('button.folio-search').trigger('click')
    await nextTick()
    // ? in the search box is a character someone types.
    await press('?')
    expect(list()).toBeNull()
    // The row shows its key while another row is the chosen one.
    expect(options()[3]!.querySelector('kbd')!.textContent).toBe('?')
    await type('shortcuts')
    expect(options().map(option => option.querySelector('.switcher-title')!.textContent)).toEqual(['Keyboard shortcuts'])
    await press('Enter')
    await vi.waitFor(() => expect(list()).not.toBeNull())
    expect([...list()!.querySelectorAll('section')].map(group => group.getAttribute('aria-label'))).toEqual(['Anywhere in Folio', 'In search', 'While you write'])
    expect(list()!.textContent).toContain('Search or jump to')
    wrapper.unmount()
    document.body.innerHTML = ''

    shell({ finder })
    const box = document.createElement('input')
    document.body.append(box)
    await press('?', box)
    expect(list()).toBeNull()
    box.remove()
    await press('?', document.body)
    await vi.waitFor(() => expect(list()).not.toBeNull())
  })

  it('turns dark and light from the button beside the persona, and from Find', async () => {
    const wrapper = shell({ finder })
    await wrapper.get('button[aria-label="Dark colours"]').trigger('click')
    expect(night.value).toBe(true)
    await wrapper.get('button.folio-search').trigger('click')
    await nextTick()
    await type('light')
    expect(options().map(option => option.getAttribute('aria-label'))).toEqual(['Light colours'])
    await press('Enter')
    expect(night.value).toBe(false)
    expect(wrapper.find('button[aria-label="Dark colours"]').exists()).toBe(true)
  })

  it('leaves the keyboard shortcuts out on a phone, which has no keys', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(max-width: 899px)' }))
    const wrapper = shell({ finder })
    await press('?', document.body)
    expect(document.body.querySelector('.shortcuts')).toBeNull()
    await wrapper.get('button.folio-search').trigger('click')
    await nextTick()
    expect(options().map(option => option.getAttribute('aria-label'))).toEqual(['Garden plan, Page', 'Weekend, Page', 'Dark colours', 'Open Home', 'Open Slides'])
  })
})

describe('the places of the Folio sidebar, with the config the Pages build writes', () => {
  // The same config.json scripts/site.mjs writes for folio.hypersona.org, here for the page's own address.
  const pages = (part: string) => ({
    ...suite,
    config: { issuer: 'https://app.example', part, ...config({ issuer: 'https://app.example', url: window.location.origin }) },
    part: PARTS[part as keyof typeof PARTS],
  }) as unknown as Suite
  const sidebar = (part: string, props: { finder?: Finder } = {}) => {
    const wrapper = mount(FolioShell, { props, global: { provide: { [SUITE as symbol]: pages(part) } }, attachTo: document.body })
    mounted.push(wrapper)
    return wrapper
  }
  const links = (wrapper: ReturnType<typeof sidebar>) =>
    wrapper.findAll('.folio-apps a.folio-nav').map(link => [link.text(), link.attributes('href')])

  it.each([
    ['home', undefined, [['To-dos', '/tasks'], ['Slides', '/slides'], ['Memories', '/memories']]],
    ['docs', undefined, [['Home', '/'], ['To-dos', '/tasks'], ['Slides', '/slides'], ['Memories', '/memories']]],
    ['slides', 'Slides', [['Home', '/'], ['To-dos', '/tasks'], ['Memories', '/memories']]],
    ['tasks', 'To-dos', [['Home', '/'], ['Slides', '/slides'], ['Memories', '/memories']]],
    ['memories', 'Memories', [['Home', '/'], ['To-dos', '/tasks'], ['Slides', '/slides']]],
  ])('links each other place at its own path from %s, and marks the place the person is', (part, here, expected) => {
    const wrapper = sidebar(part)
    expect(links(wrapper)).toEqual(expected)
    const current = wrapper.findAll('.folio-apps [aria-current="page"]').map(place => place.text())
    expect(current).toEqual(part === 'home' ? ['Home'] : here === undefined ? [] : [here])
  })

  it('links the pages and a new page from every part, and in Docs asks Docs for the new page', async () => {
    const slides = sidebar('slides')
    expect(slides.get('.folio-label a').attributes('href')).toBe('/docs')
    expect(slides.get('.folio-add').attributes('href')).toBe('/docs#new')
    expect(slides.findAll('.folio-tabs a').map(tab => [tab.attributes('aria-label') ?? tab.text(), tab.attributes('href')]))
      .toEqual([['Home', '/'], ['New page', '/docs#new'], ['To-dos', '/tasks']])
    slides.unmount()
    mounted.pop()
    const docs = sidebar('docs')
    await docs.get('.folio-add').trigger('click')
    await docs.get('.folio-tab-new').trigger('click')
    expect(docs.emitted('new-page')).toHaveLength(2)
  })

  it('opens the other parts at the same paths from the quick switcher', async () => {
    const wrapper = sidebar('docs', { finder: () => [] })
    await wrapper.get('button.folio-search').trigger('click')
    await nextTick()
    const apps = [...document.body.querySelectorAll<HTMLElement>('[role="option"]')].filter(option => option.getAttribute('aria-label')?.startsWith('Open '))
    expect(apps.map(option => [option.getAttribute('aria-label'), option.getAttribute('href')])).toEqual([
      ['Open Home', '/'],
      ['Open To-dos', '/tasks'],
      ['Open Slides', '/slides'],
      ['Open Memories', '/memories'],
    ])
  })
})

describe('the sidebar of the Folio shell', () => {
  it('goes away and comes back, and stays as the person left it', async () => {
    const wrapper = shell({ trail: ['Docs'] })
    await wrapper.get('button[aria-label="Hide the sidebar"]').trigger('click')
    expect(wrapper.get('.folio').classes()).toContain('no-side')
    wrapper.unmount()
    mounted.pop()
    const again = shell({ trail: ['Docs'] })
    expect(again.get('.folio').classes()).toContain('no-side')
    await again.get('button[aria-label="Show the sidebar"]').trigger('click')
    expect(again.get('.folio').classes()).not.toContain('no-side')
    expect(again.find('button[aria-label="Show the sidebar"]').exists()).toBe(false)
  })

  it('says how many to-dos are due, and nothing when there are none', async () => {
    const wrapper = shell({ due: 3 })
    expect(wrapper.get('.folio-due').text()).toBe('3 due')
    await wrapper.setProps({ due: 0 })
    expect(wrapper.find('.folio-due').exists()).toBe(false)
  })

  it('opens over the page from the bar on a phone, and a press beside it closes it', async () => {
    const wrapper = shell({})
    expect(wrapper.find('.folio-away').exists()).toBe(false)
    await wrapper.findAll('.folio-tab').find(tab => tab.text() === 'Pages')!.trigger('click')
    expect(wrapper.emitted('update:phonePane')).toEqual([['side']])
    await wrapper.setProps({ phonePane: 'side' })
    await wrapper.get('.folio-away').trigger('click')
    expect(wrapper.emitted('update:phonePane')).toEqual([['side'], ['main']])
  })

  it('takes the bar of a phone away while the person types', async () => {
    const wrapper = shell({})
    const field = document.createElement('input')
    document.body.append(field)
    field.focus()
    await nextTick()
    expect(wrapper.get('.folio-tabs').isVisible()).toBe(false)
    // A tap on a button takes the focus first: the bar stays away until the tap has landed.
    vi.useFakeTimers()
    try {
      const button = document.createElement('button')
      document.body.append(button)
      button.focus()
      await nextTick()
      expect(wrapper.get('.folio-tabs').isVisible()).toBe(false)
      field.focus()
      vi.advanceTimersByTime(1000)
      await nextTick()
      expect(wrapper.get('.folio-tabs').isVisible()).toBe(false)
      field.blur()
      vi.advanceTimersByTime(150)
      await nextTick()
      expect(wrapper.get('.folio-tabs').isVisible()).toBe(true)
    }
    finally {
      vi.useRealTimers()
    }
  })
})

describe('the drawer of a phone', () => {
  const press = (target: EventTarget) => target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))

  it('goes away with Escape', () => {
    const wrapper = shell({ phonePane: 'side' })
    press(document.body)
    expect(wrapper.emitted('update:phonePane')).toEqual([['main']])
  })

  it('stays when Escape closes the menu of the persona, or leaves a field', async () => {
    const wrapper = shell({ phonePane: 'side' })
    await wrapper.get('button.persona-switch').trigger('click')
    press(document.body)
    await nextTick()
    expect(document.querySelector('[role="menu"]')).toBeNull()
    press(document.body.appendChild(document.createElement('input')))
    expect(wrapper.emitted('update:phonePane')).toBeUndefined()
  })

  it('keeps the persona out of the list that scrolls', () => {
    const list = shell({}).get('.folio-list')
    expect(list.find('.folio-apps').exists()).toBe(true)
    expect(list.find('.persona-switch').exists()).toBe(false)
  })
})
