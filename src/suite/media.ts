import type { Client } from '@hypersona-org/sdk'
import { inParallel } from '@hypersona-org/sdk'
import jsonld from 'jsonld'
import { DataFactory, Parser, Writer } from 'n3'
import type { Quad } from 'n3'

/**
 * Files a Folio part keeps next to its pages and decks: pictures, videos and PDFs, each stored as a file of its own in
 * the persona's storage, of a kind the part was granted. A page or deck only links to the file, so another app with a
 * grant on that kind opens the same bytes. Shared by Slides and Docs.
 */

export const DOCS = 'https://hypersona.org/shapehub/docs@1.0.0#'
/** The base kind of every picture, from the files package: Docs reads it, and Slides lists it beside SlideImage. */
export const IMAGE = 'https://hypersona.org/shapehub/files@1.0.0#Image'

export const KINDS = {
  deck: `${DOCS}Deck`,
  document: `${DOCS}Document`,
  image: `${DOCS}SlideImage`,
  video: `${DOCS}SlideVideo`,
  file: `${DOCS}SlideFile`,
} as const

const DCTERMS = 'http://purl.org/dc/terms/'
const TITLE = `${DCTERMS}title`
const DESCRIPTION = `${DCTERMS}description`
export const CONFORMS_TO = `${DCTERMS}conformsTo`

export type MediaKind = 'image' | 'video' | 'file'

/** The media types each kind of media takes, as the docs package declares them. */
export const MEDIA_TYPES: Record<MediaKind, readonly string[]> = {
  image: ['image/png', 'image/jpeg', 'image/webp', 'image/gif'],
  video: ['video/mp4', 'video/webm'],
  file: ['application/pdf'],
}

export const KIND_OF: Record<MediaKind, string> = { image: KINDS.image, video: KINDS.video, file: KINDS.file }

export interface MediaFile {
  iri: string
  kind: MediaKind
  /** The file's title from its metadata, or the last part of its address. */
  name: string
  mediaType: string
  /** When the server last changed the file, as the listing says. */
  modified?: string
  /** The alt text kept in the file's metadata (`dcterms:description`). */
  alt?: string
}

export function kindOfMediaType(mediaType: string): MediaKind | undefined {
  const essence = mediaType.split(';')[0]!.trim().toLowerCase()
  return (Object.keys(MEDIA_TYPES) as MediaKind[]).find(kind => MEDIA_TYPES[kind].includes(essence))
}

/** The file's own last path segment, as a fallback name. */
function lastSegment(iri: string): string {
  return decodeURIComponent(new URL(iri).pathname.split('/').filter(Boolean).pop() ?? iri)
}

/**
 * Reads and stores media for one persona. `fetch` carries the app's token (the SDK's `bearerFetch`): bytes go through
 * it because a file's address needs the token, which an `<img src>` cannot send.
 */
export class MediaStore {
  private storage?: Promise<{ root: string, search?: string }>

  private readonly client: Client
  private readonly fetch: typeof globalThis.fetch
  private readonly kinds: Readonly<Record<MediaKind, string>>
  private readonly alsoFound: Readonly<Partial<Record<MediaKind, readonly string[]>>>

  /**
   * `kinds` is the kind each kind of media is stored and found as. Docs reads the base Image kind instead of
   * SlideImage. `alsoFound` names more kinds a listing finds beside it: Slides stores pictures as SlideImage and
   * lists every picture of the base Image kind too, as Docs does.
   */
  constructor(
    client: Client,
    fetchImpl: typeof globalThis.fetch,
    kinds: Readonly<Record<MediaKind, string>> = KIND_OF,
    alsoFound: Readonly<Partial<Record<MediaKind, readonly string[]>>> = {},
  ) {
    this.client = client
    this.fetch = fetchImpl
    this.kinds = kinds
    this.alsoFound = alsoFound
  }

  private where() {
    this.storage ??= this.client.lws.storage(this.client.base, this.client.persona)
    return this.storage
  }

  /** Every file of the given kinds the app may read, newest first. Needs the storage's type search. */
  async list(kinds: readonly MediaKind[]): Promise<MediaFile[]> {
    const { search } = await this.where()
    if (search === undefined || kinds.length === 0) return []
    const shapes = [...new Set(kinds.flatMap(kind => [this.kinds[kind], ...(this.alsoFound[kind] ?? [])]))]
    const pages = await this.client.lws.search(search, { [CONFORMS_TO]: [shapes] })
    // A file of two of the kinds searched for comes once.
    const members = [...new Map(pages.flatMap(page => page.items).map(member => [member.id, member])).values()]
    const files = await inParallel(members, async (member) => {
      const mediaType = member.format ?? await this.mediaTypeOf(member.id)
      const kind = mediaType === undefined ? undefined : kindOfMediaType(mediaType)
      if (kind === undefined || !kinds.includes(kind)) return undefined
      const details = await this.details(member.id).catch(() => ({} as { title?: string, alt?: string }))
      const file: MediaFile = {
        iri: member.id,
        kind,
        name: details.title ?? lastSegment(member.id),
        mediaType: mediaType ?? '',
        modified: member.modified,
        ...(details.alt === undefined ? {} : { alt: details.alt }),
      }
      return file
    })
    return files.filter((file): file is MediaFile => file !== undefined).sort((a, b) => (b.modified ?? '').localeCompare(a.modified ?? ''))
  }

