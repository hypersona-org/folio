import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import type { VueWrapper } from '@vue/test-utils'
import FormatBar from './FormatBar.vue'
import SlashMenu from './SlashMenu.vue'
import type { Formatting } from './format'
import { SLASH_ITEMS, linkAddress, slashMatches, slashQuery } from './format'

let wrapper: VueWrapper | undefined
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
})

const selected = (over: Partial<Formatting> = {}): Formatting => ({ empty: false, marks: [], block: 'text', rect: new DOMRect(400, 300, 80, 20), ...over })

describe('slash filter', () => {
  it('reads the filter only from a line that is a slash and a few words', () => {
    expect(slashQuery('/')).toBe('')
    expect(slashQuery('/Head')).toBe('head')
    expect(slashQuery('/to-do')).toBe('to-do')
    expect(slashQuery('and/or')).toBeUndefined()
    expect(slashQuery('/a/b')).toBeUndefined()
    expect(slashQuery(`/${'x'.repeat(30)}`)).toBeUndefined()
  })

  it('matches the start of a word in the name, the hint or the other words for it, in menu order', () => {
    expect(slashMatches('').map(i => i.id)).toEqual(SLASH_ITEMS.map(i => i.id))
    expect(slashMatches('head').map(i => i.id)).toEqual(['h2', 'h3'])
    expect(slashMatches('to-do').map(i => i.id)).toEqual(['todo', 'todos'])
    expect(slashMatches('pic').map(i => i.id)).toEqual(['picture'])
    expect(slashMatches('list').map(i => i.id)).toEqual(['bullet', 'ordered', 'todos'])
    expect(slashMatches('zz')).toEqual([])
  })
})

describe('link address', () => {
  it('takes web and email addresses and adds https when the scheme is left out', () => {
    expect(linkAddress('example.org/garden')).toBe('https://example.org/garden')
    expect(linkAddress(' http://example.org ')).toBe('http://example.org/')
    expect(linkAddress('mailto:anna@example.org')).toBe('mailto:anna@example.org')
  })

  it('refuses scripts, data and empty input', () => {
    expect(linkAddress('javascript:alert(1)')).toBeUndefined()
    expect(linkAddress('data:text/html,hi')).toBeUndefined()
    expect(linkAddress('  ')).toBeUndefined()
  })
})

