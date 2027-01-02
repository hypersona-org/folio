import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Remembered, SessionStore } from '@hypersona-org/sdk'
import type { LeaderElection, OnlineDetector, StorageAdapter } from '@tanstack/offline-transactions'
import type { OpenOptions } from '@/notebook'
import { ACCESS_TOKEN, FakeOp } from '@/test/sdk/fake-op'
import { BASE, PERSONA } from '@/test/sdk/fake-hypersona'
import { statusShape } from '@/generated/status'
import { todoShape } from '@/generated/todo'

/** What Hypersona calls a request for kinds of a persona, as its metadata lists it. */
export const PERSONA_DATA = 'https://hypersona.org/ns/rar#persona-data'

// FIXTURE: the SDK's in-memory stand-in for a Hypersona server, set up for this app. It checks no
// sign-in and no consent, and it is not evidence about the real server.

export const ORIGIN = 'http://localhost:5180'
const CONTEXT = `${BASE}/shapes/todo/1.4.0/Todo.context.jsonld`
const STATUS_CONTEXT = `${BASE}/shapes/todo/1.4.0/Status.context.jsonld`
const shapeFile = (name: string) => readFileSync(join(import.meta.dirname, '..', '..', 'shape', name), 'utf8')
const context = shapeFile('Todo.context.jsonld')
const statusContext = shapeFile('Status.context.jsonld')

/** Keeps the device copy or the outbox in memory, for one test. */
export class MemoryStore implements StorageAdapter {
  readonly values = new Map<string, string>()
  async get(key: string) {
    return this.values.get(key) ?? null
  }

  async set(key: string, value: string) {
    this.values.set(key, value)
  }

  async delete(key: string) {
    this.values.delete(key)
  }

  async keys() {
    return [...this.values.keys()]
  }

  async clear() {
    this.values.clear()
  }
}

/** This tab always leads: the fixture has no other tabs. */
const leader: LeaderElection = {
  requestLeadership: async () => true,
  releaseLeadership: () => undefined,
  isLeader: () => true,
  onLeadershipChange: () => () => undefined,
}

/** Online unless a test says otherwise; `back()` is the network coming back. */
export class Network implements OnlineDetector {
  online = true
  private readonly listeners = new Set<() => void>()
  subscribe(callback: () => void) {
    this.listeners.add(callback)
    return () => this.listeners.delete(callback)
  }

  notifyOnline() {
    this.listeners.forEach(listener => listener())
  }

  isOnline() {
    return this.online
  }

  dispose() {
    this.listeners.clear()
  }
}

export class Server {
  private readonly opOptions: ConstructorParameters<typeof FakeOp>[0] & object = { par: true, clientId: `${ORIGIN}/client.json`, idClaims: { name: 'Personal' }, detailsTypes: [PERSONA_DATA], asksShared: true, asksRecipients: true }
  readonly op = new FakeOp(this.opOptions)
  /** What `/config.json` says: by default only the Hypersona service, as an older container wrote it. */
  config: Record<string, unknown> = { issuer: BASE }
  /** Set to refuse the app's token from now on, as after its hour has passed. */
  expired = false
  /** Set to refuse every write with this status. */
  refuseWrites?: number
  /**
   * Set to refuse writing a status, as Hypersona does for a connection made before Folio Tasks asked for them. Its
   * search then finds no statuses, which is what the fixture answers anyway while none are stored.
   */
  refuseStatuses = false
  /** The methods `refuseWrites` refuses. */
  refuseMethods = ['POST', 'PUT', 'DELETE']
  /** Set to hold a request back before the fixture answers it, as a slow network or server would. */
  hold?: (url: string, init: RequestInit) => Promise<void> | undefined
  private readonly kept = new Map<string, string>()

  readonly store: SessionStore = {
    getItem: key => this.kept.get(key) ?? null,
    setItem: (key, value) => void this.kept.set(key, value),
    removeItem: key => void this.kept.delete(key),
  }

  /** What the app remembers between opens, as local storage would keep it. */
  readonly remembered = new Map<string, string>()
  readonly remember: Remembered = {
    getItem: key => this.remembered.get(key) ?? null,
    setItem: (key, value) => void this.remembered.set(key, value),
    removeItem: key => void this.remembered.delete(key),
  }

  /** The copy of the to-dos on this device and the writes waiting, kept between opens within one test. */
  readonly device = new MemoryStore()
  readonly outbox = new MemoryStore()
  readonly network = new Network()
  readonly sync: NonNullable<OpenOptions['sync']> = { store: this.device, outbox: this.outbox, leaderElection: leader, onlineDetector: this.network, broadcast: false }

  /** Who wrote a to-do, as Hypersona links it on a read. A to-do without an entry names nobody. */
  readonly writers = new Map<string, Wrote>()
  /** The apps and assistants of the public catalog: the name by client id. */
  catalog: Record<string, string> = {}

