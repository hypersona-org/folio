/**
 * A delete that waits as long as its note with Undo shows (THU-1436). Until then nothing is sent, so Undo only has to
 * show the thing again: its address, its sharing and what links to it are as they were.
 *
 * A tab that is closed ends the wait. The device then has no time left to keep the delete, so what is held is also
 * noted in the browser's local storage, and the next visit deletes it, in whatever part of Folio that is (`owed.ts`).
 */
export const UNDO_FOR = 6000
/** How long the device may need to keep a change, in ms: well over what it took in a browser, some 200. */
const KEPT_AFTER = 2000

/**
 * The row a held name stands for. A thing made a moment ago has its address before the SDK keeps it under that address,
 * so the key alone does not find it.
 */
export function rowNamed<R extends { key: string, resource?: string }>(synced: { rows: { get: (key: string) => R | undefined, toArray: R[] }, currentKey: (key: string) => string }, name: string): R | undefined {
  return synced.rows.get(synced.currentKey(name)) ?? synced.rows.toArray.find(row => row.resource === name)
}

/** Where the browser keeps the deletes one part holds for one persona. Folio takes them all away on a disconnect. */
export const heldKey = (part: 'tasks' | 'docs' | 'slides', persona: string) => `folio-${part}-held:${persona}`

/** What waits to be deleted in one part, so another part leaves it out of what it shows too. */
export function heldNames(key: string, storage: () => Storage = () => globalThis.localStorage): string[] {
  try {
    return Object.keys(JSON.parse(storage().getItem(key) ?? '{}') as Record<string, Note>)
  }
  catch {
    return []
  }
}

export interface Holder {
  /** Leaves the thing out of what is shown, or shows it again. */
  hide: (name: string) => void
  show: (name: string) => void
  /** Deletes the thing, when it is still there. */
  remove: (name: string) => void
  /** What the thing is called now: one made a moment ago gets its address once the server has it. */
  nameNow: (name: string) => string
  /** Whether a thing that went along still stands in the thing that was deleted: another device can have taken it out. */
  goesWith?: (name: string, deleted: string) => boolean
}

/** When the time for Undo is over, and for what went along the name of the thing it went with. */
type Note = number | [until: number, deleted: string]
const untilOf = (note: Note) => typeof note === 'number' ? note : note[0]

export class HeldDeletes {
  private held?: { names: string[], timer: ReturnType<typeof setTimeout> }
  private readonly timers = new Set<ReturnType<typeof setTimeout>>()
  /** Deleted here, while the note is still there. */
  private readonly sent = new Set<string>()
  private closed = false

  private readonly key: string
  private readonly holder: Holder
  private readonly storage: () => Storage

  constructor(key: string, holder: Holder, storage: () => Storage = () => globalThis.localStorage) {
    this.key = key
    this.holder = holder
    this.storage = storage
  }

  /** True while something can be undone. */
  get waiting(): boolean {
    return this.held !== undefined
  }

  /** True while a delete may not be sent yet: one held here, or one that was noted before. */
  get owes(): boolean {
    return this.waiting || Object.keys(this.notes()).length > 0
  }

  /** When the first noted delete can be finished: no tab offers Undo for it any more. Undefined when there is none. */
  get due(): number | undefined {
    const all = Object.values(this.notes()).map(untilOf)
    return all.length === 0 ? undefined : Math.min(...all) + KEPT_AFTER
  }

  /** Takes the thing, and what goes with it, away at once and deletes it when the time for Undo is over. One delete waits at a time. */
  hold(name: string, ...along: string[]): void {
    this.commit()
    const names = [name, ...along]
    names.forEach(each => this.holder.hide(each))
    const until = Date.now() + UNDO_FOR
    this.note({ ...this.notes(), [name]: until, ...Object.fromEntries(along.map(each => [each, [until, name] satisfies Note])) })
    this.held = { names, timer: setTimeout(() => this.commit(), UNDO_FOR) }
  }

  /** Shows the thing again. False when it is too late. */
  undo(): boolean {
    if (this.held === undefined) return false
    const { names, timer } = this.held
    clearTimeout(timer)
    this.held = undefined
    for (const name of names) {
      this.drop(name)
      this.holder.show(name)
    }
    return true
  }