describe('formatting bar', () => {
  it('shows the marks the selection has and asks for the format a button names', async () => {
    wrapper = mount(FormatBar, { props: { state: selected({ marks: ['strong'], block: 'h2' }), phone: false }, attachTo: document.body })
    expect(wrapper.find('.text-menu').text()).toBe('Heading')
    expect(wrapper.find('[aria-label=Bold]').attributes('aria-pressed')).toBe('true')
    expect(wrapper.find('[aria-label=Italic]').attributes('aria-pressed')).toBe('false')
    await wrapper.find('[aria-label=Italic]').trigger('click')
    await wrapper.find('[aria-label=Strikethrough]').trigger('click')
    await wrapper.find('[aria-label=Checklist]').trigger('click')
    expect(wrapper.emitted('format')).toEqual([['emphasis'], ['strike'], ['todo']])
  })

  it('turns the block into another kind from the Text menu', async () => {
    wrapper = mount(FormatBar, { props: { state: selected(), phone: false }, attachTo: document.body })
    await wrapper.find('.text-menu').trigger('click')
    const items = wrapper.findAll('.text-menu-item')
    expect(items.map(i => i.find('.text-menu-name').text())).toEqual(['Text', 'Large heading', 'Heading', 'Small heading', 'List', 'Numbered list', 'Checklist', 'Quote', 'Code'])
    expect(items[0]!.attributes('aria-checked')).toBe('true')
    await items[3]!.trigger('click')
    expect(wrapper.emitted('format')).toEqual([['h3']])
    expect(wrapper.find('.text-menu-list').exists()).toBe(false)
  })

  it('links the selection to a web address and refuses anything else', async () => {
    wrapper = mount(FormatBar, { props: { state: selected(), phone: false }, attachTo: document.body })
    await wrapper.find('.format-key.link').trigger('click')
    const field = wrapper.find('.format-link-field')
    await field.setValue('javascript:alert(1)')
    await wrapper.find('.format-link').trigger('submit')
    expect(wrapper.find('.format-wrong').text()).toBe('Use a web or email address.')
    expect(wrapper.emitted('link')).toBeUndefined()
    await field.setValue('rhs.org.uk/garlic')
    await wrapper.find('.format-link').trigger('submit')
    expect(wrapper.emitted('link')).toEqual([['https://rhs.org.uk/garlic']])
  })

  it('opens the link field on Ctrl K, and its cross goes back to the page', async () => {
    wrapper = mount(FormatBar, { props: { state: selected({ marks: ['link'], askLink: true }), phone: false }, attachTo: document.body })
    await wrapper.vm.$nextTick()
    expect(document.activeElement).toBe(wrapper.find('.format-link-field').element)
    // On a wide screen Remove is on the link's card; the field has Save and a cross that goes back to the page.
    expect(wrapper.findAll('.format-link .format-key').map(b => b.text() || b.attributes('aria-label'))).toEqual(['Save', 'Back to the page'])
    await wrapper.find('[aria-label="Back to the page"]').trigger('click')
    expect(wrapper.find('.format-link').exists()).toBe(false)
    expect(wrapper.emitted('back')).toHaveLength(1)
  })

  it('on a phone keeps Remove in the link field, where no card shows', async () => {
    wrapper = mount(FormatBar, { props: { state: selected({ marks: ['link'], askLink: true }), phone: true }, attachTo: document.body })
    await wrapper.vm.$nextTick()
    await wrapper.findAll('.format-link .format-key').find(b => b.text() === 'Remove')!.trigger('click')
    expect(wrapper.emitted('link')).toEqual([[undefined]])
  })

  it('on a phone shows one row with style, marks, lists, a mention, a picture and the keyboard key', async () => {
    wrapper = mount(FormatBar, { props: { state: selected({ empty: true }), phone: true }, attachTo: document.body })
    expect(wrapper.classes()).toContain('phone')
    expect(wrapper.findAll('.format-key').map(k => k.attributes('aria-label'))).toEqual(['Text style', 'Bold', 'Italic', 'Strikethrough', 'List', 'Checklist', 'Mention a person', 'Picture', 'Hide the keyboard'])
    await wrapper.find('[aria-label=Picture]').trigger('click')
    await wrapper.find('[aria-label="Hide the keyboard"]').trigger('click')
    await wrapper.find('[aria-label="Mention a person"]').trigger('click')
    expect(wrapper.emitted('picture')).toHaveLength(1)
    expect(wrapper.emitted('done')).toHaveLength(1)
    expect(wrapper.emitted('mention')).toHaveLength(1)
  })

  it('on a phone does with the block the caret is in what the menu beside a block does on a computer', async () => {
    wrapper = mount(FormatBar, { props: { state: selected({ empty: true }), phone: true }, attachTo: document.body })
    await wrapper.find('[aria-label="Text style"]').trigger('click')
    // Up and down can be pressed again; a copy or a delete is done.
    await wrapper.find('[aria-label="Move up"]').trigger('click')
    await wrapper.find('[aria-label="Move up"]').trigger('click')
    await wrapper.find('[aria-label="Delete"]').trigger('click')
    expect(wrapper.emitted('block')).toEqual([['up'], ['up'], ['delete']])
    expect(wrapper.find('.text-menu-list').exists()).toBe(false)
  })

  it('on a phone sits at the bottom of the visible area, above the keyboard, also when innerHeight shrinks with it', async () => {
    // As iOS Safari reports it with the keyboard open: innerHeight and the visual viewport are both 400 high, and the
    // page is scrolled 120 down inside the layout viewport.
    const viewport = Object.assign(new EventTarget(), { height: 400, offsetTop: 120, width: 390 })
    vi.stubGlobal('visualViewport', viewport)
    vi.stubGlobal('innerHeight', 400)
    try {
      wrapper = mount(FormatBar, { props: { state: selected({ empty: true }), phone: true }, attachTo: document.body })
      await nextTick()
      Object.defineProperty(wrapper.element, 'offsetHeight', { configurable: true, value: 48 })
      viewport.dispatchEvent(new Event('resize'))
      await nextTick()
      expect((wrapper.element as HTMLElement).style.top).toBe('472px')
      // The menu over the row stays under the phone bar.
      await wrapper.find('[aria-label="Text style"]').trigger('click')
      expect((wrapper.find('.text-menu-list').element as HTMLElement).style.maxHeight).toBe('410px')
      viewport.height = 844
      viewport.offsetTop = 0
      viewport.dispatchEvent(new Event('resize'))
      await nextTick()
      expect((wrapper.element as HTMLElement).style.top).toBe('796px')
    }
    finally {
      vi.unstubAllGlobals()
    }
  })

  it('on a phone leaves out the room for the home indicator while it sits on the keyboard', async () => {
    // iOS reports the bottom safe area also while the keyboard covers it, so the row kept 34 px of empty space under
    // its keys. The layout viewport keeps its 844 px; the visual viewport ends at the keyboard.
    const viewport = Object.assign(new EventTarget(), { height: 844, offsetTop: 0, width: 390 })
    vi.stubGlobal('visualViewport', viewport)
    const layout = vi.spyOn(document.documentElement, 'clientHeight', 'get').mockReturnValue(844)
    try {
      wrapper = mount(FormatBar, { props: { state: selected({ empty: true }), phone: true }, attachTo: document.body })
      await nextTick()
      expect(wrapper.classes()).not.toContain('over-keys')
      viewport.height = 508
      viewport.dispatchEvent(new Event('resize'))
      await nextTick()
      expect(wrapper.classes()).toContain('over-keys')
      viewport.height = 844
      viewport.dispatchEvent(new Event('resize'))
      await nextTick()
      expect(wrapper.classes()).not.toContain('over-keys')
    }
    finally {
      layout.mockRestore()
      vi.unstubAllGlobals()
    }
  })
})

