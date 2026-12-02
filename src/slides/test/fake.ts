import { BASE, FakeHypersona, PERSONA } from '@/test/sdk/fake-hypersona'

// FIXTURE: the SDK's in-memory stand-in for a Hypersona server, set up for Slides. It checks no sign-in and no consent,
// and it is not evidence about the real server. It finds every data resource with the type search (the SDK's fixture
// finds only to-dos) and links each resource `up` to its container.
export class SlidesFake extends FakeHypersona {
  override indexed(): string[] {
    return [...this.resources.entries()]
      .filter(([iri, r]) => r.kind === 'data' && !this.unindexed.has(iri))
      .map(([iri]) => iri)
  }

  readonly serve: typeof fetch = async (input, init = {}) => {
    const response = await this.fetch(input, init)
    const stored = this.resources.get(String(input))
    if (stored?.parent === undefined || (init.method ?? 'GET') !== 'HEAD') return response
    const headers = new Headers(response.headers)
    headers.append('Link', `<${stored.parent}>; rel="up"`)
    headers.set('Content-Type', stored.mediaType)
    return new Response(null, { status: response.status, headers })
  }

  /** Writes a deck the way an agent does over MCP: straight into a container, with the Deck kind. */
  agentWrites(container: string, markdown: string): string {
    return this.declared(this.add({ kind: 'data', parent: container, body: markdown, mediaType: 'text/markdown', conformsTo: ['https://hypersona.org/shapehub/docs/1.0.0#Deck'] }))
  }

  /** As the server does: the metadata says which kinds the resource declares, about it by its full IRI. */
  private declared(iri: string): string {
    this.resources.get(`${iri}/meta`)!.body = this.resources.get(iri)!.conformsTo.map(kind => `<${iri}> <http://purl.org/dc/terms/conformsTo> <${kind}> .`).join('\n')
    return iri
  }

  /** Leaves a suggestion on a deck the way an agent does: a record of the docs Suggestion kind in a folder of its own. */
  agentSuggests(deck: string, values: Record<string, string>): string {
    const DOC = 'https://hypersona.org/ns/docs#'
    const predicates: Record<string, string> = { before: `${DOC}before`, after: `${DOC}after`, anchor: `${DOC}anchor`, author: `${DOC}author` }
    const facts = Object.entries(values).map(([key, value]) => `<${predicates[key]}> ${JSON.stringify(value)}`).join(' ; ')
    const folder = this.add({ kind: 'container', parent: this.root, body: '', mediaType: '' })
    return this.declared(this.add({
      kind: 'data',
      parent: folder,
      mediaType: 'text/turtle',
      conformsTo: ['https://hypersona.org/shapehub/docs/1.0.0#Suggestion'],
      body: `<urn:uuid:${crypto.randomUUID()}> a <${DOC}Suggestion> ; <https://schema.org/about> <${deck}>${facts === '' ? '' : ` ; ${facts}`} .`,
    }))
  }

  metadataOf(iri: string): string {
    return this.resources.get(`${iri}/meta`)?.body ?? ''
  }
}

export { BASE, PERSONA }
