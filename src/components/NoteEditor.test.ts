// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import type { EditorView } from '@milkdown/kit/prose/view'
import NoteEditor from './NoteEditor.vue'

type Exposed = { save: () => void, format: (what: 'bold' | 'italic' | 'bullets') => void, view: () => EditorView | undefined }

async function opened(markdown: string, disabled = false) {
  const wrapper = mount(NoteEditor, { props: { markdown, disabled }, attachTo: document.body })
  const api = wrapper.vm as unknown as Exposed
  await vi.waitFor(() => expect(api.view()).toBeDefined())
  return { wrapper, api, view: api.view()! }
}

const changes = (wrapper: { emitted: (name: string) => unknown[][] | undefined }) => (wrapper.emitted('change') ?? []).map(call => call[0])

/** Selects the words `text` in the note. */
function select(view: EditorView, text: string) {
  let from = -1
  view.state.doc.descendants((node, pos) => {
    if (node.isText && node.text!.includes(text) && from < 0) from = pos + node.text!.indexOf(text)
  })
  const Selection = view.state.selection.constructor as unknown as { create: (doc: unknown, anchor: number, head: number) => typeof view.state.selection }
  view.dispatch(view.state.tr.setSelection(Selection.create(view.state.doc, from, from + text.length)))
}

afterEach(() => {
  document.body.innerHTML = ''
  vi.useRealTimers()
})

describe('the note of a to-do', () => {
  it('shows stored Markdown as rich text and names itself for a screen reader', async () => {
    const { wrapper } = await opened('For the pesto. **Two big bunches**\n\n- Genovese\n- Thai')
    const body = wrapper.get('.note-body')
    expect(body.attributes()).toMatchObject({ 'role': 'textbox', 'aria-label': 'Note', 'aria-multiline': 'true', 'contenteditable': 'true' })
    expect(body.get('strong').text()).toBe('Two big bunches')
    expect(body.findAll('ul li').map(item => item.text())).toEqual(['Genovese', 'Thai'])
  })

  it('says "Anything worth knowing" only while the note is empty', async () => {
    const { wrapper, view } = await opened('')
    expect(wrapper.get('.note-body p').attributes('data-placeholder')).toBe('Anything worth knowing')
    view.dispatch(view.state.tr.insertText('Basil'))
    await wrapper.vm.$nextTick()
    expect(wrapper.get('.note-body p').attributes('data-placeholder')).toBeUndefined()
  })

  it('hands over nothing when the person only looked', async () => {
    const { wrapper, api } = await opened('*Slanted* and a [link](https://example.org)\n\n* star bullet')
    api.save()
    await wrapper.get('.note-body').trigger('blur')
    wrapper.unmount()
    expect(changes(wrapper)).toEqual([])
  })

  it('hands over the note as Markdown a moment after the last key, and once', async () => {
    const { wrapper, api, view } = await opened('For the pesto.')
    vi.useFakeTimers()
    view.dispatch(view.state.tr.insertText(' Two bunches.', view.state.doc.content.size - 1))
    expect(changes(wrapper)).toEqual([])
    vi.advanceTimersByTime(700)
    expect(changes(wrapper)).toEqual(['For the pesto. Two bunches.'])
    api.save()
    expect(changes(wrapper)).toEqual(['For the pesto. Two bunches.'])
  })

  it('hands over what was typed when the page goes away, the note is left or the panel asks', async () => {
    for (const leave of ['pagehide', 'blur', 'save'] as const) {
      const { wrapper, api, view } = await opened('')
      view.dispatch(view.state.tr.insertText('Ask for the big bunch'))
      if (leave === 'pagehide') window.dispatchEvent(new Event('pagehide'))
      else if (leave === 'blur') view.dom.dispatchEvent(new FocusEvent('blur'))
      else api.save()
      expect(changes(wrapper), leave).toEqual(['Ask for the big bunch'])
      wrapper.unmount()
    }
  })

  it('makes bold, italic and a bulleted list from the buttons, and takes the list off again', async () => {
    const { wrapper, api, view } = await opened('Two big bunches of basil')
    select(view, 'big')
    api.format('bold')
    select(view, 'basil')
    api.format('italic')
    api.format('bullets')
    api.save()
    expect(changes(wrapper)).toEqual(['- Two **big** bunches of *basil*'])
    api.format('bullets')
    api.save()
    expect(changes(wrapper).at(-1)).toBe('Two **big** bunches of *basil*')
  })

  it('keeps Markdown the old editor did not know: a link, a numbered list, a heading', async () => {
    const stored = '## Shop\n\n1. [Market](https://example.org/market)\n2. Baker'
    const { wrapper, api, view } = await opened(stored)
    view.dispatch(view.state.tr.insertText('!', view.state.doc.content.size - 3))
    api.save()
    expect(changes(wrapper)).toEqual([`${stored}!`])
  })

  it('shows a note changed elsewhere, but not over what the person is typing', async () => {
    const { wrapper, view } = await opened('Old')
    await wrapper.setProps({ markdown: 'From the agent' })
    expect(wrapper.get('.note-body').text()).toBe('From the agent')
    expect(changes(wrapper)).toEqual([])
    view.dispatch(view.state.tr.insertText('Mine. ', 1))
    await wrapper.setProps({ markdown: 'From the agent, again' })
    expect(wrapper.get('.note-body').text()).toBe('Mine. From the agent')
  })

  it('never asks another site for a picture, and never follows a link', async () => {
    const { wrapper } = await opened('![a pixel](https://tracker.example/p.gif) and [go](https://example.org)')
    expect(wrapper.find('.note-body').html()).not.toContain('tracker.example')
    expect(wrapper.get('.note-image').text()).toBe('a pixel')
    for (const [type, init] of [['click', {}], ['click', { ctrlKey: true }], ['click', { metaKey: true }], ['auxclick', { button: 1 }]] as const) {
      const click = new MouseEvent(type, { bubbles: true, cancelable: true, ...init })
      wrapper.get('a').element.dispatchEvent(click)
      expect(click.defaultPrevented, `${type} ${JSON.stringify(init)}`).toBe(true)
    }
  })

  it('cannot be changed while the connection is lost', async () => {
    const { wrapper, api } = await opened('Locked', true)
    expect(wrapper.get('.note-body').attributes('contenteditable')).toBe('false')
    api.format('bold')
    api.save()
    expect(changes(wrapper)).toEqual([])
    await wrapper.setProps({ disabled: false })
    expect(wrapper.get('.note-body').attributes('contenteditable')).toBe('true')
  })

  it('says when words are chosen, and when they no longer are', async () => {
    const { wrapper, view } = await opened('For the pesto. Two big bunches')
    select(view, 'pesto')
    select(view, 'bunches')
    view.dispatch(view.state.tr.insertText('leaves'))
    expect(wrapper.emitted('chosen')).toEqual([[true], [false]])
  })
})
