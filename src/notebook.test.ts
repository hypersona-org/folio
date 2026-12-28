import { createClient } from '@hypersona-org/sdk'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ACCESS_TOKEN } from '@/test/sdk/fake-op'
import type { Item } from '@/notebook'
import { isDone, Notebook } from '@/notebook'
import { BASE, PERSONA, Server, until } from '@/test/server'

describe('a to-do in a new list, both refused', () => {
  let server: Server
  let notebook: Notebook

  async function open(): Promise<Notebook> {
    const client = createClient({ base: BASE, persona: PERSONA, fetch: server.fetch, auth: { token: () => ACCESS_TOKEN } })
    const opened = Notebook.open(client, server.remember, { sync: server.sync })
    await opened.opened
    return opened
  }

  const beans = () => notebook.state.items.filter(each => each.entity.data.name === 'Sow the broad beans')

  beforeEach(async () => {
    server = new Server()
    notebook = await open()
    // The folder of the to-dos is there before the server starts to refuse.
    notebook.add('Basil', undefined)
    await until(() => notebook.state.items[0]?.entity.resource !== undefined, 'a stored to-do')
    server.refuseWrites = 403
    const list = notebook.addList('Garden tasks').container
    notebook.add('Sow the broad beans', list)
    await until(() => beans()[0]?.mark === 'failed', 'the refused to-do')
    server.refuseWrites = undefined
  })

  afterEach(() => notebook.close())

  async function triedAgain() {
    notebook.retry(beans()[0]!)
    await until(() => beans()[0]?.entity.resource !== undefined, 'the stored to-do')
    await until(() => notebook.state.lists[0]?.address !== undefined, 'the stored list')
    expect(notebook.state.lists.map(each => each.title)).toEqual(['Garden tasks'])
    expect(beans()).toHaveLength(1)
    expect(beans()[0]!.mark).toBeUndefined()
    expect(beans()[0]!.fresh).toBe(false)
    expect(beans()[0]!.container).toBe(notebook.state.lists[0]!.container)
    const { address } = notebook.state.lists[0]!
    expect(server.op.storage.resources.get(beans()[0]!.entity.resource!)?.parent).toBe(address)
  }

  it('stores the list and then the to-do on Try again', triedAgain)

  it('stores both on Try again after a reload', async () => {
    notebook.close()
    notebook = await open()
    await until(() => beans()[0]?.mark === 'failed', 'the refused to-do after a reload')
    await triedAgain()
  })
})

