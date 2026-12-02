import { describe, expect, it } from 'vitest'
import { jpegWithoutLocation, withoutLocation } from './exif'

/** A segment: marker, then a big-endian length that counts itself. */
function segment(marker: number, body: number[]): number[] {
  const length = body.length + 2
  return [0xFF, marker, length >> 8, length & 0xFF, ...body]
}

const ascii = (text: string) => [...text].map(c => c.charCodeAt(0))

/** Exif with IFD0 holding the orientation and a pointer to a GPS IFD that names a latitude, little-endian. */
function exif(orientation: number): number[] {
  const tiff = [0x49, 0x49, 42, 0, 8, 0, 0, 0]
  const ifd0 = [2, 0, 0x12, 0x01, 3, 0, 1, 0, 0, 0, orientation, 0, 0, 0, 0x25, 0x88, 4, 0, 1, 0, 0, 0, 38, 0, 0, 0, 0, 0, 0, 0]
  const gps = [1, 0, 1, 0, 2, 0, 2, 0, 0, 0, ...ascii('N'), 0, 0, 0, 0, 0, 0, 0]
  return [...ascii('Exif'), 0, 0, ...tiff, ...ifd0, ...gps]
}

const PICTURE = [0xFF, 0xDA, 0, 4, 1, 2, 9, 9, 9, 0xFF, 0xD9]

function jpeg(...segments: number[][]): Uint8Array {
  return new Uint8Array([0xFF, 0xD8, ...segments.flat(), ...PICTURE])
}

const has = (bytes: Uint8Array, text: string) => new TextDecoder('latin1').decode(bytes).includes(text)

describe('photos without where they were taken', () => {
  it('drops Exif, XMP and IPTC, and keeps the other segments and the picture byte for byte', () => {
    const jfif = segment(0xE0, [...ascii('JFIF'), 0, 1, 1])
    const xmp = segment(0xE1, [...ascii('http://ns.adobe.com/xap/1.0/'), 0, ...ascii('<exif:GPSLatitude>51,3N')])
    const iptc = segment(0xED, ascii('Photoshop 3.0 Sublocation Brussels'))
    const table = segment(0xDB, [0, 1, 2, 3])
    const clean = jpegWithoutLocation(jpeg(jfif, segment(0xE1, exif(1)), xmp, iptc, table))!
    expect([...clean]).toEqual([0xFF, 0xD8, ...jfif, ...table, ...PICTURE])
    expect(has(clean, 'GPS')).toBe(false)
    expect(has(clean, 'Brussels')).toBe(false)
  })

  it('keeps an orientation other than upright, in an Exif block of its own and nothing else', () => {
    const clean = jpegWithoutLocation(jpeg(segment(0xE1, exif(6))))!
    expect(has(clean, 'Exif')).toBe(true)
    const view = new DataView(clean.buffer)
    expect(view.getUint16(2)).toBe(0xFFE1)
    expect(view.getUint16(22)).toBe(0x0112)
    expect(view.getUint16(30)).toBe(6)
    expect(view.getUint16(4)).toBe(34)
    expect([...clean.subarray(2 + 36)]).toEqual(PICTURE)
  })

  it('reads nothing it cannot follow: not a JPEG, or a segment running past the end', () => {
    expect(jpegWithoutLocation(new Uint8Array([0x89, 0x50, 0x4E, 0x47]))).toBeUndefined()
    expect(jpegWithoutLocation(new Uint8Array([0xFF, 0xD8, 0xFF, 0xE1, 0x40, 0x00, 1, 2]))).toBeUndefined()
  })

  it('ends at the main image, dropping a second image after it that names a place', () => {
    const trailer = [0xFF, 0xD8, ...segment(0xE1, exif(1)), ...PICTURE]
    const clean = jpegWithoutLocation(new Uint8Array([...jpeg(), ...trailer]))!
    expect([...clean]).toEqual([0xFF, 0xD8, ...PICTURE])
    expect(has(clean, 'Exif')).toBe(false)
  })

  it('drops MPF, vendor APPn and comments, and keeps the colour profile and Adobe block', () => {
    const icc = segment(0xE2, [...ascii('ICC_PROFILE'), 0, 1, 1, 7, 7])
    const adobe = segment(0xEE, [...ascii('Adobe'), 0, 100])
    const mpf = segment(0xE2, [...ascii('MPF'), 0, 1, 2])
    const vendor = segment(0xE4, ascii('Samsung Brussels'))
    const comment = segment(0xFE, ascii('Taken in Brussels'))
    const clean = jpegWithoutLocation(jpeg(icc, mpf, vendor, comment, adobe))!
    expect([...clean]).toEqual([0xFF, 0xD8, ...icc, ...adobe, ...PICTURE])
  })

  it('reads a progressive image to its end: stuffed bytes, restarts, more tables and scans, a comment between scans', () => {
    const firstScan = [0xFF, 0xDA, 0, 4, 1, 2, 5, 0xFF, 0x00, 6, 0xFF, 0xD0, 7]
    const between = segment(0xFE, ascii('Brussels'))
    const table = segment(0xC4, [0, 1])
    const secondScan = [0xFF, 0xDA, 0, 4, 3, 4, 8, 8, 0xFF, 0xD9]
    const clean = jpegWithoutLocation(new Uint8Array([0xFF, 0xD8, ...firstScan, ...between, ...table, ...secondScan, 1, 2, 3]))!
    expect([...clean]).toEqual([0xFF, 0xD8, ...firstScan, ...table, ...secondScan])
  })

  it('puts the kept orientation after the JFIF header', () => {
    const jfif = segment(0xE0, [...ascii('JFIF'), 0, 1, 1])
    const clean = jpegWithoutLocation(jpeg(jfif, segment(0xE1, exif(6))))!
    expect([...clean.subarray(0, 2 + jfif.length)]).toEqual([0xFF, 0xD8, ...jfif])
    expect(new DataView(clean.buffer).getUint16(2 + jfif.length)).toBe(0xFFE1)
  })

  it('reads nothing without an end to the picture', () => {
    expect(jpegWithoutLocation(new Uint8Array([0xFF, 0xD8, 0xFF, 0xDA, 0, 4, 1, 2, 9, 9]))).toBeUndefined()
  })

  it('keeps a GIF as it is, so an animation keeps moving', async () => {
    const gif = new File([new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61])], 'wave.gif', { type: 'image/gif' })
    expect(await withoutLocation(gif)).toBe(gif)
  })

  it('hands back a JPEG file of the same name without the location', async () => {
    const file = new File([jpeg(segment(0xE1, exif(1))) as BlobPart], 'IMG_0001.jpg', { type: 'image/jpeg' })
    const clean = await withoutLocation(file)
    expect(clean.name).toBe('IMG_0001.jpg')
    expect(clean.type).toBe('image/jpeg')
    expect(has(new Uint8Array(await clean.arrayBuffer()), 'Exif')).toBe(false)
  })
})
