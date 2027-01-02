import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Holder } from './held'
import { HeldDeletes, rowNamed, UNDO_FOR } from './held'

const KEY = 'folio-test-held'

/** A part of Folio with these things: what it shows, and what is stored. */
function part(...stored: string[]) {
  const things = new Set(stored)
  const hidden = new Set<string>()
  const renamed = new Map<string, string>()
  const holder: Holder = {
    hide: name => void hidden.add(name),
    show: name => void hidden.delete(name),
    remove: vi.fn((name: string) => void things.delete(renamed.get(name) ?? name)),
    nameNow: name => renamed.get(name) ?? name,
  }
  return { holder, things, renamed, shown: () => [...things].filter(name => !hidden.has(name)), held: new HeldDeletes(KEY, holder) }
}
const noted = () => window.localStorage.getItem(KEY)

describe('HeldDeletes', () => {
  beforeEach(() => {
    window.localStorage.clear()
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('hides the thing at once and deletes it when the time for Undo is over', () => {
    const { held, holder, things, shown } = part('a', 'b')
    held.hold('a')
    expect(shown()).toEqual(['b'])
    vi.advanceTimersByTime(UNDO_FOR - 1)
    expect(things.has('a')).toBe(true)
    expect(held.waiting).toBe(true)
    vi.advanceTimersByTime(1)
    expect(things.has('a')).toBe(false)
    expect(held.waiting).toBe(false)
    expect(held.undo()).toBe(false)
    // The note stays until the device surely has the delete.
    expect(noted()).not.toBeNull()
    vi.advanceTimersByTime(2000)
    expect(noted()).toBeNull()
    expect(holder.remove).toHaveBeenCalledTimes(1)
  })

  it('deletes nothing after Undo', async () => {
    const { held, holder, shown } = part('a')
    held.hold('a')
    expect(held.undo()).toBe(true)
    expect(shown()).toEqual(['a'])
    expect(noted()).toBeNull()
    vi.advanceTimersByTime(60_000)
    expect(holder.remove).not.toHaveBeenCalled()
  })

  it('deletes the one before when another is deleted', () => {
    const { held, things } = part('a', 'b')
    held.hold('a')
    held.hold('b')
    expect([...things]).toEqual(['b'])
    held.undo()
    vi.advanceTimersByTime(60_000)
    expect([...things]).toEqual(['b'])
  })

  it('deletes on the next visit what was held when the tab closed, and hides it until then', async () => {
    part('a').held.hold('a')
    vi.clearAllTimers()
    const next = part('a', 'b')
    let ready!: () => void
    const resumed = next.held.resume(new Promise<void>(resolve => ready = resolve))
    expect(next.shown()).toEqual(['b'])
    vi.advanceTimersByTime(60_000)
    expect(next.things.has('a')).toBe(true)
    ready()
    await resumed
    vi.advanceTimersByTime(0)
    expect(next.things.has('a')).toBe(false)
    vi.advanceTimersByTime(2000)
    expect(noted()).toBeNull()
  })

  it('leaves what went along when it no longer stands in the deleted thing, now and on the next visit', async () => {
    const out = new Set<string>()
    const here = (...stored: string[]) => {
      const made = part(...stored)
      made.holder.goesWith = (name, deleted) => deleted === 'plan' && !out.has(name)
      return made
    }
    const one = here('plan', 'beds', 'seeds')
    one.held.hold('plan', 'beds', 'seeds')
    out.add('beds')
    expect(one.held.commit()).toEqual(['plan', 'seeds'])
    expect(one.shown()).toEqual(['beds'])
    vi.advanceTimersByTime(2000)
    expect(noted()).toBeNull()
    expect(one.held.commit()).toEqual([])

    out.clear()
    const closed = here('plan', 'beds', 'seeds').held
    closed.hold('plan', 'beds', 'seeds')
    expect(closed.due).toBe(Date.now() + UNDO_FOR + 2000)
    vi.clearAllTimers()
    out.add('seeds')
    const next = here('plan', 'beds', 'seeds')
    await next.held.resume(Promise.resolve())
    expect(next.shown()).toEqual([])
    vi.advanceTimersByTime(60_000)
    expect(next.shown()).toEqual(['seeds'])
    expect([...next.things]).toEqual(['seeds'])
    expect(noted()).toBeNull()
  })

  it('leaves a thing alone that another tab holds and brings back', async () => {
    const one = part('a')
    one.held.hold('a')
    const two = part('a')
    await two.held.resume(Promise.resolve())
    expect(two.shown()).toEqual([])
    one.held.undo()
    vi.advanceTimersByTime(60_000)
    expect(two.shown()).toEqual(['a'])
    expect(two.holder.remove).not.toHaveBeenCalled()
  })

  it('keeps the note when the next visit cannot read the things', async () => {
    part('a').held.hold('a')
    vi.clearAllTimers()
    const next = part('a')
    await next.held.resume(Promise.reject(new Error('offline')))
    vi.advanceTimersByTime(60_000)
    expect(next.holder.remove).not.toHaveBeenCalled()
    expect(noted()).not.toBeNull()
  })

  it('notes a thing under the address it got meanwhile', () => {
    const { held, renamed, things } = part('https://example.test/r/1')
    held.hold('new-1')
    renamed.set('new-1', 'https://example.test/r/1')
    held.commit()
    expect(things.size).toBe(0)
    expect(Object.keys(JSON.parse(noted()!) as object)).toEqual(['https://example.test/r/1'])
  })

  it('deletes what is held when the part closes, and starts nothing after that', async () => {
    const { held, things } = part('a')
    held.hold('a')
    held.close()
    expect(things.size).toBe(0)
    const later = part('a')
    const resumed = later.held.resume(Promise.resolve())
    later.held.close()
    await resumed
    vi.advanceTimersByTime(60_000)
    expect(later.holder.remove).not.toHaveBeenCalled()
  })

  it('finishes everything that waits before a disconnect, once each, and drops the notes when Hypersona has it', async () => {
    part('a').held.hold('a')
    vi.clearAllTimers()
    const { held, holder, things } = part('a', 'b', 'c')
    await held.resume(Promise.resolve())
    held.hold('b')
    expect(held.owes).toBe(true)
    expect(await held.finish(Promise.resolve())).toBe(true)
    expect(await held.finish(Promise.resolve())).toBe(true)
    expect([...things]).toEqual(['c'])
    expect(holder.remove).toHaveBeenCalledTimes(2)
    held.done()
    expect(held.owes).toBe(false)
    vi.advanceTimersByTime(60_000)
    expect(holder.remove).toHaveBeenCalledTimes(2)
  })

  it('leaves what another tab can still bring back, unless the person disconnects', async () => {
    part('a').held.hold('a')
    const { held, things } = part('a')
    expect(held.due).toBeGreaterThan(Date.now() + UNDO_FOR)
    await held.finish(Promise.resolve(), false)
    expect(things.has('a')).toBe(true)
    expect(await held.finish(Promise.reject(new Error('offline')))).toBe(false)
    expect(things.has('a')).toBe(true)
    await held.finish(Promise.resolve())
    expect(things.has('a')).toBe(false)
  })

  it('forgets what was held on a disconnect', () => {
    const { held, holder } = part('a')
    held.hold('a')
    held.forget()
    vi.advanceTimersByTime(60_000)
    expect(holder.remove).not.toHaveBeenCalled()
    expect(noted()).toBeNull()
  })

  it('works without local storage', () => {
    const { holder, things } = part('a')
    const held = new HeldDeletes(KEY, holder, () => {
      throw new Error('blocked')
    })
    held.hold('a')
    vi.advanceTimersByTime(UNDO_FOR)
    expect(things.size).toBe(0)
  })
})

it('finds a row by its key, and by its address while the SDK still keeps it under the key it was made with', () => {
  const made = { key: 'urn:uuid:1', resource: 'https://example.test/r/1' }
  const rows = { get: (key: string) => [made].find(row => row.key === key), toArray: [made] }
  const synced = { rows, currentKey: (key: string) => key }
  expect(rowNamed(synced, 'urn:uuid:1')).toBe(made)
  expect(rowNamed(synced, 'https://example.test/r/1')).toBe(made)
  expect(rowNamed(synced, 'https://example.test/r/2')).toBeUndefined()
})
