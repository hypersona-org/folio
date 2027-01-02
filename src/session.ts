import type { AccessRequest, Client, SessionStore } from '@hypersona-org/sdk'
import { OAuthError, OAuthSession, createClient } from '@hypersona-org/sdk'
import type { FolioPartId, PartId } from './suite/parts'
import { folioAccess, isFolioPart, isPartId, partOf } from './suite/parts'
import { withoutTrailing } from './text'

/** What the page is told about where it runs. Served as `/config.json`, written by the build (scripts/site.mjs). */
export interface Config {
  /** The Hypersona service the app connects to, for example `https://app.staging.hypersona.org`. */
  issuer: string
  /**
   * The app's client id, when it is not the address of the client metadata document the app serves
   * itself (`/client.json`). A local server registers the app under an id of its own.
   */
  clientId?: string
  /**
   * Which part of Folio this page is: it follows the address (`/tasks`, `/docs`, `/slides`, `/memories`,
   * `/shared`). Any other address is Home.
   */
  part: FolioPartId
  /** Where each app of the suite runs, for the app switcher and the links. Only the ones this copy knows. */
  parts: Partial<Record<PartId, string>>
  /** Chronicle's street map: the address of a MapLibre style. Absent: Chronicle draws its own map. */
  map?: string
  /** Chronicle's place search: the address of a Photon geocoder. Absent: the Place field is plain text. */
  geocoder?: string
  /** Chronicle's weather lookup: Open-Meteo's forecast and archive APIs. Absent: the person writes the weather. */
  weather?: { forecast: string, archive?: string }
}

export interface Persona {
  /** The persona's name, when Hypersona shared one. */
  name?: string
  id: string
  storage: string
}

/**
 * Reads `/config.json`. The part comes from the address (`pathname`); `override` picks another one, for tests and a
 * local run (`?part=docs` or `VITE_PART`).
 */
export async function loadConfig(fetchImpl: typeof fetch = (...args) => fetch(...args), override?: string, pathname = '/'): Promise<Config> {
  const response = await fetchImpl('/config.json', { cache: 'no-store' })
  const config = await response.json() as Partial<Config>
  if (!response.ok || typeof config.issuer !== 'string' || config.issuer === '') {
    throw new Error('This copy of Folio is not set up: /config.json names no Hypersona service')
  }
  const clientId = typeof config.clientId === 'string' && config.clientId !== '' ? config.clientId : undefined
  const part = isFolioPart(override) ? override : partOf(pathname)
  const parts: Partial<Record<PartId, string>> = {}
  for (const [id, url] of Object.entries(config.parts ?? {})) {
    if (isPartId(id) && typeof url === 'string' && /^https?:\/\//.test(url)) parts[id] = withoutTrailing(url, '/')
  }
  const map = typeof config.map === 'string' && /^https:\/\/[^/\s]+\/\S*$/.test(config.map) ? config.map : undefined
  const geocoder = typeof config.geocoder === 'string' && /^https:\/\/[^/\s]+(\/\S*)?$/.test(config.geocoder) ? config.geocoder : undefined
  const weather = weatherOf(config.weather)
  return {
    issuer: withoutTrailing(config.issuer, '/'),
    ...(clientId === undefined ? {} : { clientId }),
    part,
    parts,
    ...(map === undefined ? {} : { map }),
    ...(geocoder === undefined ? {} : { geocoder }),
    ...(weather === undefined ? {} : { weather }),
  }
}

/** An https origin, as Open-Meteo's two APIs are given. */
const ORIGIN = /^https:\/\/[^/\s]+$/

function weatherOf(value: unknown): Config['weather'] {
  const { forecast, archive } = (value ?? {}) as { forecast?: unknown, archive?: unknown }
  if (typeof forecast !== 'string' || !ORIGIN.test(forecast)) return undefined
  return { forecast, ...(typeof archive === 'string' && ORIGIN.test(archive) ? { archive } : {}) }
}

/** Folio's client id: the one it is told, else the address of its own client metadata document. */
export function clientIdOf(config: Config, origin: string): string {
  return config.clientId ?? `${origin}/client.json`
}

/** Folio's own page in Hypersona, where the person sees and changes what it may do in this persona. */
export function accessPage(config: Config, origin: string, who: Persona): string {
  return `${config.issuer}/admin/apps/details?${new URLSearchParams({ client: clientIdOf(config, origin), persona: who.id })}`
}

/**
 * Folio is one client: unless told otherwise its id is the address of the client metadata document it serves
 * (`/client.json`), and Hypersona sends the person back to its root. It asks for the kinds of all its parts at once,
 * so one consent covers Tasks, Docs and Slides. The Memories page asks for memories itself, with `access`: a second
 * session over the same store, whose answer the page that comes back finishes as any other.
 *
 * With its own kinds Folio also asks for the two things its sharing screens show: what other people share with the
 * person (the sidebar, `/shared`) and who the person shares with from Folio (the Share panel). Hypersona asks the
 * person about each only because Folio says so here. The Memories page leaves both out: an answer given stays.
 */
export function makeSession(config: Config, origin: string, store: SessionStore | undefined, fetchImpl?: typeof fetch, access?: AccessRequest[]): OAuthSession {
  return new OAuthSession({
    issuer: config.issuer,
    clientId: clientIdOf(config, origin),
    redirectUri: `${origin}/`,
    store,
    fetch: fetchImpl,
    ...(access === undefined ? { access: folioAccess(), sharedWithMe: true, shareRecipients: true } : { access }),
  })
}

/** True when the address is the one Hypersona sends the person back to after Connect. */
export function isCallback(href: string): boolean {
  const params = new URL(href).searchParams
  return params.has('state') && (params.has('code') || params.has('error'))
}

/** Finishes Connect. `denied` means the person said no on the consent screen. */
export async function finish(session: OAuthSession, href: string): Promise<'connected' | 'denied'> {
  try {
    await session.complete(href)
    return 'connected'
  }
  catch (error) {
    if (error instanceof OAuthError && error.code === 'access_denied') return 'denied'
    throw error
  }
}

export function persona(session: OAuthSession): Persona | undefined {
  const connection = session.connection()
  if (connection === undefined) return undefined
  const id = /\/p\/([^/]+)\/storage$/.exec(new URL(connection.storage).pathname)?.[1]
  if (id === undefined) return undefined
  return { id: decodeURIComponent(id), storage: connection.storage, ...(connection.name === undefined ? {} : { name: connection.name }) }
}

export function clientFor(config: Config, session: OAuthSession, who: Persona, fetchImpl?: typeof fetch): Client {
  return createClient({ base: config.issuer, persona: who.id, auth: session, fetch: fetchImpl })
}
