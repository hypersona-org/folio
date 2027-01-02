import personContext from '../../../shape/Person.context.jsonld?raw'
import personSchema from '../../../shape/Person.schema.json?raw'
import suggestionContext from '../../../shape/Suggestion.context.jsonld?raw'
import suggestionSchema from '../../../shape/Suggestion.schema.json?raw'
import todoContext from '../../../shape/Todo.context.jsonld?raw'
import todoSchema from '../../../shape/Todo.schema.json?raw'
import { compatibleWith } from '@hypersona-org/sdk'

/** What the server sends for a listing since the LWS drafts of 23 Nov 2026. */
const LWS_JSON = 'application/ld+json; profile="https://www.w3.org/ns/lws/v1"'

// FIXTURE: a small in-memory stand-in for the parts of a Hypersona server Folio Docs uses (the shape catalog, LWS
// containers, files, metadata, the type search). It runs in a browser too, for the preview page. It checks no
// sign-in, no consent and no shape, and it is not evidence about the real server.

export const BASE = 'http://hypersona.test'
export const PERSONA = 'persona-1'
const CONFORMS_TO = 'http://purl.org/dc/terms/conformsTo'

/** The shapes Docs reads through the SDK, as the catalog serves them, with the contexts and schemas in `shape/`. */
const SHAPES: Record<string, { slug: string, version?: string, iri: string, name: string, targetClass: string, context: string, schema: string }> = {
  Todo: { slug: 'todo', version: '1.4.0', iri: 'https://hypersona.org/shapehub/todo/1.4.0#Todo', name: 'Todo', targetClass: 'https://schema.org/Action', context: todoContext, schema: todoSchema },
  Suggestion: { slug: 'docs', iri: 'https://hypersona.org/shapehub/docs/1.0.0#Suggestion', name: 'Suggestion', targetClass: 'https://hypersona.org/ns/docs#Suggestion', context: suggestionContext, schema: suggestionSchema },
  Person: { slug: 'people', iri: 'https://hypersona.org/shapehub/people/1.0.0#Person', name: 'Person', targetClass: 'http://www.w3.org/2006/vcard/ns#Individual', context: personContext, schema: personSchema },
}
const shapeFile = (slug: string, name: string, file: 'context.jsonld' | 'schema.json', version = '1.0.0') => `${BASE}/shapes/${slug}/${version}/${name}.${file}`

interface Stored {
  kind: 'container' | 'file' | 'metadata'
  parent?: string
  body: string | Blob
  mediaType: string
  version: number
  modified: number
  conformsTo: string[]
  /** The classes the server indexed for it, which a listing names beside its LWS type. */
  classes?: string[]
}

export class StandIn {
  readonly resources = new Map<string, Stored>()
  readonly root: string
  /** Requests answered, as `METHOD url`. */
  readonly log: string[] = []
  /** A kind's shape to its home folder, for a test where Hypersona made that folder; without one the answer is 404. */
  readonly homes = new Map<string, string>()
  /** Idempotency-Key to the Location the first create with it answered. */
  private readonly keys = new Map<string, string>()
  private next = 0
  private clock = 0

  private readonly search: string
  private readonly homesAt: string
  /** Whose storage this is: another persona than the connected one for what someone else shares. */
  readonly persona: string

  constructor(persona = PERSONA) {
    this.persona = persona
    this.search = `${BASE}/p/${persona}/types/search`
    this.homesAt = `${BASE}/p/${persona}/types/homes`
    this.root = this.add({ kind: 'container', body: '', mediaType: '' })
  }

  add(resource: Omit<Stored, 'version' | 'modified' | 'conformsTo'> & { conformsTo?: string[] }): string {
    const iri = `${BASE}/p/${this.persona}/r/${++this.next}`
    this.resources.set(iri, { conformsTo: [], ...resource, version: 1, modified: ++this.clock })
    // As the server does: the metadata says which kinds the resource declares, about it by its full IRI.
    const kinds = (resource.conformsTo ?? []).map(kind => `<${iri}> <${CONFORMS_TO}> <${kind}> .`).join('\n')
    this.resources.set(`${iri}/meta`, { kind: 'metadata', body: kinds, mediaType: 'text/turtle', version: 1, modified: this.clock, conformsTo: [] })
    return iri
  }

