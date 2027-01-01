type Run = (lock: Lock | null) => unknown

/** FIXTURE: a browser's exclusive locks, which happy-dom has none of. With them two copies never send the same change. */
export function browserLocks(): LockManager {
  const queues = new Map<string, Promise<unknown>>()
  const request = async (name: string, options: LockOptions | Run, then?: Run) => {
    const { ifAvailable, signal } = typeof options === 'function' ? {} : options
    const run = typeof options === 'function' ? options : then!
    const before = queues.get(name)
    if (before !== undefined && ifAvailable === true) return run(null)
    const mine = Promise.resolve(before).then(() => {
      signal?.throwIfAborted()
      return run({ name, mode: 'exclusive' })
    })
    const over = mine.catch(() => undefined).then(() => { if (queues.get(name) === over) queues.delete(name) })
    queues.set(name, over)
    return mine
  }
  return { request, query: async () => ({ held: [...queues.keys()].map(name => ({ name, mode: 'exclusive' as const })), pending: [] }) } as unknown as LockManager
}
