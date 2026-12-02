import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Client } from '@hypersona-org/sdk'

// Every read fails, as when the person leaves the page while Docs is still reading: the browser cancels them all.
vi.mock('@hypersona-org/sdk/sync', () => {
  const synced = () => ({
    ready: Promise.reject(new TypeError('Load failed')),
    rows: { subscribeChanges: () => ({ unsubscribe: () => {} }), toArray: [] },
    folders: { subscribeChanges: () => ({ unsubscribe: () => {} }), toArray: [] },
    onStatus: () => () => {},
    close: () => {},
  })
  return { openSync: synced, openFileSync: synced }
})

const { Library } = await import('./library')

describe('opening the library', () => {
  const unhandled: unknown[] = []
  const note = (reason: unknown) => unhandled.push(reason)
  afterEach(() => {
    process.off('unhandledRejection', note)
    unhandled.length = 0
  })

  it('fails with the first failed read and leaves none of the others unhandled', async () => {
    process.on('unhandledRejection', note)
    const library = new Library({} as Client)
    await expect(library.open()).rejects.toThrow('Load failed')
    // Give unhandled rejections a turn to be reported.
    await new Promise(resolve => setTimeout(resolve, 20))
    expect(unhandled).toEqual([])
  })
})
