import '@fontsource-variable/inter'
import '@fontsource-variable/bricolage-grotesque'
import '@/style.css'
import '@/suite/colours.css'
import '@/suite/folio.css'
import '@/tasks/tasks.css'
import '@/tasks/card.css'
import '@/tasks/dnd.css'
import '@/slides/slides.css'
import '@/suite/ui.css'
import { OAuthSession } from '@hypersona-org/sdk'
import { createApp } from 'vue'
import App from '@/App.vue'
import { garden } from '@/docs/test/garden'
import { BASE, PERSONA } from '@/docs/test/stand-in'
import { neighbour } from './neighbour'

// Development only: the whole of Folio, already connected, on the synthetic garden story, for the browser tests with
// more than one tab (e2e/disconnect.e2e.ts). Each tab has a stand-in server of its own, with the same story on it. What
// Folio keeps on the device, its tabs and its locks are the browser's own.
const origin = window.location.origin
const { server } = garden()
/** With `?shared` in the page's first address, Anna shares a page, a deck and a list, and `?shared=off` has it turned off. */
const sharing = new URLSearchParams(window.location.search).get('shared') ?? window.sessionStorage.getItem('suite-test.shared') ?? undefined
if (sharing !== undefined) window.sessionStorage.setItem('suite-test.shared', sharing)
const anna = sharing === undefined ? undefined : neighbour(sharing !== 'off')
Object.assign(window, { server, anna })

const answer: typeof fetch = async (input, init) => {
  server.offline = !navigator.onLine
  if (String(input) !== '/config.json') return (navigator.onLine ? await anna?.answer(input, init) : undefined) ?? server.fetch(input, init)
  return new Response(JSON.stringify({ issuer: BASE, parts: Object.fromEntries(['tasks', 'docs', 'slides', 'memories'].map(part => [part, `${origin}/${part}`])) }), { headers: { 'Content-Type': 'application/json' } })
}

/** The connection as the SDK keeps it, noted once for all tabs, so a disconnect ends it. */
const CONNECTED = 'suite-test.connected'
if (window.localStorage.getItem(CONNECTED) === null) {
  window.localStorage.setItem(CONNECTED, 'yes')
  const session = new OAuthSession({ issuer: BASE, clientId: `${origin}/client.json`, redirectUri: `${origin}/` }) as unknown as { key: () => string }
  window.localStorage.setItem(session.key(), JSON.stringify({
    current: { accessToken: 'synthetic', tokenType: 'Bearer', expiresAt: Date.now() + 3_600_000 },
    found: { subject: `${BASE}/cid/${PERSONA}`, storage: `${BASE}/p/${PERSONA}/storage`, name: 'Personal' },
  }))
}
window.localStorage.setItem('folio.tasks.view', 'list')
createApp(App, { fetch: answer, refreshMs: 0 }).mount('#app')
