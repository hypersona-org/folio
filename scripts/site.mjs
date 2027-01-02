// Turns the build in dist/ into the site GitHub Pages serves at Folio's address. Run after `vite build`.
//
// GitHub Pages serves files as they are: no per-host documents, no headers, no fallback to the page. So the build
// writes what the container used to write when it started:
//   /config.json    the Hypersona service to connect to, and where each app of the suite runs
//   /client.json    Folio's client ID document: its name, logo, terms, privacy notice and redirect address
//   the content security policy, as a meta tag in every copy of the page
//   a copy of the page at every address the app answers (/docs, /slides, /legal/terms ...), so those answer 200,
//   and at /404.html for any other address under the app
//
// From the environment:
//   HYPERSONA_BASE_URL  the Hypersona service, for example https://app.hypersona.org
//   PUBLIC_URL          the address Folio is served at, for example https://folio.hypersona.org
//   CHRONICLE_URL       where Chronicle runs, for the link to it (optional)
// Without the first two it stops, so a build never names the wrong service.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ADDRESS = /^(https:\/\/[A-Za-z0-9.-]+(:[0-9]+)?|http:\/\/localhost(:[0-9]+)?)$/

/** An address is https, or http on localhost for a local run, with no path and no trailing slash. */
export function address(name, value) {
  if (typeof value !== 'string' || !ADDRESS.test(value)) {
    throw new Error(`${name} must be an address like https://host, without a path or a trailing slash`)
  }
  return value
}

/** The pages the app shows at their own address, besides the root. The legal ones need no connection. */
export const PAGES = ['tasks', 'docs', 'slides', 'memories', 'shared', 'legal/terms', 'legal/privacy', 'legal/providers']

/** The policy of every page: its own files, and the one Hypersona service. Nothing else. */
export function policy(issuer) {
  return [
    "default-src 'none'",
    "script-src 'self'",
    "style-src 'self'",
    "font-src 'self'",
    "img-src 'self' data: blob:",
    'media-src blob:',
    `connect-src 'self' ${issuer}`,
    "manifest-src 'self'",
    "worker-src 'self'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ')
}

export function config({ issuer, url, chronicle }) {
  return {
    issuer,
    parts: {
      tasks: `${url}/tasks`,
      docs: `${url}/docs`,
      slides: `${url}/slides`,
      memories: `${url}/memories`,
      ...(chronicle === undefined ? {} : { chronicle }),
    },
  }
}

/**
 * Folio's client ID document. Hypersona shows the logo and links the two documents on its consent screen, in Apps &
 * agents and on ShapeHub. They are the short Folio documents in legal/, which the app shows at /legal/{name}.
 */
export function client(url) {
  return {
    client_id: `${url}/client.json`,
    client_name: 'Folio',
    client_uri: `${url}/`,
    logo_uri: `${url}/logo.png`,
    tos_uri: `${url}/legal/terms`,
    policy_uri: `${url}/legal/privacy`,
    redirect_uris: [`${url}/`],
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    token_endpoint_auth_method: 'none',
    scope: 'openid',
  }
}

/** The page with its policy in place of the marker. Fails when the marker is gone, so no page goes out without one. */
export function withPolicy(html, issuer) {
  const marker = '<!-- site:policy -->'
  if (!html.includes(marker)) throw new Error('index.html has no <!-- site:policy --> marker')
  return html.replace(marker, `<meta http-equiv="Content-Security-Policy" content="${policy(issuer)}" />`)
}

export function site(dist, env) {
  const issuer = address('HYPERSONA_BASE_URL', env.HYPERSONA_BASE_URL)
  const url = address('PUBLIC_URL', env.PUBLIC_URL)
  const chronicle = env.CHRONICLE_URL ? address('CHRONICLE_URL', env.CHRONICLE_URL) : undefined
  const json = value => `${JSON.stringify(value, null, 2)}\n`
  writeFileSync(join(dist, 'config.json'), json(config({ issuer, url, chronicle })))
  writeFileSync(join(dist, 'client.json'), json(client(url)))
  const page = withPolicy(readFileSync(join(dist, 'index.html'), 'utf8'), issuer)
  writeFileSync(join(dist, 'index.html'), page)
  writeFileSync(join(dist, '404.html'), page)
  for (const name of PAGES) {
    mkdirSync(dirname(join(dist, `${name}.html`)), { recursive: true })
    writeFileSync(join(dist, `${name}.html`), page)
  }
  // Pages would otherwise run the files through Jekyll, which leaves out names that start with an underscore.
  writeFileSync(join(dist, '.nojekyll'), '')
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dist = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist')
  if (!process.env.HYPERSONA_BASE_URL && !process.env.PUBLIC_URL) {
    // A local `npm run build` for vite preview: keep public/config.json, which names the local server.
    console.log('site: HYPERSONA_BASE_URL and PUBLIC_URL are not set, so dist/ stays a local build')
    writeFileSync(join(dist, 'index.html'), readFileSync(join(dist, 'index.html'), 'utf8').replace('<!-- site:policy -->', ''))
    copyFileSync(join(dist, 'index.html'), join(dist, '404.html'))
  }
  else {
    site(dist, process.env)
  }
}
