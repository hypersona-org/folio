import type { Todo, TodoStatusGroup } from '@/generated/todo'

/**
 * A list's own statuses (todo 1.3.0, THU-511, Figma v55). Each status sits in one of four fixed groups, which agents
 * and other apps read. The columns of the board follow the statuses, group by group, lowest position first.
 */
export type Group = TodoStatusGroup

export const GROUPS: readonly { id: Group, name: string }[] = [
  { id: 'PotentialActionStatus', name: 'Not started' },
  { id: 'ActiveActionStatus', name: 'In progress' },
  { id: 'WaitingActionStatus', name: 'Waiting' },
  { id: 'CompletedActionStatus', name: 'Done' },
]

/** The eight colours of the status menu, as stored (a CSS hex colour) and as the screen names their tone. */
export const COLORS: readonly { tone: Tone, hex: string, name: string }[] = [
  { tone: 'grey', hex: '#787774', name: 'Grey' },
  { tone: 'red', hex: '#d44c47', name: 'Red' },
  { tone: 'orange', hex: '#c4650a', name: 'Orange' },
  { tone: 'yellow', hex: '#b58a00', name: 'Yellow' },
  { tone: 'green', hex: '#0f7b6c', name: 'Green' },
  { tone: 'blue', hex: '#0b6e99', name: 'Blue' },
  { tone: 'purple', hex: '#6940a5', name: 'Purple' },
  { tone: 'pink', hex: '#ad1a72', name: 'Pink' },
]

export type Tone = 'grey' | 'red' | 'orange' | 'yellow' | 'green' | 'blue' | 'purple' | 'pink'

/** One status as the board shows it. A default status is not stored until the person changes the list's statuses. */
export interface BoardStatus {
  /** The row's key, or `default:<group>` for a default status. */
  key: string
  /** The stored document, once the server has it. A to-do links to this address. */
  resource?: string
  name: string
  group: Group
  position: number
  color?: string
  stored: boolean
}

/** What a list starts with: one status per group, as the four columns of the approved board (v43). */
export const DEFAULTS: readonly { name: string, group: Group, tone: Tone }[] = [
  { name: 'Not started', group: 'PotentialActionStatus', tone: 'red' },
  { name: 'In progress', group: 'ActiveActionStatus', tone: 'blue' },
  { name: 'Waiting', group: 'WaitingActionStatus', tone: 'yellow' },
  { name: 'Done', group: 'CompletedActionStatus', tone: 'green' },
]

export function defaults(): BoardStatus[] {
  return DEFAULTS.map((each, index) => ({
    key: `default:${each.group}`,
    name: each.name,
    group: each.group,
    position: index,
    color: hexOf(each.tone),
    stored: false,
  }))
}

export function hexOf(tone: Tone): string {
  return COLORS.find(each => each.tone === tone)!.hex
}

/** The tone of a stored colour. A colour this app does not offer shows grey. */
export function toneOf(color: string | undefined): Tone {
  const hex = color?.trim().toLowerCase()
  return COLORS.find(each => each.hex === hex)?.tone ?? 'grey'
}

export function groupName(group: Group): string {
  return GROUPS.find(each => each.id === group)!.name
}

const RANK = new Map(GROUPS.map((each, index) => [each.id, index]))

/** Group by group, lowest position first; the name breaks a tie, so two devices show the same order. */
export function ordered(statuses: readonly BoardStatus[]): BoardStatus[] {
  return [...statuses].sort((left, right) => (RANK.get(left.group)! - RANK.get(right.group)!)
    || (left.position - right.position)
    || left.name.localeCompare(right.name))
}

/**
 * Where a to-do stands. A to-do written as 1.2.0, or by an app that only knows done or not, has no group: it is
 * Not started or Done after its actionStatus. A group that disagrees with actionStatus loses to actionStatus, because
 * that is what every version reads.
 */
export function groupOf(todo: Pick<Todo, 'actionStatus' | 'statusGroup'>): Group {
  const done = todo.actionStatus === 'CompletedActionStatus'
  if (todo.statusGroup === undefined) return done ? 'CompletedActionStatus' : 'PotentialActionStatus'
  if (done !== (todo.statusGroup === 'CompletedActionStatus')) return done ? 'CompletedActionStatus' : 'PotentialActionStatus'
  return todo.statusGroup
}

/**
 * The status a to-do shows in: the status it links to when that is one of the list's statuses and in its group, else
 * the first status of its group.
 */
export function statusOf(todo: Pick<Todo, 'actionStatus' | 'statusGroup' | 'status'>, statuses: readonly BoardStatus[]): BoardStatus | undefined {
  const group = groupOf(todo)
  const linked = todo.status === undefined ? undefined : statuses.find(each => each.resource === todo.status || each.key === todo.status)
  if (linked !== undefined && linked.group === group) return linked
  return ordered(statuses).find(each => each.group === group)
}

/**
 * What a to-do gets when it takes a status: the link, the group, and done or not for apps that read only that. A status
 * the server does not have yet is linked by its key until it is stored; a default status is not linked at all.
 */
export function patchFor(status: BoardStatus, todo: Pick<Todo, 'actionStatus' | 'endTime'>): Partial<Record<keyof Todo, Todo[keyof Todo] | undefined>> {
  const done = status.group === 'CompletedActionStatus'
  const wasDone = todo.actionStatus === 'CompletedActionStatus'
  return {
    status: status.stored ? (status.resource ?? status.key) : undefined,
    statusGroup: status.group,
    actionStatus: done ? 'CompletedActionStatus' : 'PotentialActionStatus',
    endTime: done ? (wasDone ? todo.endTime : new Date().toISOString()) : undefined,
  }
}

/** True when the status is the only one of its group, so it cannot be deleted or moved to another group. */
export function lastOfGroup(status: BoardStatus, statuses: readonly BoardStatus[]): boolean {
  return statuses.filter(each => each.group === status.group).length === 1
}

/** The status a deleted status's to-dos move to: the first other status of the same group. */
export function heirOf(status: BoardStatus, statuses: readonly BoardStatus[]): BoardStatus | undefined {
  return ordered(statuses).find(each => each.group === status.group && each.key !== status.key)
}
