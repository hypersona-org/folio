import { afterEach, describe, expect, it } from 'vitest'
import type { Page } from '@/docs/pages'
import { HOME_KEY } from '@/docs/pages'
import type { Things } from './find'
import { findThings, recentThings } from './find'
import type { FolioPartId } from './parts'
import type { SwitcherGroup } from './switcher'
import { recents } from './switcher'

const page = (key: string, title: string, more: Partial<Page> = {}): Page => ({ key, resource: key, folder: HOME_KEY, title, details: { mentions: [] }, ...more })
const words: Record<string, string> = { p2: 'The shed roof waits until February.', d1: '# Allotment\n\nThe shed gets a new roof.' }
const things: Things = {
  folders: [{ container: 'f1', title: 'Garden' }],
  pages: [page('p1', 'Shed checklist', { folder: 'f1', details: { mentions: [], icon: '🌱' } }), page('p2', 'Garden plan'), page('p3', 'Made elsewhere', { folder: undefined })],
  lists: [{ container: 'l1', title: 'Shed list' }],
  todos: [{ id: 't0', name: 'Call Anna', done: false, note: 'Ask for the key of the shed.' }, { id: 't1', name: 'Paint the shed', done: true, list: 'l1' }, { id: 't2', name: 'Order tiles for the shed', done: false, due: new Date().toISOString() }],
  decks: [{ id: 'd1', title: 'Season 2027' }],
  text: id => words[id] ?? '',
}
const place = (part: FolioPartId, id: string) => `/${part}#${id}`
const shown = (groups: SwitcherGroup[]) => groups.map(group => [group.label, group.items.map(item => [item.title, item.hint, item.href])])

afterEach(() => window.localStorage.clear())

describe('one Find for all of Folio', () => {
  it('finds pages, lists, to-dos and decks by name first and then by their words, each a link to where it lives', () => {
    expect(shown(findThings(things, 'shed', place))).toEqual([
      ['Pages', [['Shed checklist', 'Garden', '/docs#p1'], ['Garden plan', '“The shed roof waits until February.”', '/docs#p2']]],
      ['To-dos', [['Shed list', 'List', '/tasks#l1'], ['Order tiles for the shed', 'Inbox, Today', '/tasks#t2'], ['Paint the shed', 'Shed list, Done', '/tasks#t1'], ['Call Anna', '“Ask for the key of the shed.”', '/tasks#t0']]],
      ['Slides', [['Season 2027', expect.stringContaining('shed gets a new'), '/slides#d1']]],
    ])
    expect(findThings(things, 'shed', place)[0]!.items[0]!.face).toBe('🌱')
  })

  it('leaves out what lives in a part that does not run here, or in the part that finds it itself', () => {
    expect(shown(findThings(things, 'shed', (part, id) => part === 'docs' ? undefined : place(part, id))).map(([label, items]) => [label, items!.length])).toEqual([['Pages', 0], ['To-dos', 4], ['Slides', 1]])
  })

  it('puts a page with that name first, also when many others say it', () => {
    const many = { pages: [...Array.from({ length: 12 }, (_, n) => page(`p${n}`, `Notes ${n}`)), page('named', 'Zoo shed')], text: () => 'by the shed' }
    expect(findThings(many, 'shed', place)[0]!.items.map(item => item.title).slice(0, 2)).toEqual(['Zoo shed', 'Notes 0'])
  })

  it('shows eight of a kind at most', () => {
    const many = { pages: Array.from({ length: 12 }, (_, n) => page(`p${n}`, `Shed ${n}`)), text: () => '' }
    expect(findThings(many, 'shed', place)[0]!.items).toHaveLength(8)
  })

  it('starts with the pages and decks opened last, and fills up with the others where asked', () => {
    recents('home').touch('p2')
    recents('home').touch('d1')
    expect(recentThings(things, place, 4).map(item => item.title)).toEqual(['Season 2027', 'Garden plan'])
    expect(recentThings(things, place, 4, true).map(item => item.title)).toEqual(['Season 2027', 'Garden plan', 'Shed checklist', 'Made elsewhere'])
  })
})
