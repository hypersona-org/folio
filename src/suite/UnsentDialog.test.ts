import type { VueWrapper } from '@vue/test-utils'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { afterEach, expect, it } from 'vitest'
import type { Unsent } from './unsent'
import UnsentDialog from './UnsentDialog.vue'

let shown: VueWrapper | undefined
afterEach(() => shown?.unmount())

const change = (name: string, over: Partial<Unsent> = {}): Unsent => ({ kind: 'page', part: 'docs', name, what: '1 line changed', refused: false, persona: 'home', id: name, ...over })
async function show(unsent: Unsent[], over: Record<string, unknown> = {}, silent = 0) {
  shown = mount(UnsentDialog, {
    props: { left: { unsent, silent }, persona: 'home', nameOf: (id: string) => id === 'work' ? 'Work' : undefined, offline: false, lost: false, sending: false, ...over },
    attachTo: document.body,
  })
  await nextTick()
  const box = document.body.querySelector('.unsent')!
  const all = (selector: string) => [...box.querySelectorAll(selector)].map(each => each.textContent!.trim())
  return { title: all('.unsent-title')[0], why: all('.unsent-why'), rows: all('li'), buttons: all('button') }
}

it('names three changes and counts the rest', async () => {
  const names = ['One', 'Two', 'Three', 'Four', 'Five'].map(name => change(name))
  const many = await show(names)
  expect(many.title).toBe('5 changes aren’t sent yet')
  expect(many.rows).toEqual(['One1 line changed', 'Two1 line changed', 'Three1 line changed', 'and 2 more'])
  expect(many.buttons).toEqual(['Keep Folio connected', 'Disconnect and lose them'])
  shown!.unmount()
  expect((await show(names.slice(0, 4))).rows.slice(2)).toEqual(['Three1 line changed', 'and 1 more'])
  shown!.unmount()
  expect((await show(names.slice(0, 3))).rows).toHaveLength(3)
})

it.each([
  ['the network is there', {}, 'Folio could not send it just now.'],
  ['there is no network', { offline: true }, 'You are offline, so Folio can’t send it.'],
  ['the connection ended', { lost: true }, 'Folio lost its connection, so it can’t send it.'],
])('says why when %s', async (_, over, why) => {
  expect((await show([change('One')], over)).why).toEqual([`${why} If you disconnect now, it is gone for good.`])
})

it('says which persona a change is in when they are mixed, and offers no switch', async () => {
  const { rows, buttons } = await show([change('One'), change('Two', { persona: 'work' }), change('Three', { persona: 'other' })])
  expect(rows).toEqual(['One1 line changed', 'TwoIn Work', 'ThreeIn another persona'])
  expect(buttons[0]).toBe('Keep Folio connected')
})

it('offers a persona without a name that it knows of too', async () => {
  const { why, buttons } = await show([change('One', { persona: 'other' }), change('Two', { persona: 'other' })])
  expect(why[0]).toBe('You made them in another persona. Switch to it and Folio sends them. If you disconnect now, they are gone for good.')
  expect(buttons[0]).toBe('Switch persona')
})

it('does not promise that a switch sends what Hypersona refused in the other persona', async () => {
  const { title, why, rows, buttons } = await show([change('One', { persona: 'work', refused: true })])
  expect(title).toBe('1 change isn’t sent yet')
  expect(why[0]).toBe('Folio tried to send it, but Hypersona did not take it. If you disconnect now, it is gone for good.')
  expect(rows).toEqual(['OneIn Work'])
  expect(buttons[0]).toBe('Keep Folio connected')
})

it('asks about another tab that does not answer', async () => {
  const alone = await show([], {}, 1)
  expect(alone.title).toBe('Another tab may have changes')
  expect(alone.rows).toEqual([])
  expect(alone.buttons).toEqual(['Keep Folio connected', 'Disconnect'])
  shown!.unmount()
  expect((await show([change('One')], {}, 1)).why[1]).toContain('also open in another tab')
})

it('asks when Folio could not look', async () => {
  const { title, why, buttons } = await show([])
  expect(title).toBe('Some changes may not be sent yet')
  expect(why[0]).toContain('Folio could not check')
  expect(buttons).toEqual(['Keep Folio connected', 'Disconnect'])
})
