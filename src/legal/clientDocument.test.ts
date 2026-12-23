import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
// @ts-expect-error The build script is plain JavaScript, run by node after vite build.
import { PAGES, site } from '../../scripts/site.mjs'
import { LEGAL } from './documents'

const made: string[] = []

/** Runs the build's site step on a stand-in page and returns the folder it wrote. */
function built(env: Record<string, string>): string {
  const dist = mkdtempSync(join(tmpdir(), 'folio-site-'))
  made.push(dist)
  writeFileSync(join(dist, 'index.html'), '<head><!-- site:policy --><title>Folio</title></head>')
  site(dist, env)
  return dist
}

const read = (dist: string, name: string) => readFileSync(join(dist, name), 'utf8')
const PRODUCTION = { HYPERSONA_BASE_URL: 'https://app.hypersona.org', PUBLIC_URL: 'https://folio.hypersona.org', CHRONICLE_URL: 'https://chronicle.hypersona.org' }

afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('the site the build writes for GitHub Pages', () => {
  it('names Folio as one client, coming back to its root, with its own terms and privacy notice', () => {
    expect(JSON.parse(read(built(PRODUCTION), 'client.json'))).toMatchObject({
      client_id: 'https://folio.hypersona.org/client.json',
      client_name: 'Folio',
      redirect_uris: ['https://folio.hypersona.org/'],
      logo_uri: 'https://folio.hypersona.org/logo.png',
      tos_uri: 'https://folio.hypersona.org/legal/terms',
      policy_uri: 'https://folio.hypersona.org/legal/privacy',
      grant_types: ['authorization_code', 'refresh_token'],
      token_endpoint_auth_method: 'none',
    })
  })

  it('links pages the app shows', () => {
    const slugs = LEGAL.map(document => document.slug)
    const document = JSON.parse(read(built(PRODUCTION), 'client.json')) as Record<string, string>
    for (const key of ['tos_uri', 'policy_uri']) expect(slugs).toContain(new URL(document[key]!).pathname.replace('/legal/', ''))
  })

  it('tells the page which service to use and where each part and Chronicle run', () => {
    expect(JSON.parse(read(built(PRODUCTION), 'config.json'))).toEqual({
      issuer: 'https://app.hypersona.org',
      parts: {
        tasks: 'https://folio.hypersona.org/tasks',
        docs: 'https://folio.hypersona.org/docs',
        slides: 'https://folio.hypersona.org/slides',
        memories: 'https://folio.hypersona.org/memories',
        chronicle: 'https://chronicle.hypersona.org',
      },
    })
  })

  it('puts a policy in every copy of the page that lets it reach its own files and the one Hypersona service', () => {
    const dist = built(PRODUCTION)
    for (const name of ['index.html', '404.html', ...PAGES.map((page: string) => `${page}.html`)]) {
      const page = read(dist, name)
      expect(page, name).toContain(`connect-src 'self' https://app.hypersona.org;`)
      expect(page, name).toContain(`default-src 'none'`)
      expect(page, name).not.toContain('site:policy')
    }
  })

  it('answers the pages the app shows, the legal ones among them', () => {
    expect(PAGES).toEqual(expect.arrayContaining(['docs', 'slides', 'memories', ...LEGAL.map(document => `legal/${document.slug}`)]))
  })

  it.each([
    ['no service', { PUBLIC_URL: 'https://folio.hypersona.org' }],
    ['no address', { HYPERSONA_BASE_URL: 'https://app.hypersona.org' }],
    ['an address with a path', { ...PRODUCTION, PUBLIC_URL: 'https://folio.hypersona.org/x' }],
    ['a quote that could break out of the policy', { ...PRODUCTION, HYPERSONA_BASE_URL: 'https://a"b' }],
    ['plain http away from this computer', { ...PRODUCTION, PUBLIC_URL: 'http://folio.hypersona.org' }],
  ])('stops with %s', (_, env) => {
    expect(() => built(env as Record<string, string>)).toThrow()
  })
})
