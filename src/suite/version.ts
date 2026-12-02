/**
 * Keeps the app's shell on the device (the service worker, vite.config.ts) and moves the page to a newer build when the
 * one it runs can no longer load its own files.
 *
 * A new build takes over only once every window of the app is closed, so a page is never reloaded under someone typing.
 * Until then the old service worker answers with the old page and main script. Each release replaces the container, so
 * the old build's own chunks (Docs, Slides) are gone from the server: a part whose chunk was not kept on the device
 * could not start and the page stayed blank. When that happens nothing is on screen yet, so the page moves to the
 * waiting build at once.
 */
import type { RegisterSWOptions } from 'virtual:pwa-register'

type Register = (options: RegisterSWOptions) => (reloadPage?: boolean) => Promise<void>

/** What the page asks of the browser, replaced in tests. */
export interface Browser {
  reload: () => void
  /** Where the time of the last move is kept for this tab. Absent: no move, so a failing page cannot reload in a loop. */
  storage: () => Pick<Storage, 'getItem' | 'setItem'> | undefined
  now: () => number
}

const KEY = 'folio:moved-to-new-version'
/** One move per tab in this time. A chunk that still fails after it fails for another reason, such as no network. */
const ONCE_MS = 60_000

const browser: Browser = {
  reload: () => window.location.reload(),
  storage: () => {
    try {
      return window.sessionStorage
    }
    catch {
      return undefined
    }
  },
  now: () => Date.now(),
}

let env: Browser = browser
let skipWaiting: ((reloadPage?: boolean) => Promise<void>) | undefined
let registration: ServiceWorkerRegistration | undefined
/** A newer build is installed and waits for the page to let it take over. */
let waiting = false
/** The page could not load a chunk and asked for the newer build. */
let wanted = false

/** Registers the service worker. Called once, from main.ts. */
export function keepShell(register: Register, replace: Browser = browser): void {
  env = replace
  waiting = false
  wanted = false
  registration = undefined
  skipWaiting = register({
    immediate: true,
    onNeedRefresh() {
      waiting = true
      // The newer build takes over and the page reloads once it controls it (virtual:pwa-register).
      if (wanted) void skipWaiting?.()
    },
    onRegisteredSW(_url, found) {
      registration = found
    },
  })
}

/**
 * The page could not load one of its chunks. Moves it to a newer build: the waiting one, the one the browser finds now,
 * or a plain reload when no service worker keeps the page. Answers false when it moved in this tab less than a minute
 * ago, or cannot tell, so the caller gives up instead of reloading in a loop.
 */
export function moveToNewVersion(): boolean {
  const storage = env.storage()
  if (storage === undefined) return false
  try {
    const last = Number(storage.getItem(KEY) ?? 0)
    if (env.now() - last < ONCE_MS) return false
    storage.setItem(KEY, String(env.now()))
  }
  catch {
    return false
  }
  wanted = true
  if (waiting && skipWaiting !== undefined) {
    void skipWaiting()
    return true
  }
  if (registration === undefined) {
    env.reload()
    return true
  }
  // No newer build seen yet: ask for one. If one installs, onNeedRefresh moves the page; otherwise reload.
  registration.update().then(
    () => {
      if (registration?.installing == null && registration?.waiting == null) env.reload()
    },
    () => env.reload(),
  )
  return true
}
