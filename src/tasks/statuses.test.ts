import { createClient } from '@hypersona-org/sdk'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ACCESS_TOKEN } from '@/test/sdk/fake-op'
import { Notebook } from '@/notebook'
import { BASE, PERSONA, Server, until } from '@/test/server'
import type { BoardStatus } from './statuses'
import { defaults, groupOf, patchFor, statusOf } from './statuses'

describe('where a to-do stands', () => {
  it('reads a to-do without a group by its done flag, and lets the done flag win a disagreement', () => {
    expect(groupOf({ actionStatus: 'PotentialActionStatus' })).toBe('PotentialActionStatus')
    expect(groupOf({ actionStatus: 'CompletedActionStatus' })).toBe('CompletedActionStatus')
    expect(groupOf({ actionStatus: 'PotentialActionStatus', statusGroup: 'WaitingActionStatus' })).toBe('WaitingActionStatus')
    expect(groupOf({ actionStatus: 'CompletedActionStatus', statusGroup: 'ActiveActionStatus' })).toBe('CompletedActionStatus')
    expect(groupOf({ actionStatus: 'PotentialActionStatus', statusGroup: 'CompletedActionStatus' })).toBe('PotentialActionStatus')
  })

  it('shows a to-do in its linked status only when that status is in its group', () => {
    const planted: BoardStatus = { key: 'k', resource: `${BASE}/planted`, name: 'Planted', group: 'ActiveActionStatus', position: 1, stored: true }
    const statuses = [...defaults(), planted]
    expect(statusOf({ actionStatus: 'PotentialActionStatus', statusGroup: 'ActiveActionStatus', status: planted.resource }, statuses)).toBe(planted)
    expect(statusOf({ actionStatus: 'CompletedActionStatus', statusGroup: 'ActiveActionStatus', status: planted.resource }, statuses)?.name).toBe('Done')
    expect(statusOf({ actionStatus: 'PotentialActionStatus', statusGroup: 'ActiveActionStatus', status: `${BASE}/gone` }, statuses)?.name).toBe('In progress')
  })

  it('keeps the time a to-do was done when it moves between two Done statuses', () => {
    const done = defaults()[3]!
    expect(patchFor(done, { actionStatus: 'CompletedActionStatus', endTime: '2026-11-19T10:00:00Z' }).endTime).toBe('2026-11-19T10:00:00Z')
    expect(patchFor(defaults()[1]!, { actionStatus: 'CompletedActionStatus', endTime: '2026-11-19T10:00:00Z' })).toEqual({
      status: undefined, statusGroup: 'ActiveActionStatus', actionStatus: 'PotentialActionStatus', endTime: undefined,
    })
  })
})

