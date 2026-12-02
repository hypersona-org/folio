/**
 * A photo from a phone's camera usually says where it was taken: GPS in its Exif block, sometimes in XMP or IPTC too.
 * Before Folio stores one, it keeps the picture and its orientation and drops the rest of that metadata, so a deck
 * shared later does not tell anyone where the person stood.
 */

const SOI = 0xFFD8
const APP0 = 0xE0
const APP1 = 0xE1
const APP2 = 0xE2
const APP14 = 0xEE
const APP15 = 0xEF
const COM = 0xFE
const SOS = 0xDA
const EOI = 0xD9

const startsWith = (body: Uint8Array, text: string) => [...text].every((c, i) => body[i] === c.charCodeAt(0))

/**
 * Whether a segment may stay. An allow list: the JFIF header, the colour profile and Adobe's colour transform are kept,
 * every other APPn (Exif, XMP, MPF, IPTC, vendor blocks) and every comment goes. Segments that describe the picture
 * itself (tables, frame, restart interval) stay.
 */
function keeps(marker: number, body: Uint8Array): boolean {
  if (marker === COM) return false
  if (marker < APP0 || marker > APP15) return true
  if (marker === APP0) return startsWith(body, 'JFIF\0')
  if (marker === APP2) return startsWith(body, 'ICC_PROFILE\0')
  if (marker === APP14) return startsWith(body, 'Adobe')
  return false
}

/** Reads the Exif orientation (1 to 8) from an APP1 segment's body, or undefined. */
function orientationIn(body: DataView): number | undefined {
  // "Exif\0\0", then a TIFF header: byte order, 42, offset of IFD0.
  if (body.byteLength < 14 || body.getUint32(0) !== 0x45786966 || body.getUint16(4) !== 0) return undefined
  const tiff = 6
  const order = body.getUint16(tiff)
  if (order !== 0x4949 && order !== 0x4D4D) return undefined
  const little = order === 0x4949
  const ifd = tiff + body.getUint32(tiff + 4, little)
  if (ifd + 2 > body.byteLength) return undefined
  const count = body.getUint16(ifd, little)
  for (let i = 0; i < count; i++) {
    const entry = ifd + 2 + i * 12
    if (entry + 12 > body.byteLength) return undefined
    if (body.getUint16(entry, little) === 0x0112) {
      const value = body.getUint16(entry + 8, little)
      return value >= 1 && value <= 8 ? value : undefined
    }
  }
  return undefined
}

/** An APP1 segment holding only an Exif orientation, so the photo still shows the right way up. */
function orientationSegment(orientation: number): Uint8Array {
  const bytes = new Uint8Array(2 + 2 + 6 + 8 + 2 + 12 + 4)
  const view = new DataView(bytes.buffer)
  view.setUint16(0, 0xFF00 | APP1)
  view.setUint16(2, bytes.length - 2)
  bytes.set([0x45, 0x78, 0x69, 0x66, 0, 0], 4)
  view.setUint16(10, 0x4D4D)
  view.setUint16(12, 42)
  view.setUint32(14, 8)
  view.setUint16(18, 1)
  view.setUint16(20, 0x0112)
  view.setUint16(22, 3)
  view.setUint32(24, 1)
  view.setUint16(28, orientation)
  view.setUint32(32, 0)
  return bytes
}

/**
 * The same JPEG with only the segments `keeps` allows, the orientation, and the picture data up to the main image's
 * end. Anything after that end (a gain map, a preview, a vendor trailer, a motion photo's video) is dropped, since it
 * can carry the location again. Undefined when the bytes are not a JPEG Folio can read to that end.
 */
export function jpegWithoutLocation(bytes: Uint8Array): Uint8Array | undefined {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (bytes.length < 4 || view.getUint16(0) !== SOI) return undefined
  const kept: Uint8Array[] = [bytes.subarray(0, 2)]
  let orientation: number | undefined
  let scanning = false
  let at = 2
  for (;;) {
    if (scanning) {
      // Picture data: a 0xFF in it is followed by 0x00 (a stuffed byte), a restart marker, or fill; anything else is a
      // marker. A progressive image has more tables and scans between its scans.
      let end = at
      for (;;) {
        if (end + 1 >= bytes.length) return undefined
        if (bytes[end] === 0xFF) {
          const next = bytes[end + 1]!
          if (next === 0xFF) { end += 1; continue }
          if (next !== 0x00 && (next < 0xD0 || next > 0xD7)) break
          end += 2
          continue
        }
        end += 1
      }
      kept.push(bytes.subarray(at, end))
      at = end
    }
    if (at + 2 > bytes.length || bytes[at] !== 0xFF) return undefined
    const marker = bytes[at + 1]!
    if (marker === EOI) {
      kept.push(bytes.subarray(at, at + 2))
      break
    }
    if (marker === 0x01) {
      kept.push(bytes.subarray(at, at + 2))
      at += 2
      continue
    }
    if (at + 4 > bytes.length) return undefined
    const length = view.getUint16(at + 2)
    if (marker === 0xD8 || length < 2 || at + 2 + length > bytes.length) return undefined
    const body = bytes.subarray(at + 4, at + 2 + length)
    if (marker === APP1) orientation ??= orientationIn(new DataView(body.buffer, body.byteOffset, body.byteLength))
    if (keeps(marker, body)) kept.push(bytes.subarray(at, at + 2 + length))
    at += 2 + length
    if (marker === SOS) scanning = true
  }
  if (orientation !== undefined && orientation !== 1) {
    // After the JFIF header when there is one, which JFIF readers expect first.
    const afterJfif = kept[1]?.[1] === APP0 ? 2 : 1
    kept.splice(afterJfif, 0, orientationSegment(orientation))
  }
  const out = new Uint8Array(kept.reduce((sum, part) => sum + part.length, 0))
  let offset = 0
  for (const part of kept) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}

/**
 * The picture to store, without where it was taken. A JPEG loses its Exif, XMP and IPTC blocks and keeps its pixels and
 * orientation. A GIF carries no camera data and stays as it is, so an animation keeps moving. Any other picture (PNG,
 * WebP, HEIC) is redrawn, which keeps only the pixels: as a PNG when it may have transparent parts, else as a JPEG.
 * Throws when none of this works, so a picture is never stored with its location.
 */
export async function withoutLocation(picture: File): Promise<File> {
  if (picture.type === 'image/gif') return picture
  if (picture.type === 'image/jpeg') {
    const clean = jpegWithoutLocation(new Uint8Array(await picture.arrayBuffer()))
    if (clean !== undefined) return new File([clean as BlobPart], picture.name, { type: 'image/jpeg' })
  }
  const asPng = picture.type === 'image/png' || picture.type === 'image/webp'
  return redrawn(picture, asPng ? 'image/png' : 'image/jpeg')
}

async function redrawn(picture: File, type: 'image/png' | 'image/jpeg'): Promise<File> {
  const bitmap = await createImageBitmap(picture, { imageOrientation: 'from-image' })
  const canvas = document.createElement('canvas')
  canvas.width = bitmap.width
  canvas.height = bitmap.height
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0)
  bitmap.close()
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, type, 0.9))
  if (blob === null || blob.type !== type) throw new Error('Folio could not prepare this picture')
  const extension = type === 'image/png' ? '.png' : '.jpg'
  return new File([blob], picture.name.replace(/\.[^.]*$/, '') + extension, { type })
}
