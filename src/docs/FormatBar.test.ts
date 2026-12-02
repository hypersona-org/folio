import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import FormatBar from './FormatBar.vue'
import type { Formatting } from './format'

const rect = { left: 300, top: 200, bottom: 220, width: 80, height: 20 } as DOMRect
const state = (more: Partial<Formatting> = {}): Formatting => ({ empty: false, marks: [], block: 'text', rect, ...more })

describe('the formatting bar', () => {
  it('names the block with a caret that is drawn, not a letter', () => {
    const bar = mount(FormatBar, { props: { state: state({ block: 'h2' }), phone: false } })
    const key = bar.get('.text-menu')
    expect(key.text()).toBe('Heading 2')
    expect(key.find('svg.caret').exists()).toBe(true)
  })

  it('opens an empty link field on plain text, and puts the address on it with Link', async () => {
    const bar = mount(FormatBar, { props: { state: state(), phone: false } })
    await bar.get('.format-key.link').trigger('click')
    const field = bar.get<HTMLInputElement>('.format-link-field')
    expect(field.element.value).toBe('')
    expect(bar.get('.format-link button[type="submit"]').text()).toBe('Link')
    expect(bar.findAll('.format-link button').map(each => each.text() || each.attributes('aria-label'))).toEqual(['Link', 'Back to the page'])
    await field.setValue('rhs.org.uk/beds')
    await bar.get('.format-link').trigger('submit')
    expect(bar.emitted('link')).toEqual([['https://rhs.org.uk/beds']])
  })

  it('shows the address of the link the selection is in, with Save', async () => {
    const bar = mount(FormatBar, { props: { state: state({ marks: ['link'], href: 'https://rhs.org.uk/beds' }), phone: false } })
    await bar.get('.format-key.link').trigger('click')
    const field = bar.get<HTMLInputElement>('.format-link-field')
    expect(field.element.value).toBe('https://rhs.org.uk/beds')
    expect(bar.get('.format-link button[type="submit"]').text()).toBe('Save')
    await field.setValue('https://rhs.org.uk/advice')
    await bar.get('.format-link').trigger('submit')
    expect(bar.emitted('link')).toEqual([['https://rhs.org.uk/advice']])
  })

  it('draws its keys as icons with their names, in the order of the frame', () => {
    const bar = mount(FormatBar, { props: { state: state({ marks: ['strong'], block: 'bullet' }), phone: false } })
    const keys = bar.findAll('.format-key')
    expect(keys.map(each => each.attributes('aria-label') ?? each.text())).toEqual(['Bulleted list', 'Bold', 'Italic', 'Strikethrough', 'Code', 'Link', 'Bulleted list', 'Numbered list', 'To-do list', 'Quote', 'Mention'])
    expect(keys.slice(1).every(each => each.find('svg').exists())).toBe(true)
    expect(keys.filter(each => each.attributes('aria-pressed') === 'true').map(each => each.attributes('aria-label'))).toEqual(['Bold', 'Bulleted list'])
    expect(bar.attributes('role')).toBe('toolbar')
    expect(bar.attributes('aria-label')).toBe('Formatting')
  })

  it('with the caret in a link, shows a card with where it goes, Open, Edit and Remove', async () => {
    const bar = mount(FormatBar, { props: { state: state({ empty: true, marks: ['link'], href: 'https://rhs.org.uk/beds/' }), phone: false, card: true } })
    expect(bar.attributes('aria-label')).toBe('Link')
    expect(bar.get('.link-card-text').text()).toBe('rhs.org.uk/beds')
    const open = bar.get('a.format-key')
    expect(open.text()).toBe('Open')
    expect(open.attributes()).toMatchObject({ href: 'https://rhs.org.uk/beds/', target: '_blank', rel: 'noopener noreferrer' })
    expect(bar.find('.text-menu').exists()).toBe(false)

    await bar.get('[aria-label="Remove link"]').trigger('click')
    expect(bar.emitted('link')).toEqual([[undefined]])

    await bar.get('[aria-label="Edit link"]').trigger('click')
    expect(bar.get<HTMLInputElement>('.format-link-field').element.value).toBe('https://rhs.org.uk/beds/')
    await bar.get('.format-link-field').trigger('keydown', { key: 'Escape' })
    expect(bar.emitted('back')).toHaveLength(1)
    expect(bar.find('.link-card-text').exists()).toBe(true)
  })

  it('shows no card on a phone', () => {
    const bar = mount(FormatBar, { props: { state: state({ empty: true, marks: ['link'], href: 'https://rhs.org.uk/beds' }), phone: true, card: true } })
    expect(bar.find('.link-card-text').exists()).toBe(false)
    expect(bar.find('[aria-label="Hide the keyboard"]').exists()).toBe(true)
  })

  it('refuses an address that is no web or email address', async () => {
    const bar = mount(FormatBar, { props: { state: state(), phone: false } })
    await bar.get('.format-key.link').trigger('click')
    await bar.get('.format-link-field').setValue('javascript:alert(1)')
    await bar.get('.format-link').trigger('submit')
    expect(bar.get('[role="alert"]').text()).toBe('Use a web or email address.')
    expect(bar.emitted('link')).toBeUndefined()
  })
})