describe('a list’s statuses', () => {
  let server: Server
  let notebook: Notebook

  beforeEach(async () => {
    server = new Server()
    const client = createClient({ base: BASE, persona: PERSONA, fetch: server.fetch, auth: { token: () => ACCESS_TOKEN } })
    notebook = Notebook.open(client, server.remember, { sync: server.sync })
    await notebook.opened
    await until(() => notebook.state.statusesState === 'ready', 'the statuses')
  })

  afterEach(() => notebook.close())

  async function garden(): Promise<string> {
    const list = notebook.addList('Garden tasks').container
    await until(() => notebook.canEditStatuses(list), 'the stored list')
    return list
  }

  const names = (list: string) => notebook.statusesOf(list).map(each => `${each.group.replace('ActionStatus', '')}:${each.name}`)

  it('stores the four defaults the first time one of them changes', async () => {
    const list = await garden()
    expect(notebook.statusesOf(list).every(each => !each.stored)).toBe(true)
    notebook.updateStatus(list, notebook.statusesOf(list)[0]!, { name: 'To sow' })
    expect(names(list)).toEqual(['Potential:To sow', 'Active:In progress', 'Waiting:Waiting', 'Completed:Done'])
    expect(notebook.statusesOf(list).every(each => each.stored)).toBe(true)
    const stored = () => [...server.op.storage.resources.values()].map(each => String(each.body)).filter(body => body.includes('"Status"'))
    await until(() => stored().length === 4 && stored().some(body => body.includes('"To sow"')), 'the renamed status stored')
    await new Promise(resolve => setTimeout(resolve, 100))
    expect(names(list)[0]).toBe('Potential:To sow')
  })

  it('moves a status within its group, and keeps the last status of a group in place', async () => {
    const list = await garden()
    notebook.addStatus(list, 'ActiveActionStatus', 'Sowing')
    notebook.addStatus(list, 'ActiveActionStatus', 'Planted')
    expect(names(list)).toEqual(['Potential:Not started', 'Active:In progress', 'Active:Sowing', 'Active:Planted', 'Waiting:Waiting', 'Completed:Done'])
    const planted = notebook.statusesOf(list).find(each => each.name === 'Planted')!
    notebook.moveStatus(list, planted, -1)
    notebook.placeStatus(list, notebook.statusesOf(list).find(each => each.name === 'In progress')!, 2)
    expect(names(list)).toEqual(['Potential:Not started', 'Active:Planted', 'Active:Sowing', 'Active:In progress', 'Waiting:Waiting', 'Completed:Done'])
    const waiting = notebook.statusesOf(list).find(each => each.name === 'Waiting')!
    notebook.regroupStatus(list, waiting, 'ActiveActionStatus')
    notebook.removeStatus(list, waiting)
    expect(names(list)).toContain('Waiting:Waiting')
  })

  it('takes a status’s to-dos with it to another group', async () => {
    const list = await garden()
    const planted = notebook.addStatus(list, 'ActiveActionStatus', 'Planted')
    const garlic = notebook.add('Garlic in bed 2', list)
    notebook.setStatus(garlic, planted)
    notebook.regroupStatus(list, planted, 'CompletedActionStatus')
    const after = notebook.state.items.find(each => each.key === garlic.key)!
    expect(after.entity.data.statusGroup).toBe('CompletedActionStatus')
    expect(after.entity.data.actionStatus).toBe('CompletedActionStatus')
    expect(statusOf(after.entity.data, notebook.statusesOf(list))?.name).toBe('Planted')
  })

  it('moves the to-dos of a deleted status to the first other status of its group', async () => {
    const list = await garden()
    const sowing = notebook.addStatus(list, 'ActiveActionStatus', 'Sowing')
    const beans = notebook.add('Sow the broad beans', list)
    notebook.setStatus(beans, sowing)
    expect(notebook.inStatus(list, sowing).map(each => each.entity.data.name)).toEqual(['Sow the broad beans'])
    notebook.removeStatus(list, sowing)
    const after = notebook.state.items.find(each => each.key === beans.key)!
    expect(statusOf(after.entity.data, notebook.statusesOf(list))?.name).toBe('In progress')
    expect(after.entity.data.statusGroup).toBe('ActiveActionStatus')
    expect(names(list)).not.toContain('Active:Sowing')
  })

  it('goes on when a to-do in the status was refused', async () => {
    const list = await garden()
    let release = () => {}
    const held = new Promise<void>(resolve => release = resolve)
    const aboutStatus = (init: RequestInit) => (new Headers(init.headers).get('Link') ?? '').includes('#Status')
    server.hold = (_url, init) => init.method === 'POST' && aboutStatus(init) ? held : undefined
    const sowing = notebook.addStatus(list, 'ActiveActionStatus', 'Sowing')
    server.refuseWrites = 403
    const beans = notebook.add('Sow the broad beans', list, { status: sowing.key, statusGroup: 'ActiveActionStatus' })
    const now = () => notebook.state.items.find(each => each.key === beans.key)
    await until(() => now()?.mark === 'failed', 'the refused to-do')
    server.refuseWrites = undefined
    // The status is stored while the to-do that links to it is not: the link waits.
    release()
    const stored = () => notebook.statusesOf(list).find(each => each.name === 'Sowing')
    await until(() => stored()?.resource !== undefined, 'the stored status')
    expect(now()?.mark).toBe('failed')

    notebook.retry(now()!)
    await until(() => now()?.entity.resource !== undefined && now()?.entity.data.status === stored()!.resource, 'the to-do, linked to the stored status')

    server.refuseWrites = 403
    const garlic = notebook.add('Garlic in bed 2', list, { status: stored()!.resource!, statusGroup: 'ActiveActionStatus' })
    await until(() => notebook.state.items.find(each => each.key === garlic.key)?.mark === 'failed', 'the second refused to-do')
    server.refuseWrites = undefined
    notebook.removeStatus(list, stored()!)
    expect(names(list)).not.toContain('Active:Sowing')
    expect(statusOf(now()!.entity.data, notebook.statusesOf(list))?.name).toBe('In progress')
    expect(notebook.state.items.find(each => each.key === garlic.key)?.mark).toBe('failed')
  })

  it('ticks a to-do off into the first Done status of its list', async () => {
    const list = await garden()
    notebook.addStatus(list, 'CompletedActionStatus', 'Harvested')
    notebook.moveStatus(list, notebook.statusesOf(list).find(each => each.name === 'Harvested')!, -1)
    const beans = notebook.add('Pick the beans', list)
    notebook.setDone(beans, true)
    const after = notebook.state.items.find(each => each.key === beans.key)!
    expect(statusOf(after.entity.data, notebook.statusesOf(list))?.name).toBe('Harvested')
    expect(after.entity.data.actionStatus).toBe('CompletedActionStatus')
    expect(after.entity.data.endTime).toBeDefined()
  })

  it('drops the status link when a to-do moves to another list, and keeps its group', async () => {
    const list = await garden()
    const sowing = notebook.addStatus(list, 'ActiveActionStatus', 'Sowing')
    const beans = notebook.add('Sow the broad beans', list)
    notebook.setStatus(beans, sowing)
    const moved = notebook.move(notebook.state.items.find(each => each.key === beans.key)!, undefined)
    expect(moved.entity.data.status).toBeUndefined()
    expect(moved.entity.data.statusGroup).toBe('ActiveActionStatus')
  })
})