describe('slash menu', () => {
  const at = new DOMRect(344, 836, 1, 20)

  it('lists the blocks to write with in the words of round v326, then what comes from Hypersona', () => {
    wrapper = mount(SlashMenu, { props: { at, query: '' } })
    expect(wrapper.findAll('.format-label').map(l => l.text())).toEqual(['Write', 'From your Hypersona'])
    expect(wrapper.findAll('.slash-name').map(n => n.text())).toEqual(['Heading', 'Small heading', 'List', 'Numbered list', 'Checklist', 'Callout', 'Toggle', 'Quote', 'Simple table', 'Code', 'Divider', 'Mention a person', 'Picture', 'Link to-dos'])
    expect(wrapper.find('.slash-item').classes()).toContain('current')
  })

  it('opens under the line when there is room, so the text above stays in view', async () => {
    const tall = vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(300)
    try {
      wrapper = mount(SlashMenu, { props: { at: new DOMRect(344, 400, 1, 20), query: '' }, attachTo: document.body })
      await nextTick()
      expect((wrapper.element as HTMLElement).style.top).toBe('428px')
    }
    finally {
      tall.mockRestore()
    }
  })

  it('moves with the arrow keys, wraps around, and picks with Enter', async () => {
    wrapper = mount(SlashMenu, { props: { at, query: 'head' } })
    await wrapper.setProps({ pressed: { key: 'ArrowUp', n: 1 } })
    expect(wrapper.find('.slash-item.current .slash-name').text()).toBe('Small heading')
    await wrapper.setProps({ pressed: { key: 'ArrowDown', n: 2 } })
    await wrapper.setProps({ pressed: { key: 'ArrowDown', n: 3 } })
    await wrapper.setProps({ pressed: { key: 'Enter', n: 4 } })
    expect(wrapper.emitted('pick')![0]![0]).toMatchObject({ id: 'h3' })
    await wrapper.setProps({ pressed: { key: 'Escape', n: 5 } })
    expect(wrapper.emitted('close')).toHaveLength(1)
  })

  it('gives the entries classes of their own, which no other app styles', () => {
    // A bare `todos` class on Link to-dos took the styles of the Tasks list (a page-high column) and left a tall
    // empty space at the foot of the menu.
    wrapper = mount(SlashMenu, { props: { at, query: '' } })
    const classes = wrapper.findAll('.slash-item').flatMap(item => item.classes())
    expect(classes).toEqual(expect.arrayContaining(['slash-mention', 'slash-picture', 'slash-todos']))
    expect(classes).not.toContain('todos')
  })

  it('on a phone keeps to the part of the page above the keyboard, and scrolls when it does not fit', async () => {
    // The keyboard is up: the visible area ends at 328 px. The line with the slash is at 238 px.
    const viewport = Object.assign(new EventTarget(), { height: 328, offsetTop: 0, width: 390 })
    vi.stubGlobal('visualViewport', viewport)
    const tall = vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(470)
    try {
      wrapper = mount(SlashMenu, { props: { at: new DOMRect(20, 238, 1, 26), query: '' }, attachTo: document.body })
      await nextTick()
      await nextTick()
      const style = (wrapper.element as HTMLElement).style
      // Under the phone bar and over the line, which stays in view.
      expect(style.top).toBe('56px')
      expect(style.maxHeight).toBe('174px')
      // With the keyboard down it fits over the line, and not under it.
      viewport.height = 844
      await wrapper.setProps({ at: new DOMRect(20, 600, 1, 26) })
      viewport.dispatchEvent(new Event('resize'))
      await nextTick()
      expect(style.top).toBe('228px')
      expect(style.maxHeight).toBe('')
    }
    finally {
      tall.mockRestore()
      vi.unstubAllGlobals()
    }
  })
})
