import { createClient } from '@hypersona-org/sdk'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ACCESS_TOKEN } from '@/test/sdk/fake-op'
import { Notebook } from '@/notebook'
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