  /**
   * Stores a file in `container` as its kind of media, then writes its name and alt text into its metadata, naming the
   * file by its full address (the metadata document's own base is the metadata, not the file).
   */
  async upload(container: string, file: Blob, name: string, alt = ''): Promise<MediaFile> {
    const kind = kindOfMediaType(file.type)
    if (kind === undefined) throw new Error(`Folio cannot add a file of type ${file.type || 'unknown'}`)
    const response = await this.fetch(container, {
      method: 'POST',
      credentials: 'omit',
      headers: {
        'Content-Type': file.type,
        'Link': `<${this.kinds[kind]}>; rel="${CONFORMS_TO}"`,
        'Idempotency-Key': crypto.randomUUID(),
      },
      body: file,
    })
    if (!response.ok) throw new Error(`Saving ${name} answered ${response.status}`)
    const location = response.headers.get('Location')
    if (location === null) throw new Error('The server stored the file without saying where')
    const iri = new URL(location, container).toString()
    await this.writeDetails(iri, { title: name, alt })
    return { iri, kind, name, mediaType: file.type, ...(alt === '' ? {} : { alt }) }
  }

  /** A file's media type, from a `HEAD`, for a listing that did not say. */
  private async mediaTypeOf(iri: string): Promise<string | undefined> {
    const response = await this.fetch(iri, { method: 'HEAD', credentials: 'omit' }).catch(() => undefined)
    return response?.ok === true ? response.headers.get('Content-Type') ?? undefined : undefined
  }

  /** The file's bytes, fetched with the app's token. */
  async bytes(iri: string): Promise<Blob> {
    const response = await this.fetch(iri, { credentials: 'omit', cache: 'no-cache' })
    if (!response.ok) throw new Error(`Reading ${lastSegment(iri)} answered ${response.status}`)
    return response.blob()
  }

  /** The title and alt text in a resource's metadata. */
  async details(iri: string): Promise<{ title?: string, alt?: string, size?: number }> {
    const { quads } = await this.readMetadata(iri)
    const literal = (predicate: string) => quads.find(q => q.subject.value === iri && q.predicate.value === predicate && q.object.termType === 'Literal')?.object.value
    const title = literal(TITLE)
    const alt = literal(DESCRIPTION)
    return { ...(title === undefined ? {} : { title }), ...(alt === undefined ? {} : { alt }) }
  }

  /**
   * Sets the title and, when given, the alt text of a resource, keeping every other statement of its metadata (its
   * declared kind in particular, which only the kind itself may take away).
   */
  async writeDetails(iri: string, values: { title?: string, alt?: string }): Promise<void> {
    const { metadata, etag, quads } = await this.readMetadata(iri)
    const replaced = new Set<string>()
    if (values.title !== undefined) replaced.add(TITLE)
    if (values.alt !== undefined) replaced.add(DESCRIPTION)
    const kept = quads.filter(q => !(q.subject.value === iri && replaced.has(q.predicate.value)))
    const { namedNode, literal, quad } = DataFactory
    if (values.title !== undefined && values.title.trim() !== '') kept.push(quad(namedNode(iri), namedNode(TITLE), literal(values.title.trim())))
    if (values.alt !== undefined && values.alt.trim() !== '') kept.push(quad(namedNode(iri), namedNode(DESCRIPTION), literal(values.alt.trim())))
    const body = new Writer({ format: 'text/turtle', prefixes: { dcterms: DCTERMS } })
    body.addQuads(kept)
    const turtle = await new Promise<string>((resolve, reject) => body.end((error, text) => (error ? reject(error) : resolve(text ?? ''))))
    const response = await this.fetch(metadata, {
      method: 'PUT',
      credentials: 'omit',
      headers: { 'Content-Type': 'text/turtle', ...(etag === '' ? {} : { 'If-Match': etag }) },
      body: turtle,
    })
    if (!response.ok) throw new Error(`Saving the details of ${lastSegment(iri)} answered ${response.status}`)
  }

  private async readMetadata(iri: string): Promise<{ metadata: string, etag: string, quads: Quad[] }> {
    const metadata = await this.client.lws.describedBy(iri)
    const { text, mediaType, etag } = await this.client.lws.read(metadata)
    return { metadata, etag, quads: await parseQuads(text, mediaType, metadata, this.fetch) }
  }
}

/** Parses a metadata document in any of the formats the server stores. */
export async function parseQuads(text: string, mediaType: string, base: string, fetchImpl: typeof fetch): Promise<Quad[]> {
  const type = mediaType.split(';')[0]!.trim().toLowerCase()
  if (text.trim() === '') return []
  if (type === 'application/ld+json') {
    const nquads = await jsonld.toRDF(JSON.parse(text), {
      base,
      format: 'application/n-quads',
      documentLoader: async (url: string) => {
        const response = await fetchImpl(url, { headers: { Accept: 'application/ld+json' }, credentials: 'omit' })
        return { contextUrl: undefined, documentUrl: url, document: await response.json() }
      },
    }) as unknown as string
    return new Parser({ format: 'application/n-quads' }).parse(nquads)
  }
  return new Parser({ baseIRI: base, format: type === 'application/ld+json' ? 'text/turtle' : type }).parse(text)
}

/** A short size for a person: "2.1 MB". */
export function readableSize(bytes: number): string {
  if (bytes < 1000) return `${bytes} B`
  if (bytes < 1_000_000) return `${Math.round(bytes / 1000)} KB`
  return `${(bytes / 1_000_000).toFixed(1)} MB`
}