  /** Adds a titled folder inside `parent`. */
  folder(parent: string, title: string): string {
    const iri = this.add({ kind: 'container', parent, body: '', mediaType: '' })
    this.meta(iri, `<${iri}> <http://purl.org/dc/terms/title> ${JSON.stringify(title)} .`)
    return iri
  }

  file(parent: string | undefined, body: string | Blob, mediaType: string, conformsTo: string[] = []): string {
    return this.add({ kind: 'file', ...(parent === undefined ? {} : { parent }), body, mediaType, conformsTo })
  }

  meta(iri: string, turtle: string) {
    this.change(`${iri}/meta`, { body: turtle })
  }

  body(iri: string): string {
    return String(this.resources.get(iri)?.body)
  }

  /** Changes a stored resource as another app would. */
  change(iri: string, values: Partial<Pick<Stored, 'body' | 'mediaType'>>) {
    const stored = this.resources.get(iri)!
    Object.assign(stored, values, { version: stored.version + 1, modified: ++this.clock })
  }

  /** Kinds the person did not let the app read: a search for one answers not found, as the server does. */
  readonly refused = new Set<string>()
  /** While true, every request fails as a network failure does. */
  offline = false

  readonly fetch: typeof fetch = async (input, init) => {
    if (this.offline) throw new TypeError('Failed to fetch')
    const request = new Request(input, init)
    this.log.push(`${request.method} ${request.url}`)
    return this.handle(request, request.method === 'GET' || request.method === 'HEAD' ? undefined : await request.text())
  }

  private handle(request: Request, text: string | undefined): Response {
    const { method, url, headers } = request
    if (url === `${BASE}/shapes`) {
      return json({ packages: Object.values(SHAPES).map(shape => ({
        slug: shape.slug,
        version: shape.version ?? '1.0.0',
        shapes: [{ iri: shape.iri, name: shape.name, targetClass: shape.targetClass, context: shapeFile(shape.slug, shape.name, 'context.jsonld', shape.version), schema: shapeFile(shape.slug, shape.name, 'schema.json', shape.version) }],
      })) })
    }
    for (const shape of Object.values(SHAPES)) {
      if (url === shapeFile(shape.slug, shape.name, 'context.jsonld', shape.version)) return new Response(shape.context, { headers: { 'Content-Type': 'application/ld+json' } })
      if (url === shapeFile(shape.slug, shape.name, 'schema.json', shape.version)) return new Response(shape.schema, { headers: { 'Content-Type': 'application/json' } })
    }
    if (url === `${BASE}/p/${this.persona}/storage`) {
      return json({ service: [{ type: 'StorageRoot', serviceEndpoint: this.root }, { type: 'TypeSearchService', serviceEndpoint: this.search }] })
    }
    if (url.split('?')[0] === this.homesAt && method === 'GET') {
      const shape = new URL(url).searchParams.get('shape') ?? ''
      const home = [...this.homes].find(([kind]) => compatibleWith(shape, kind))?.[1]
      return home === undefined ? problem(404) : json({ shape, container: home })
    }
    if (url === this.search && method === 'POST') {
      // As on the server: the groups are ANDed, and an inner array is a group whose kinds are ORed.
      const wanted = (JSON.parse(text ?? '{}') as Record<string, (string | string[])[]>)[CONFORMS_TO] ?? []
      if (wanted.flat().some(kind => this.refused.has(kind))) return problem(404)
      const items = [...this.resources.entries()]
        .filter(([, r]) => r.kind === 'file' && wanted.every(group => [group].flat().some(kind => r.conformsTo.some(held => compatibleWith(kind, held)))))
        .map(([iri]) => this.item(iri))
      return json({ type: 'ContainerPage', totalItems: items.length, items }, 200, LWS_JSON)
    }
    const stored = this.resources.get(url)
    if (stored === undefined) return problem(404)
    const etag = stored.kind === 'container' ? `"listing-${this.listing(url)}"` : `"${stored.version}"`
    const link = stored.kind === 'metadata' ? '' : `<${url}/meta>; rel="describedby"`
    const ifMatch = headers.get('If-Match')
    if (ifMatch && ifMatch !== '*' && ifMatch !== etag) return problem(412)
    if ((method === 'GET' || method === 'HEAD') && headers.get('If-None-Match') === etag) {
      return new Response(null, { status: 304, headers: { ETag: etag } })
    }
    switch (method) {
      case 'HEAD':
        return new Response(null, { headers: { ETag: etag, Link: link, ...(stored.mediaType === '' ? {} : { 'Content-Type': stored.mediaType }) } })
      case 'GET':
        if (stored.kind === 'container') {
          const items = this.members(url).map(iri => this.item(iri))
          return json({ items }, 200, LWS_JSON, { ETag: etag, Link: link })
        }
        return new Response(stored.body, { headers: { 'Content-Type': stored.mediaType, ETag: etag, Link: link } })
      case 'POST':
        return this.create(url, stored, headers, text)
      case 'PUT':
        this.change(url, { body: text ?? '', mediaType: headers.get('Content-Type') ?? stored.mediaType })
        return new Response(null, { status: 204, headers: { ETag: `"${stored.version}"` } })
      case 'DELETE':
        this.resources.delete(url)
        this.resources.delete(`${url}/meta`)
        return new Response(null, { status: 204 })
      default:
        return problem(405)
    }
  }

