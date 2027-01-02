import type { InjectionKey } from 'vue'
import { inject } from 'vue'
import type { OAuthSession } from '@hypersona-org/sdk'
import type { Config, Persona } from '@/session'
import type { Part } from './parts'
import type { PARTS } from './parts'
import { PATHS } from './parts'

/**
 * What every part shares, from the connect flow in App.vue: who is connected, and the actions of the persona menu.
 * A part reads it with `useSuite()`; the Folio shell reads it too.
 */
export interface Suite {
  readonly config: Config
  readonly session: OAuthSession
  readonly persona: Persona
  readonly part: Part
  /** The connection ended. A part that still shows its data keeps it on screen, dimmed. */
  readonly lost: boolean
  /** A request to Hypersona is on its way: Connect again and Switch persona wait. */
  readonly busy: boolean
  /** Set while a disconnect sends what Folio still has. */
  readonly sending?: boolean
  /** Set right after a switch: the persona the part now works in. */
  readonly switchedTo?: string
  /** The part lost access. `onScreen` says whether it has data on screen to keep, dimmed. */
  lose: (onScreen: boolean) => void
  /** Something went wrong that the part cannot recover from: back to the welcome screen, saying what. */
  fail: (error: unknown) => void
  /** Connect again, to the same persona. */
  connect: () => void
  /** Asks Hypersona to let Folio see memories too, in the same persona. */
  allowMemories: () => void
  /** Switch persona: Hypersona asks which one. */
  another: () => void
  /** Opens Hypersona's page for this app. */
  manage: () => void
  /** Ends the connection and forgets the session. */
  disconnect: () => void
  /** Runs before a disconnect, so a part can clear what it keeps on this device. */
  onDisconnect: (forget: () => unknown) => void
  /**
   * Runs first on a disconnect, for what the person did and the part has not handed to its store yet, such as words typed
   * a moment ago or a delete that still offers Undo. The disconnect waits a few seconds at most for what it returns.
   */
  beforeDisconnect: (finish: () => Promise<unknown> | undefined) => void
}

/** Sent to the window before a disconnect: an editor that waits a moment before it hands over what was typed does so now. */
export const STORE_NOW = 'folio-store-now'

export const SUITE: InjectionKey<Suite> = Symbol('suite')

export function useSuite(): Suite {
  const suite = inject(SUITE)
  if (suite === undefined) throw new Error('useSuite() runs only inside a part that App.vue mounted')
  return suite
}

/**
 * The address of another app or part. A part of Folio is a page of this same app, which shares its connection. Another
 * app (Chronicle) opens with the persona in use as its hint, so it connects to the same persona. Undefined when this
 * copy does not know where that app runs.
 */
export function partHref(config: Config, id: keyof typeof PARTS, persona: Persona | undefined): string | undefined {
  if (id === 'home' || id === 'shared') return PATHS[id]
  const base = config.parts[id]
  if (base === undefined) return undefined
  const url = new URL(`${base}/`)
  const here = typeof window === 'undefined' ? undefined : window.location.origin
  if (url.origin === here) return `${url.pathname.replace(/(.)\/$/, '$1')}`
  if (persona !== undefined) url.searchParams.set('persona', persona.id)
  return url.toString()
}
