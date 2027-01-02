import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import AtMenu from './AtMenu.vue'
import PageMenu from './PageMenu.vue'
import { addressIn, atChoices, atQuery, linkTo, linkable, namedIn, ofSomeoneElse } from './pagelinks'
import type { PageLink } from './pagelinks'
import type { Page } from './pages'

const page = (title: string, more: Partial<PageLink> = {}): PageLink => ({ id: `https://hypersona.test/p/1/r/${title.toLowerCase()}`, title, ...more })
const person = (name: string) => ({ id: `https://hypersona.test/p/1/r/${name}#it`, resource: `https://hypersona.test/p/1/r/${name}`, name })

describe('an @ in the text', () => {
  it.each([
    ['@', ''],
    ['The colours are in @pa', 'pa'],
    ['see (@A week in', 'A week in'],
    ['first\n@Bud ', 'Bud'],
  ])('asks for a page or a person after %j', (before, query) => expect(atQuery(before)).toBe(query))

  it.each(['mail me@pa', 'no sign', '@ pa', '@pa\nnext', 'a @@', `@${'a'.repeat(32)}`])('asks for nothing after %j', before => expect(atQuery(before)).toBeUndefined())

  it('finds pages and people by any part of their name, the ones that start with it first, five of each', () => {
    const pages = [page('Company trip'), page('Paint and colours'), page('Budget')]
    expect(atChoices('pa', pages, [person('Anna Peeters'), person('Paul')])).toEqual({ pages: [pages[1], pages[0]], people: [person('Paul')] })
    const many = Array.from({ length: 9 }, (_, i) => page(`Page ${i}`))
    expect(atChoices('', many, []).pages).toEqual(many.slice(0, 5))
  })
})

describe('a link to a page', () => {
  const docs = 'https://folio.test/docs'

  it('can be made to every page with an address, named with its icon and its folder', () => {
    const stored = (key: string, more: Partial<Page>): Page => ({ key, resource: key, title: key, details: { mentions: [] }, ...more })
    expect(linkable([
      stored('a', { folder: 'home', details: { mentions: [], icon: '🎨' } }),
      stored('b', { folder: 'lisbon' }),
      { key: 'c', title: 'Not stored yet', details: { mentions: [] } },
    ], [{ container: 'lisbon', title: 'A week in Lisbon' }])).toEqual([{ id: 'a', title: 'a', icon: '🎨' }, { id: 'b', title: 'b', within: 'A week in Lisbon' }])
  })

  it('is an address in Folio when it is copied, and that names the page again', () => {
    const { id } = page('budget')
    expect(addressIn(linkTo(docs, id), docs)).toBe(id)
    expect(addressIn(id, docs)).toBe(id)
    expect(addressIn(linkTo('https://elsewhere.test/docs', id), docs)).toBe(linkTo('https://elsewhere.test/docs', id))
    expect(addressIn(`${docs}#%`, docs)).toBe(`${docs}#%`)
    expect(addressIn(linkTo(docs, id), undefined)).toBe(linkTo(docs, id))
  })
})

describe('the list under an @', () => {
  it('goes through pages and people with the arrow keys, picks with Enter and closes with Esc', async () => {
    const pages = [page('Packing', { within: 'A week in Lisbon' }), page('Paint and colours', { icon: '🎨' })]
    const wrapper = mount(AtMenu, { props: { at: new DOMRect(300, 200, 1, 20), query: '', pages, people: [person('Paul')] } })
    expect(wrapper.findAll('.format-label').map(each => each.text())).toEqual(['Pages', 'People'])
    expect(wrapper.findAll('[role=option]').map(each => each.text())).toEqual(['Packingin A week in Lisbon', '🎨Paint and colours', 'Paul'])
    await wrapper.setProps({ pressed: { key: 'ArrowUp', n: 1 } })
    await wrapper.setProps({ pressed: { key: 'Enter', n: 2 } })
    await wrapper.setProps({ query: 'pain' })
    await wrapper.setProps({ pressed: { key: 'Enter', n: 3 } })
    expect(wrapper.emitted('pick')).toEqual([[{ person: person('Paul') }], [{ page: pages[1] }]])
    await wrapper.setProps({ pressed: { key: 'Escape', n: 4 } })
    expect(wrapper.emitted('close')).toHaveLength(1)
  })
})

describe('the menu of a page', () => {
  const names = (props: { stored: boolean, phone: boolean }) => mount(PageMenu, { props: { access: 'https://hypersona.test/admin/apps', ...props } }).findAll('[role=menuitem] span').map(each => each.text())
  const rest = ['Rename', 'Add a picture', 'Link to-dos', 'Link slides', 'Who can see this page', 'Delete']

  it('has a link to copy once the page is stored, and on a phone Share too', () => {
    expect(names({ stored: true, phone: false })).toEqual(['Copy link', ...rest])
    expect(names({ stored: true, phone: true })).toEqual(['Share', 'Copy link', ...rest])
    expect(names({ stored: false, phone: true })).toEqual(rest)
  })

  it('goes round with the keys and closes with Esc', async () => {
    const wrapper = mount(PageMenu, { props: { access: 'https://hypersona.test/admin/apps', stored: true, phone: false }, attachTo: document.body })
    await wrapper.vm.$nextTick()
    await wrapper.vm.$nextTick()
    expect(document.activeElement?.textContent).toContain('Copy link')
    await wrapper.get('.more-menu').trigger('keydown', { key: 'ArrowUp' })
    expect(document.activeElement?.textContent).toBe('Delete')
    await wrapper.get('.more-menu').trigger('keydown', { key: 'Tab' })
    expect(document.activeElement?.textContent).toContain('Copy link')
    await wrapper.get('.menu-link').trigger('click')
    expect(wrapper.emitted('act')).toEqual([['link']])
    await wrapper.get('.more-menu').trigger('keydown', { key: 'Escape' })
    expect(wrapper.emitted('close')).toHaveLength(1)
    wrapper.unmount()
  })
})

it('tells an address of someone else from the person’s own, and reads none from what is no valid text', () => {
  const base = 'https://hypersona.example'
  expect(ofSomeoneElse(`${base}/p/other/r/1`, base, 'me')).toBe(true)
  expect(ofSomeoneElse(`${base}/p/me-too/r/1`, base, 'me')).toBe(true)
  for (const own of [`${base}/p/me/r/1`, 'https://else.example/p/other/r/1', 'new', '']) expect(ofSomeoneElse(own, base, 'me')).toBe(false)
  expect(namedIn('#a%2Fb')).toBe('a/b')
  expect(namedIn('#%E0%A4%A')).toBe('')
})
