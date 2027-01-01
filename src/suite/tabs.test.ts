import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Tabs } from './tabs'
import type { Unsent } from './unsent'

// FIXTURE: the locks of a browser, as far as Tabs asks for them. The browser tests have the real ones.
const held = new Map<string, Promise<unknown>>()
const locks = {
  request: async (name: string, run: () => Promise<void>) => {
    const done = run()
    held.set(name, done)
    await done
    held.delete(name)
  },
  query: async () => ({ held: [...held.keys(), 'of something else'].map(name => ({ name })) }),
}
const open: Tabs[] = []
const tab = (send: () => Promise<Unsent[]> = async () => []) => {
  const made = new Tabs(send)
  open.push(made)
  return made
}
const change = (name: string): Unsent => ({ kind: 'todo', part: 'tasks', name, what: 'Done', refused: false, persona: 'persona-1', id: name })

beforeEach(() => {
  held.clear()
  vi.stubGlobal('navigator', { locks })
})
afterEach(() => {
  open.splice(0).forEach(each => each.close())
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('is alone', async () => {
  expect(await tab().ask(1000)).toEqual({ unsent: [], silent: 0 })
})

it('hears what the other tabs could not send, after they tried', async () => {
  const one = tab(() => Promise.reject(new Error('the asking tab is not asked')))
  const sent = vi.fn(async () => [change('Buy bread')])
  tab(sent)
  tab(async () => [change('Water the plants')])
  const { unsent, silent } = await one.ask(1000)
  expect(unsent.map(each => each.name).sort()).toEqual(['Buy bread', 'Water the plants'])
  expect(silent).toBe(0)
  expect(sent).toHaveBeenCalledOnce()
})

it('counts a tab that does not answer in time, and none that was closed', async () => {
  const one = tab()
  tab(() => new Promise(() => undefined))
  tab(async () => [change('Buy bread')])
  tab().close()
  await Promise.resolve()
  expect(await one.ask(100)).toEqual({ unsent: [change('Buy bread')], silent: 1 })
})

it('takes a tab that cannot look for what it has as one that does not answer', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  const one = tab()
  tab(() => Promise.reject(new Error('broken')))
  expect(await one.ask(100)).toEqual({ unsent: [], silent: 1 })
})

it('asks nobody in a browser without locks', async () => {
  vi.stubGlobal('navigator', { locks: null })
  tab(async () => [change('Buy bread')])
  expect(await tab().ask(1000)).toEqual({ unsent: [], silent: 0 })
})