  /** Deletes what is held now: the note went, or the tab goes. Answers the names of what was deleted. */
  commit(): string[] {
    if (this.held === undefined) return []
    const { names, timer } = this.held
    clearTimeout(timer)
    this.held = undefined
    const [deleted, ...along] = names
    const gone = [deleted!, ...along.filter(name => this.goes(name, deleted!))]
    for (const name of names) {
      if (!gone.includes(name)) {
        this.leave(name)
        continue
      }
      const now = this.holder.nameNow(name)
      if (now !== name) {
        const { [name]: note, ...rest } = this.notes()
        this.note({ ...rest, [now]: note ?? Date.now() })
      }
      this.remove(name, now)
    }
    return gone
  }

  /**
   * Deletes what an earlier visit still held, once the things are `ready` to be deleted. Another tab may hold it now and
   * offer Undo, so it waits until that is over, and deletes nothing that was brought back.
   */
  async resume(ready: Promise<unknown>): Promise<void> {
    const left = Object.entries(this.notes())
    for (const [name] of left) this.holder.hide(name)
    if (left.length === 0 || !await ready.then(() => true, () => false) || this.closed) return
    for (const [name, note] of left) {
      this.later(() => {
        if (this.sent.has(name)) return
        if (name in this.notes()) this.settle(name, note)
        else this.holder.show(name)
      }, Math.max(0, untilOf(note) + KEPT_AFTER - Date.now()))
    }
  }

  /**
   * Deletes everything that still waits, once the things are `ready` to be deleted: the person disconnects. Without
   * `all` only what no tab offers Undo for any more. False when the things could not be read.
   */
  async finish(ready: Promise<unknown>, all = true): Promise<boolean> {
    if (all) this.commit()
    if (!await ready.then(() => true, () => false) || this.closed) return false
    for (const [name, note] of Object.entries(this.notes())) {
      if (!this.sent.has(name) && (all || untilOf(note) + KEPT_AFTER <= Date.now())) this.settle(name, note)
    }
    return true
  }

  /** Hypersona has every delete that was sent, so nothing has to be done again. */
  done(): void {
    for (const name of [...this.sent]) this.drop(name)
  }

  /** Deletes what is held now and stops: another part of Folio opens. What an earlier visit held stays noted. */
  close(): void {
    this.commit()
    this.closed = true
    this.timers.forEach(timer => clearTimeout(timer))
    this.timers.clear()
  }

  /** Stops, and removes the notes: the person disconnected. */
  forget(): void {
    clearTimeout(this.held?.timer)
    this.held = undefined
    this.close()
    this.note({})
  }

  /** Deletes what an earlier visit noted, or leaves it when it no longer stands in what was deleted. */
  private settle(name: string, note: Note): void {
    if (typeof note === 'number' || this.goes(name, note[1])) this.remove(name, name)
    else this.leave(name)
  }

  private goes(name: string, deleted: string): boolean {
    return this.holder.goesWith?.(name, deleted) ?? true
  }

  private leave(name: string): void {
    this.drop(name)
    this.holder.show(name)
  }

  private remove(name: string, noted: string): void {
    this.sent.add(noted)
    // Shown again right after: a delete Hypersona refuses brings the thing back, and then it has to be seen.
    try {
      this.holder.remove(name)
    }
    finally {
      this.holder.show(name)
      this.later(() => this.drop(noted), KEPT_AFTER)
    }
  }

  private later(run: () => void, ms: number): void {
    const timer = setTimeout(() => {
      this.timers.delete(timer)
      run()
    }, ms)
    this.timers.add(timer)
  }

  private drop(name: string): void {
    this.sent.delete(name)
    const { [name]: _, ...rest } = this.notes()
    this.note(rest)
  }

  private notes(): Record<string, Note> {
    try {
      return JSON.parse(this.storage().getItem(this.key) ?? '{}') as Record<string, Note>
    }
    catch {
      return {}
    }
  }

  private note(all: Record<string, Note>): void {
    try {
      if (Object.keys(all).length === 0) this.storage().removeItem(this.key)
      else this.storage().setItem(this.key, JSON.stringify(all))
    }
    catch {
      // The browser keeps nothing for this site: a delete is then lost when the tab is closed before the note goes.
    }
  }
}
