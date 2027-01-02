import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import type { VueWrapper } from '@vue/test-utils'
import type { List } from '@/notebook'
import AddCard from './AddCard.vue'
import type { Typed } from './AddCard.vue'
import AddLine from './AddLine.vue'

// The bar above the keyboard of a phone while a new to-do is typed (round v336, screen 7).
const LISTS = [{ container: 'https://app.example/garden/', title: 'Garden' }, { container: 'https://app.example/studio/', title: 'Studio' }] as List[]
const NOON = new Date(2027, 0, 6, 12)
const on = (day: number) => new Date(2027, 0, day).toISOString()

let wrapper: VueWrapper | undefined
let wide = false
beforeEach(() => {
  wide = false
  vi.useFakeTimers({ toFake: ['Date'], now: NOON })
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: !wide && query === '(max-width: 899px)', media: query, addEventListener: () => undefined, removeEventListener: () => undefined }))
  vi.spyOn(document, 'hasFocus').mockReturnValue(true)
})
afterEach(() => {
  wrapper?.unmount()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

const settled = () => new Promise(done => setTimeout(done, 5))
async function line(props = {}) {
  const added: unknown[][] = []
  const w = mount(AddLine, { props: { disabled: false, lists: LISTS, list: undefined, onAdd: (...args: unknown[]) => added.push(args), ...props }, attachTo: document.body })
  wrapper = w
  const field = w.get<HTMLInputElement>('.add-bar > input')
  field.element.focus()
  await settled()
  const chip = (name: string) => w.findAll('.typing-chip').find(each => each.text().includes(name))!
  return { w, field, added, chip, lit: () => w.findAll('.typing-chip[aria-pressed="true"], .typing-chip.on').map(each => each.text()), submit: () => w.get('form').trigger('submit') }
}

describe('the bar of a new to-do on a phone', () => {
  it('is there while the name is typed, and not on a wide screen', async () => {
    const { w, field } = await line()
    expect(w.findAll('.typing-chip').map(each => each.text())).toEqual(['Today', 'Tomorrow', '', 'Inbox'])
    field.element.blur()
    await settled()
    expect(w.find('.typing-bar').exists()).toBe(false)
    w.unmount()
    wide = true
    expect((await line()).w.find('.typing-bar').exists()).toBe(false)
  })

  it('puts the to-do on the day that is pressed, once', async () => {
    const { field, added, chip, lit, submit } = await line()
    await field.setValue('Call the printer')
    await chip('Today').trigger('click')
    await chip('Tomorrow').trigger('click')
    expect(lit()).toEqual(['Tomorrow'])
    await submit()
    expect(lit()).toEqual([])
    await field.setValue('Water the beans')
    await chip('Today').trigger('click')
    await chip('Today').trigger('click')
    await submit()
    await submit()
    expect(added).toEqual([['Call the printer', on(7), undefined], ['Water the beans', undefined, undefined]])
  })

  it('shows the day in the words, which a press takes off or changes', async () => {
    const { field, added, chip, lit, submit } = await line()
    await field.setValue('Call the printer tomorrow')
    expect(lit()).toEqual(['Tomorrow'])
    await chip('Tomorrow').trigger('click')
    expect(lit()).toEqual([])
    await submit()
    await field.setValue('Call the printer tomorrow')
    await chip('Today').trigger('click')
    await submit()
    expect(added.map(each => each.slice(0, 2))).toEqual([['Call the printer tomorrow', undefined], ['Call the printer', on(6)]])
  })

  it('takes any other day from the calendar, and gives the focus back to the name', async () => {
    const { w, field, added, lit, submit } = await line()
    await field.setValue('Fire the kiln')
    const date = w.get<HTMLInputElement>('input[type="date"]')
    date.element.focus()
    await settled()
    expect(w.find('.typing-bar').exists()).toBe(true)
    await date.setValue('2027-01-20')
    await date.trigger('change')
    expect(lit()).toHaveLength(1)
    expect(document.activeElement).toBe(field.element)
    await date.setValue('')
    expect(lit()).toEqual([])
    await date.setValue('2027-01-20')
    await submit()
    expect(added).toEqual([['Fire the kiln', on(20), undefined]])
  })

  it('has the lists in the place of the keyboard, and keeps the one picked until another list is opened', async () => {
    const { w, field, added, chip, submit } = await line()
    await field.setValue('Glaze the bowls')
    await chip('Inbox').trigger('click')
    await settled()
    expect(w.findAll('.typing-panel [role="radio"]').map(each => [each.text().replace(/^\P{L}+/u, ''), each.attributes('aria-checked')])).toEqual([['Inbox', 'true'], ['Garden', 'false'], ['Studio', 'false']])
    await chip('Inbox').trigger('click')
    expect(w.find('.typing-panel').exists()).toBe(false)
    await chip('Inbox').trigger('click')
    await w.findAll('.typing-panel [role="radio"]')[2]!.trigger('click')
    expect(w.find('.typing-panel').exists()).toBe(false)
    expect(document.activeElement).toBe(field.element)
    await submit()
    expect(added).toEqual([['Glaze the bowls', undefined, LISTS[1]!.container]])
    expect(chip('Studio')).toBeDefined()
    await w.setProps({ list: LISTS[0]!.container })
    expect(chip('Garden')).toBeDefined()
  })

  it('says the day a to-do gets on a page of today', async () => {
    const { lit } = await line({ day: '2027-01-06' })
    expect(lit()).toEqual(['Today'])
  })

  it('has the days for a new card of the board too, which stays open while the calendar is', async () => {
    const added: unknown[][] = []
    let closed = 0
    let typed: Typed = { words: '' }
    const card = (at: Typed) => mount(AddCard, { props: { typed: at, onAdd: (...args: unknown[]) => added.push(args), onClose: () => { closed++ }, onTyped: (now: Typed) => { typed = now } }, attachTo: document.body })
    const w = card(typed)
    wrapper = w
    w.get('input').element.focus()
    await settled()
    expect(w.findAll('.typing-chip').map(each => each.text())).toEqual(['Today', 'Tomorrow', ''])
    w.get<HTMLInputElement>('input[type="date"]').element.focus()
    await settled()
    expect(closed).toBe(0)
    w.get<HTMLInputElement>('input').element.focus()
    await w.get('input').setValue('Buy clay')
    await w.findAll('.typing-chip')[1]!.trigger('click')
    // What goes along to another column: the words, and the day pressed for them.
    expect(typed).toEqual({ words: 'Buy clay', day: '2027-01-07' })
    const other = card(typed)
    other.get('input').element.focus()
    await settled()
    expect(other.get('.typing-chip[aria-pressed="true"]').text()).toBe('Tomorrow')
    other.unmount()
    w.get('input').element.focus()
    await settled()
    await w.get('form').trigger('submit')
    expect(typed).toEqual({ words: '' })
    await w.get('form').trigger('submit')
    expect(added).toEqual([['Buy clay', on(7)]])
    w.get<HTMLInputElement>('input').element.blur()
    await settled()
    expect(closed).toBe(1)
  })
})