describe('a to-do with steps, moved to another list while Hypersona refuses writes', () => {
  let server: Server
  let notebook: Notebook

  async function open(): Promise<Notebook> {
    const client = createClient({ base: BASE, persona: PERSONA, fetch: server.fetch, auth: { token: () => ACCESS_TOKEN } })
    const opened = Notebook.open(client, server.remember, { sync: server.sync })
    await opened.opened
    return opened
  }

  const beans = () => notebook.state.items.filter(each => each.entity.data.name === 'Sow the broad beans')
  const list = () => notebook.state.lists[0]!
  const isStored = (name: string) => () => notebook.state.items.some(each => each.entity.data.name === name && each.entity.resource !== undefined)
  /** Every stored to-do, as its name, the title of its list and the name of the to-do it is a step of. */
  const stored = () => {
    const { resources } = server.op.storage
    const todos = [...resources].flatMap(([address, { kind, body, parent }]) => {
      if (kind !== 'data') return []
      const { name, stepOf } = JSON.parse(body) as { name: string, stepOf?: string }
      return [{ address, name, stepOf, parent }]
    })
    const nameOf = (address: string | undefined) => address === undefined ? '' : todos.find(each => each.address === address)?.name ?? `gone: ${address}`
    return todos.map(({ name, stepOf, parent }) => [name, parent === list().address ? 'Garden tasks' : '', nameOf(stepOf)].join('|')).sort()
  }

  beforeEach(async () => {
    server = new Server()
    notebook = await open()
    notebook.addList('Garden tasks')
    notebook.add('Sow the broad beans', undefined)
    await until(isStored('Sow the broad beans'), 'a stored to-do')
    for (const step of ['Dig', 'Water']) {
      notebook.addStep(beans()[0]!, step)
      await until(isStored(step), 'a stored step')
    }
    await until(() => list()?.address !== undefined, 'a stored list')
  })

  afterEach(() => notebook.close())

  async function triedAgain() {
    server.hold = undefined
    server.refuseWrites = undefined
    notebook.retry(notebook.state.items.find(each => each.mark === 'failed')!)
    await until(() => notebook.state.items.every(each => each.mark === undefined) && stored().length === 3 && stored().every(each => each.includes('Garden tasks')), 'the move')
    expect(stored()).toEqual(['Dig|Garden tasks|Sow the broad beans', 'Sow the broad beans|Garden tasks|', 'Water|Garden tasks|Sow the broad beans'])
    expect(notebook.steps(beans()[0]!).map(step => step.entity.data.name).sort()).toEqual(['Dig', 'Water'])
  }

  it.each([[0, false], [0, true], [1, false], [1, true], [2, false], [2, true]])('is there once after Try again, with %i copies stored first (after a reload: %s)', async (before, reloads) => {
    let made = 0
    server.hold = (_, init) => {
      if (init.method === 'POST' && made++ === before) server.refuseWrites = 403
      return undefined
    }
    notebook.move(beans()[0]!, list().container)
    await until(() => notebook.state.items.some(each => each.mark === 'failed'), 'the refusal')
    if (reloads) {
      await new Promise(resolve => setTimeout(resolve, 400))
      notebook.close()
      notebook = await open()
      await until(() => notebook.state.items.some(each => each.mark === 'failed'), 'the refusal after a reload')
    }
    await triedAgain()
  })
  /** Refuses the move, changes the to-do that is still in the Inbox, and tries again. */
  async function changedBetween(change: (original: Item) => void, reloads: boolean, count: number) {
    server.refuseWrites = 403
    notebook.move(beans()[0]!, list().container)
    await until(() => notebook.state.items.some(each => each.mark === 'failed'), 'the refusal')
    server.refuseWrites = undefined
    change(beans().find(each => each.mark === undefined)!)
    await until(() => notebook.pending() === 0, 'the change in between')
    if (reloads) {
      await new Promise(resolve => setTimeout(resolve, 400))
      notebook.close()
      notebook = await open()
      await until(() => notebook.state.items.some(each => each.mark === 'failed'), 'the refusal after a reload')
    }
    notebook.retry(notebook.state.items.find(each => each.mark === 'failed')!)
    await until(() => stored().length === count && stored().every(each => each.includes('Garden tasks')), 'the move')
    await until(() => notebook.pending() === 0, 'everything stored')
    expect(notebook.state.items).toHaveLength(count)
    expect(notebook.state.items.every(each => each.mark === undefined)).toBe(true)
  }
  const step = (name: string) => notebook.steps(beans()[0]!).find(each => each.entity.data.name === name)!

  it.each([false, true])('takes a step along that was added after the refusal (after a reload: %s)', async (reloads) => {
    await changedBetween(original => notebook.addStep(original, 'Cover'), reloads, 4)
    expect(stored()).toEqual(['Cover|Garden tasks|Sow the broad beans', 'Dig|Garden tasks|Sow the broad beans', 'Sow the broad beans|Garden tasks|', 'Water|Garden tasks|Sow the broad beans'])
    expect(notebook.steps(beans()[0]!).map(each => each.entity.data.name).sort()).toEqual(['Cover', 'Dig', 'Water'])
  })

  it.each([false, true])('takes a step along as it was ticked off after the refusal (after a reload: %s)', async (reloads) => {
    await changedBetween(original => notebook.setDone(notebook.steps(original).find(each => each.entity.data.name === 'Dig')!, true), reloads, 3)
    expect(stored()).toEqual(['Dig|Garden tasks|Sow the broad beans', 'Sow the broad beans|Garden tasks|', 'Water|Garden tasks|Sow the broad beans'])
    expect([isDone(step('Dig')), isDone(step('Water'))]).toEqual([true, false])
  })

  it.each([false, true])('moves the to-do as it was changed after the refusal (after a reload: %s)', async (reloads) => {
    await changedBetween(original => notebook.change(original, { description: 'Two rows', starred: true }), reloads, 3)
    expect(beans()).toHaveLength(1)
    expect(beans()[0]!.entity.data).toMatchObject({ description: 'Two rows', starred: true })
    expect(notebook.steps(beans()[0]!)).toHaveLength(2)
  })
})
