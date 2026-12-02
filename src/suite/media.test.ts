import { describe, expect, it } from 'vitest'
import { createClient } from '@hypersona-org/sdk'
import { IMAGE, KINDS, KIND_OF, MediaStore, kindOfMediaType, readableSize } from './media'
import { BASE, PERSONA, SlidesFake } from '../slides/test/fake'

function setUp() {
  const fake = new SlidesFake()
  const client = createClient({ base: BASE, persona: PERSONA, fetch: fake.serve })
  return { fake, store: new MediaStore(client, fake.serve) }
}

describe('media next to a deck', () => {
  it('stores a picture as its own file of the slide image kind, named by its full address in the metadata', async () => {
    const { fake, store } = setUp()
    const stored = await store.upload(fake.root, new Blob(['png bytes'], { type: 'image/png' }), 'plot-november.png', 'Frost on the beds')
    expect(stored.kind).toBe('image')
    expect(fake.resources.get(stored.iri)!.conformsTo).toEqual([KINDS.image])
    const metadata = fake.metadataOf(stored.iri)
    expect(metadata).toContain(`<${stored.iri}>`)
    expect(metadata).toContain('"plot-november.png"')
    expect(metadata).toContain('"Frost on the beds"')
    expect(metadata).not.toMatch(/<>\s/)
  })

  it('keeps the rest of the metadata when it changes the name or alt text', async () => {
    const { fake, store } = setUp()
    const iri = fake.add({ kind: 'data', parent: fake.root, body: 'x', mediaType: 'image/png', conformsTo: [KINDS.image] })
    fake.update(`${iri}/meta`, `<${iri}> <http://purl.org/dc/terms/conformsTo> <${KINDS.image}> ; <http://purl.org/dc/terms/title> "old.png" .`, 'text/turtle')
    await store.writeDetails(iri, { alt: 'The shed' })
    const metadata = fake.metadataOf(iri)
    expect(metadata).toContain(KINDS.image)
    expect(metadata).toContain('"old.png"')
    expect(metadata).toContain('"The shed"')
    expect(await store.details(iri)).toEqual({ title: 'old.png', alt: 'The shed' })
  })

  it('lists the files of the kinds asked for, and reads their bytes', async () => {
    const { fake, store } = setUp()
    await store.upload(fake.root, new Blob(['a'], { type: 'image/jpeg' }), 'a.jpg')
    await store.upload(fake.root, new Blob(['b'], { type: 'application/pdf' }), 'seed-order.pdf')
    const all = await store.list(['image', 'file'])
    expect(all.map(f => [f.name, f.kind]).sort()).toEqual([['a.jpg', 'image'], ['seed-order.pdf', 'file']])
    expect(await (await store.bytes(all.find(f => f.kind === 'image')!.iri)).text()).toBe('a')
  })

  it('lists every picture of the base Image kind beside its own, once each, when asked to', async () => {
    const fake = new SlidesFake()
    const client = createClient({ base: BASE, persona: PERSONA, fetch: fake.serve })
    const slides = new MediaStore(client, fake.serve, KIND_OF, { image: [IMAGE] })
    await slides.upload(fake.root, new Blob(['a'], { type: 'image/jpeg' }), 'from-slides.jpg')
    const photo = fake.add({ kind: 'data', parent: fake.root, body: 'b', mediaType: 'image/png', conformsTo: [IMAGE] })
    fake.update(`${photo}/meta`, `<${photo}> <http://purl.org/dc/terms/conformsTo> <${IMAGE}> ; <http://purl.org/dc/terms/title> "from-docs.png" .`, 'text/turtle')
    const both = fake.add({ kind: 'data', parent: fake.root, body: 'c', mediaType: 'image/png', conformsTo: [IMAGE, KINDS.image] })
    fake.update(`${both}/meta`, `<${both}> <http://purl.org/dc/terms/title> "both.png" .`, 'text/turtle')
    expect((await slides.list(['image'])).map(f => f.name).sort()).toEqual(['both.png', 'from-docs.png', 'from-slides.jpg'])
    expect((await new MediaStore(client, fake.serve).list(['image'])).map(f => f.name).sort()).toEqual(['both.png', 'from-slides.jpg'])
  })

  it('refuses a kind of file a deck does not take', async () => {
    const { fake, store } = setUp()
    await expect(store.upload(fake.root, new Blob(['x'], { type: 'text/csv' }), 'x.csv')).rejects.toThrow('cannot add')
    expect(kindOfMediaType('video/mp4; codecs=avc1')).toBe('video')
    expect(readableSize(2_100_000)).toBe('2.1 MB')
  })
})
