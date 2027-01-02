import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import FolioMark from './FolioMark.vue'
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

  it('opens each part of the person\'s own from a shortcut, and Home without one', () => {
    expect(PATHS.home).toBe(manifest.start_url)
    expect(manifest.shortcuts.map(shortcut => shortcut.url).sort()).toEqual(Object.values(PATHS).filter(path => path !== PATHS.home && path !== PATHS.shared).sort())
  })

  it('lists icons that are in the build, a maskable one among them, and the page and client find theirs', () => {
    for (const icon of manifest.icons) expect(existsSync(join(PUBLIC, icon.src)), icon.src).toBe(true)
    expect(manifest.icons.map(icon => icon.sizes)).toEqual(expect.arrayContaining(['192x192', '512x512']))
    expect(manifest.icons.some(icon => icon.purpose === 'maskable')).toBe(true)
    for (const file of ['icon.svg', 'apple-touch-icon.png', 'logo.png']) expect(existsSync(join(PUBLIC, file)), file).toBe(true)
  })

  it('draws the mark of the app in the favicon and the app icon, on the background of the padded icons', () => {
    const cards = (svg: string) => [...svg.matchAll(/fill="(#\w+)" transform="([^"]+)"/g)].map(match => `${match[1]} ${match[2]}`)
    const mark = cards(mount(FolioMark).html())
    expect(mark).toHaveLength(3)
    const icon = readFileSync(join(PUBLIC, 'icons/folio.svg'), 'utf8')
    expect(cards(icon)).toEqual(mark)
    expect(readFileSync(join(PUBLIC, 'icon.svg'), 'utf8')).toBe(icon)
    expect(readFileSync(join(PUBLIC, 'apple-touch-icon.png'))).toEqual(readFileSync(join(PUBLIC, 'icons/folio-apple-180.png')))
    expect(readFileSync(join(PUBLIC, 'logo.png'))).toEqual(readFileSync(join(PUBLIC, 'icons/folio-192.png')))
  })
})
