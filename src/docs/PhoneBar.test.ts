import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import type { VueWrapper } from '@vue/test-utils'
import PhoneBar from './PhoneBar.vue'
import type { Formatting } from './format'

let wrapper: VueWrapper | undefined
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  document.body.replaceChildren()
})

const state = (more: Partial<Formatting> = {}): Formatting => ({ empty: true, marks: [], block: 'text', kind: 'text', rect: new DOMRect(20, 200, 1, 20), ...more })
/** What the bar told the page, in order. */
let log: unknown[][] = []
const said = (name: string) => (...args: unknown[]) => void log.push([name, ...args])
function bar(more: Partial<Formatting> = {}) {
  log = []
  const listeners = Object.fromEntries(['format', 'turn', 'add', 'link', 'mention', 'picture', 'todos', 'block', 'undo', 'hold', 'back', 'left']
    .map(name => [`on${name[0]!.toUpperCase()}${name.slice(1)}`, said(name)]))
  const w = mount(PhoneBar, { props: { state: state(more), ...listeners }, attachTo: document.body })
  wrapper = w
  return w
}
type Bar = ReturnType<typeof bar>
const names = (w: Bar, where: string) => w.findAll(`${where} button`).map(each => each.attributes('aria-label') ?? each.text())
const press = (w: Bar, name: string, where = '.typing-bar') => w.findAll(`${where} button`).find(each => (each.attributes('aria-label') ?? each.text()) === name)!.trigger('click')

