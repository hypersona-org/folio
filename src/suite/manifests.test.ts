import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { PARTS, PATHS } from './parts'

// Folio installs as one app: public/manifest.webmanifest, with a shortcut to each part.
const PUBLIC = join(import.meta.dirname, '..', '..', 'public')
const manifest = JSON.parse(readFileSync(join(PUBLIC, 'manifest.webmanifest'), 'utf8')) as {
  name: string, icons: { src: string, sizes: string, purpose?: string }[], shortcuts: { name: string, url: string }[]
} & Record<string, unknown>

describe('the app manifest', () => {
  it('is named Folio and opens at the root of its own host', () => {
    expect(manifest.name).toBe('Folio')
    expect(manifest).toMatchObject({ id: '/', start_url: '/', scope: '/', display: 'standalone' })
  })

  it('takes the page colour of Folio for its splash and its bar', () => {
    expect(manifest.background_color).toBe(PARTS.tasks.background)
    expect(manifest.theme_color).toBe(PARTS.tasks.background)
  })

  it('opens each part from a shortcut', () => {
    expect(manifest.shortcuts.map(shortcut => shortcut.url).sort()).toEqual(Object.values(PATHS).sort())
  })

  it('lists icons that are in the build, a maskable one among them, and the page and client find theirs', () => {
    for (const icon of manifest.icons) expect(existsSync(join(PUBLIC, icon.src)), icon.src).toBe(true)
    expect(manifest.icons.map(icon => icon.sizes)).toEqual(expect.arrayContaining(['192x192', '512x512']))
    expect(manifest.icons.some(icon => icon.purpose === 'maskable')).toBe(true)
    for (const file of ['icon.svg', 'apple-touch-icon.png', 'logo.png']) expect(existsSync(join(PUBLIC, file)), file).toBe(true)
  })
})
