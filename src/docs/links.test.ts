import { describe, expect, it } from 'vitest'
import { INBOX, dueTag, linkedLists, sortMentions, toggled, withDeck } from './links'

const todos = [
  { id: 't1', name: 'Order seed potatoes', done: false, list: 'garden' },
  { id: 't2', name: 'Plant the garlic', done: false, list: 'garden' },
  { id: 't3', name: 'Call the plumber', done: false },
]
const decks = [{ id: 'd1', title: 'Allotment season 2027' }, { id: 'd2', title: 'Budget' }]

describe('what a page links to', () => {
  it('sorts mentions into people, to-dos, one deck and what Folio cannot read', () => {
    const sorted = sortMentions(['p1', 't1', 'd1', 'gone', 't1', 'd2'], { people: new Set(['p1']), todos, decks })
    expect(sorted.people).toEqual(['p1'])
    expect(sorted.todos.map(t => t.id)).toEqual(['t1'])
    expect(sorted.deck?.id).toBe('d1')
    expect(sorted.unknown).toEqual(['gone'])
  })

  it('counts linked to-dos per list, with to-dos in no list in the Inbox', () => {
    expect(linkedLists(todos, [{ container: 'garden', title: 'Garden tasks' }])).toEqual([
      { container: 'garden', title: 'Garden tasks', count: 2 },
      { title: INBOX, count: 1 },
    ])
  })

  it('links and unlinks a to-do without touching other mentions', () => {
    expect(toggled(['p1', 'd1'], 't1', true)).toEqual(['p1', 'd1', 't1'])
    expect(toggled(['p1', 't1', 'd1'], 't1', false)).toEqual(['p1', 'd1'])
    expect(toggled(['t1'], 't1', true)).toEqual(['t1'])
  })

  it('keeps one deck: linking another replaces it, undefined unlinks it', () => {
    expect(withDeck(['p1', 'd1'], decks, 'd2')).toEqual(['p1', 'd2'])
    expect(withDeck(['p1', 'd1'], decks, undefined)).toEqual(['p1'])
  })

  it('tags a due date as in the frame: soon in orange, later in blue', () => {
    const now = new Date(2026, 10, 20, 9)
    expect(dueTag(new Date(2026, 10, 26).toISOString(), now)).toEqual({ label: 'Thu 26 Nov', tone: 'later' })
    expect(dueTag(new Date(2026, 10, 22).toISOString(), now)).toEqual({ label: 'Sun 22 Nov', tone: 'soon' })
    expect(dueTag(new Date(2026, 10, 21).toISOString(), now)).toEqual({ label: 'Tomorrow', tone: 'soon' })
    expect(dueTag(new Date(2026, 10, 18).toISOString(), now).tone).toBe('soon')
  })
})