describe('the bar of a page on a phone', () => {
  it('has Plus, Aa and the keys used most, all with a name and a drawing', () => {
    const w = bar()
    expect(names(w, '.typing-pill')).toEqual(['Add', 'Text style', 'Checklist', 'List', 'Picture', 'Mention a person', 'Undo'])
    expect(w.findAll('.typing-pill button').every(each => each.find('svg').exists())).toBe(true)
  })

  it('does what its keys say, and shows which kind the line is', async () => {
    const w = bar({ kind: 'todo' })
    expect(w.get('[aria-label=Checklist]').attributes('aria-pressed')).toBe('true')
    await press(w, 'Checklist')
    await press(w, 'List')
    expect(log).toEqual([['hold', false], ['turn', 'todo'], ['hold', false], ['turn', 'bullet']])
  })

  it('takes back a change only when there is one', async () => {
    const w = bar()
    expect(w.get('[aria-label=Undo]').attributes('aria-disabled')).toBe('true')
    await press(w, 'Undo')
    expect(w.emitted('undo')).toBeUndefined()
    await w.setProps({ state: state({ undo: true }) })
    await press(w, 'Undo')
    expect(w.emitted('undo')).toEqual([[false]])
  })

  it('opens Aa in place of the keyboard: the focus leaves the page, which draws the caret itself', async () => {
    const w = bar({ kind: 'h2', undo: true })
    await press(w, 'Text style')
    expect(document.activeElement).toBe(w.element)
    expect(log).toEqual([['hold', true]])
    expect(names(w, '.typing-panel')).toEqual(['Bold', 'Italic', 'Strikethrough', 'Code', 'Link', 'Text', 'Large', 'Heading', 'Small', 'List', 'Numbered', 'Checklist', 'Toggle', 'Callout', 'Quote', 'Code block', 'Copy', 'Up', 'Down', 'Delete'])
    expect(w.findAll('.typing-panel [aria-pressed=true]').map(each => each.text())).toEqual(['Heading'])
    // Moving a block and taking a change back can be done again and again.
    await press(w, 'Up')
    await press(w, 'Down')
    await press(w, 'Undo')
    expect(log.slice(1)).toEqual([['block', 'up'], ['block', 'down'], ['undo', true]])
    expect(w.find('.typing-panel').exists()).toBe(true)
  })

  it.each([
    ['Large', ['turn', 'h1']],
    ['Toggle', ['turn', 'toggle']],
    ['Italic', ['format', 'emphasis']],
    ['Delete', ['block', 'delete']],
    ['Text style', ['back']],
  ])('closes Aa after %s, before the page takes the caret back', async (name, what) => {
    const w = bar()
    await press(w, 'Text style')
    await press(w, name)
    expect(log).toEqual([['hold', true], ['hold', false], what])
    expect(w.find('.typing-panel').exists()).toBe(false)
  })

  it('opens Plus with what comes from Hypersona and what to write, and its key becomes the way back', async () => {
    const w = bar()
    await press(w, 'Add')
    expect(names(w, '.typing-panel')).toEqual(['To-dos', 'Picture', 'Person', 'Heading', 'List', 'Checklist', 'Toggle', 'Callout', 'Quote', 'Table', 'Divider'])
    await press(w, 'Back to the keyboard')
    expect(log).toEqual([['hold', true], ['hold', false], ['back']])
    await press(w, 'Add')
    await press(w, 'Table')
    expect(log.slice(3)).toEqual([['hold', true], ['hold', false], ['add', 'table']])
  })

  it.each([['To-dos', 'todos'], ['Picture', 'picture'], ['Person', 'mention']])('gives the page the caret before it opens %s', async (name, event) => {
    const w = bar()
    await press(w, 'Add')
    await press(w, name, '.typing-panel')
    expect(log).toEqual([['hold', true], ['hold', false], ['back'], [event]])
  })

  it('goes from Aa to Plus without the keyboard in between', async () => {
    const w = bar()
    await press(w, 'Text style')
    await press(w, 'Add')
    expect(log).toEqual([['hold', true], ['hold', true]])
    expect(w.text()).toContain('From your Hypersona')
  })

  it('cannot turn a line with a link or a picture into code, which would lose it', async () => {
    const w = bar({ noCode: true })
    await press(w, 'Text style')
    const off = w.findAll('[aria-label="Turn into"] button').filter(each => each.attributes('aria-disabled') === 'true')
    expect(off.map(each => each.text())).toEqual(['Code'])
    await press(w, 'Code block', '[aria-label="Turn into"]')
    expect(w.emitted('turn')).toBeUndefined()
    expect(w.find('.typing-panel').exists()).toBe(true)
  })

  it('cannot turn a table into something else', async () => {
    const w = bar({ kind: undefined })
    await press(w, 'Text style')
    expect(w.findAll('[aria-label="Turn into"] button').every(each => each.attributes('aria-disabled') === 'true')).toBe(true)
  })

  it('has the marks of the chosen words, and the kind of the line', async () => {
    const w = bar({ empty: false, marks: ['strong'], kind: 'h1' })
    expect(names(w, '.typing-pill')).toEqual(['Large heading', 'Bold', 'Italic', 'Strikethrough', 'Code', 'Link'])
    expect(w.findAll('.typing-pill [aria-pressed=true]').map(each => each.attributes('aria-label'))).toEqual(['Bold'])
    await press(w, 'Bold')
    expect(w.emitted('format')).toEqual([['strong']])
    await press(w, 'Large heading')
    expect(w.find('.typing-panel').exists()).toBe(true)
    await w.setProps({ state: state({ empty: false, kind: 'toggle' }) })
    expect(w.get('.typing-chip').text()).toBe('Toggle')
    await w.setProps({ state: state({ empty: false, kind: 'callout' }) })
    expect(w.get('.typing-chip').text()).toBe('Callout')
    await w.setProps({ state: state({ empty: false, kind: undefined }) })
    expect(w.get('.typing-chip').text()).toBe('Text')
  })

  it('takes a link in the bar itself and refuses what is no address', async () => {
    const w = bar({ empty: false })
    await press(w, 'Link')
    await nextTick()
    const field = w.get<HTMLInputElement>('[aria-label="Link address"]')
    expect(document.activeElement).toBe(field.element)
    expect(names(w, '.typing-pill')).toEqual(['Link', 'Back to the page'])
    await field.setValue('javascript:alert(1)')
    await w.get('form').trigger('submit')
    expect(w.get('[role=alert]').text()).toBe('Use a web or email address.')
    await field.setValue('openstudio.example')
    await w.get('form').trigger('submit')
    expect(log).toEqual([['hold', true], ['hold', false], ['link', 'https://openstudio.example/']])
    expect(w.find('form').exists()).toBe(false)
  })

  it('changes or removes the link the words are in', async () => {
    const w = bar({ empty: false, marks: ['link'], href: 'https://openstudio.example/' })
    await press(w, 'Link')
    expect(w.get<HTMLInputElement>('input').element.value).toBe('https://openstudio.example/')
    expect(names(w, '.typing-pill')).toEqual(['Remove link', 'Save', 'Back to the page'])
    await press(w, 'Remove link')
    expect(w.emitted('link')).toEqual([[undefined]])
  })

  it('goes back to the page from the link field by its cross and by Esc', async () => {
    const w = bar({ askLink: true })
    await nextTick()
    await w.get('input').trigger('keydown', { key: 'Escape' })
    await press(w, 'Text style')
    await press(w, 'Link', '.typing-panel')
    await press(w, 'Back to the page')
    expect(w.emitted('back')).toHaveLength(2)
    expect(w.find('input').exists()).toBe(false)
  })

  it('closes the panel when the person taps in the text, and goes when they tap beside it', async () => {
    const page = document.createElement('input')
    document.body.append(page)
    const w = bar()
    await press(w, 'Text style')
    page.focus()
    await nextTick()
    expect(w.find('.typing-panel').exists()).toBe(false)
    expect(w.emitted('left')).toBeUndefined()

    await press(w, 'Text style')
    vi.spyOn(document, 'hasFocus').mockReturnValue(false)
    ;(document.activeElement as HTMLElement).blur()
    await new Promise(resolve => setTimeout(resolve, 5))
    // Another app in front is no reason to go.
    expect(w.emitted('left')).toBeUndefined()
    await press(w, 'Add')
    vi.spyOn(document, 'hasFocus').mockReturnValue(true)
    ;(document.activeElement as HTMLElement).blur()
    await new Promise(resolve => setTimeout(resolve, 5))
    expect(w.emitted('left')).toHaveLength(1)
    vi.restoreAllMocks()
  })

  it('lets the page draw its own caret again when it goes while a panel is open', async () => {
    const w = bar()
    await press(w, 'Add')
    w.unmount()
    wrapper = undefined
    expect(log).toEqual([['hold', true], ['hold', false]])
  })
})