  private create(url: string, stored: Stored, headers: Headers, text: string | undefined): Response {
    if (stored.kind !== 'container') return problem(405)
    const key = headers.get('Idempotency-Key')
    const repeated = key === null ? undefined : this.keys.get(key)
    if (repeated !== undefined) return new Response(null, { status: 201, headers: { Location: repeated, ETag: `"${this.resources.get(repeated)?.version ?? 1}"` } })
    const link = headers.get('Link') ?? ''
    const conformsTo = link.split(',').map(part => part.split(';').map(piece => piece.trim()))
      .filter(([target, rel]) => target?.startsWith('<') && target.endsWith('>') && rel === `rel="${CONFORMS_TO}"`)
      .map(([target]) => target!.slice(1, -1))
    const isContainer = link.includes('Container>')
    const iri = this.add({ kind: isContainer ? 'container' : 'file', parent: url, body: text ?? '', mediaType: headers.get('Content-Type') ?? '', conformsTo })
    if (key !== null) this.keys.set(key, iri)
    return new Response(null, { status: 201, headers: { Location: iri, ETag: '"1"' } })
  }

  private members(container: string): string[] {
    return [...this.resources.entries()].filter(([, r]) => r.parent === container).map(([iri]) => iri)
  }

  private item(iri: string) {
    const stored = this.resources.get(iri)!
    if (stored.kind === 'container') return { id: iri, type: ['Container'], modified: String(stored.modified) }
    // As the server lists a data resource: its media type and size per representation.
    const representations = stored.mediaType === '' ? [] : [{ format: stored.mediaType, size: typeof stored.body === 'string' ? new TextEncoder().encode(stored.body).length : stored.body.size }]
    return { id: iri, type: ['DataResource', ...(stored.classes ?? [])], ...(representations.length > 0 ? { representations } : {}), modified: String(stored.modified) }
  }

  /** Changes whenever a member is added, changed or removed. */
  private listing(container: string): string {
    return this.members(container).map(iri => `${iri}@${this.resources.get(iri)!.modified}`).join('|')
  }
}

function json(body: unknown, status = 200, type = 'application/json', headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': type, ...headers } })
}

function problem(status: number): Response {
  return json({ status, title: 'Problem' }, status, 'application/problem+json')
}
