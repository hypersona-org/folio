import type { Mock } from 'vitest'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { RegisterSWOptions } from 'virtual:pwa-register'
import type { Browser } from './version'
import { keepShell, moveToNewVersion } from './version'

function memoryStorage() {
  const items = new Map<string, string>()
  return { getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => void items.set(key, value) }
}

describe('Moving to a newer build', () => {
  let options: RegisterSWOptions
  let skipWaiting: Mock<(reloadPage?: boolean) => Promise<void>>
  let browser: Browser & { reload: Mock<() => void> }
  let time: number

  beforeEach(() => {
    time = 1_000_000
    skipWaiting = vi.fn(async (_reloadPage?: boolean) => undefined)
    const storage = memoryStorage()
    browser = { reload: vi.fn<() => void>(), storage: () => storage, now: () => time }
    keepShell((given) => {
      options = given
      return skipWaiting
    }, browser)
  })

  function registration(update: () => Promise<void>, state: { installing?: unknown, waiting?: unknown } = {}) {
    return { update, installing: state.installing ?? null, waiting: state.waiting ?? null } as unknown as ServiceWorkerRegistration
  }

  it('lets the waiting build take over when a chunk cannot load', () => {
    options.onRegisteredSW?.('/sw.js', registration(async () => undefined))
    options.onNeedRefresh?.()

    expect(moveToNewVersion()).toBe(true)
    expect(skipWaiting).toHaveBeenCalledTimes(1)
    expect(browser.reload).not.toHaveBeenCalled()
  })

  it('leaves a waiting build waiting while every chunk loads, so no page reloads under someone typing', () => {
    options.onRegisteredSW?.('/sw.js', registration(async () => undefined))
    options.onNeedRefresh?.()

    expect(skipWaiting).not.toHaveBeenCalled()
  })

  it('asks the browser for a newer build when none waits yet, and moves to it once it is installed', async () => {
    let found!: () => void
    const checked = new Promise<void>((resolve) => { found = resolve })
    const reg = registration(() => checked)
    options.onRegisteredSW?.('/sw.js', reg)

    expect(moveToNewVersion()).toBe(true)
    Object.assign(reg, { installing: {} })
    found()
    await checked
    await Promise.resolve()
    expect(browser.reload).not.toHaveBeenCalled()

    options.onNeedRefresh?.()
    expect(skipWaiting).toHaveBeenCalledTimes(1)
  })

  it('reloads when the browser finds no newer build', async () => {
    options.onRegisteredSW?.('/sw.js', registration(async () => undefined))

    expect(moveToNewVersion()).toBe(true)
    await vi.waitFor(() => expect(browser.reload).toHaveBeenCalledTimes(1))
    expect(skipWaiting).not.toHaveBeenCalled()
  })

  it('reloads when no service worker keeps the page', () => {
    expect(moveToNewVersion()).toBe(true)
    expect(browser.reload).toHaveBeenCalledTimes(1)
  })

  it('moves once a minute at most, so a chunk that fails for another reason cannot reload the page in a loop', () => {
    expect(moveToNewVersion()).toBe(true)
    time += 59_000
    expect(moveToNewVersion()).toBe(false)
    time += 2_000
    expect(moveToNewVersion()).toBe(true)
    expect(browser.reload).toHaveBeenCalledTimes(2)
  })

  it('does not move when the tab keeps nothing, as it could not tell a loop', () => {
    browser.storage = () => undefined

    expect(moveToNewVersion()).toBe(false)
    expect(browser.reload).not.toHaveBeenCalled()
  })
})