  /** Every request the app sent, as method and address. */
  readonly sent: string[] = []

  readonly fetch: typeof fetch = async (input, init = {}) => {
    const url = String(input)
    this.sent.push(`${init.method ?? 'GET'} ${url}`)
    await this.hold?.(url, init)
    if (url === '/config.json') return json(this.config)
    if (url === `${BASE}/shapes`) {
      return json({ packages: [{ slug: 'todo', version: '1.4.0', shapes: [
        { iri: todoShape.iri, name: 'Todo', targetClass: todoShape.targetClass, context: CONTEXT, schema: `${BASE}/shapes/todo/1.4.0/Todo.schema.json` },
        { iri: statusShape.iri, name: 'Status', targetClass: statusShape.targetClass, context: STATUS_CONTEXT, schema: `${BASE}/shapes/todo/1.4.0/Status.schema.json` },
      ] }] })
    }
    if (url === CONTEXT) return new Response(context, { headers: { 'Content-Type': 'application/ld+json' } })
    if (url === STATUS_CONTEXT) return new Response(statusContext, { headers: { 'Content-Type': 'application/ld+json' } })
    if (this.refuseStatuses && url.startsWith(`${BASE}/p/`) && aboutStatuses(url, init)) {
      return json({ status: 403, title: 'Not granted' }, 403)
    }
    if (this.expired && url.startsWith(`${BASE}/p/`)) return new Response('', { status: 401 })
    if (this.refuseWrites !== undefined && this.refuseMethods.includes(init.method ?? 'GET') && url.startsWith(`${BASE}/p/`)) {
      return json({ status: this.refuseWrites, title: 'Refused by the fixture' }, this.refuseWrites)
    }
    if (url === `${BASE}/api/catalog`) {
      return json({ apps: Object.entries(this.catalog).map(([id, name]) => ({ name, logo: `/client-logo?client_id=${encodeURIComponent(id)}` })) })
    }
    const response = await this.op.fetch(input, init)
    const wrote = init.method === 'HEAD' ? this.writers.get(url) : undefined
    return wrote === undefined || !response.ok ? response : signed(response, wrote)
  }

  /** The person picks another persona on the next approval pages. */
  pick(id: string, name: string) {
    Object.assign(this.opOptions, { subject: `${BASE}/cid/${id}`, idClaims: { name } })
  }

  /** The storage root's children, as the app's own token lists them. */
  async children(container: string): Promise<{ id: string, type: string[] }[]> {
    const response = await this.op.fetch(container, { headers: { Authorization: `Bearer ${ACCESS_TOKEN}` } })
    return (await response.json() as { items: { id: string, type: string[] }[] }).items
  }

  /** Stores a to-do the way another app or an agent would: straight into a container. */
  addFromElsewhere(container: string, name: string, extra: Record<string, unknown> = {}): string {
    const body = JSON.stringify({ '@context': CONTEXT, '@id': '', '@type': 'Todo', name, 'actionStatus': 'PotentialActionStatus', 'dateCreated': new Date().toISOString(), ...extra })
    return this.op.storage.add({ kind: 'data', parent: container, body, mediaType: 'application/ld+json', conformsTo: [todoShape.iri] })
  }
}

/** The client ids of the apps that made and last changed a document, and when it was last stored. */
interface Wrote { created?: string, modified?: string, at?: string }

/** The answer with the writers of the document in its `Link` headers, as Hypersona gives them. */
function signed(response: Response, wrote: Wrote): Response {
  const headers = new Headers(response.headers)
  for (const [what, app] of [['created', wrote.created], ['modified', wrote.modified]] as const) {
    headers.append('Link', `<${BASE}/cid/${PERSONA}>; rel="https://hypersona.org/ns#${what}By"`)
    if (app !== undefined) headers.append('Link', `<${app}>; rel="https://hypersona.org/ns#${what}With"`)
  }
  if (wrote.at !== undefined) headers.set('Last-Modified', new Date(wrote.at).toUTCString())
  return new Response(null, { status: response.status, headers })
}

export { BASE, PERSONA }

/** A write that declares the Status kind. */
function aboutStatuses(_url: string, init: RequestInit): boolean {
  return (new Headers(init.headers).get('Link') ?? '').includes(statusShape.iri)
}

function json(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), { status, headers: { 'Content-Type': status < 400 ? 'application/json' : 'application/problem+json' } })
}

/** Waits until the screen, or anything else, is as expected. */
export async function until(check: () => boolean, what = 'the expected state'): Promise<void> {
  for (let tries = 0; tries < 400; tries++) {
    if (check()) return
    await new Promise(resolve => setTimeout(resolve, 5))
  }
  throw new Error(`Gave up waiting for ${what}`)
}
