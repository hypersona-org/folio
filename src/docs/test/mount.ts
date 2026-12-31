import { defineComponent, h, provide, reactive } from 'vue'
import type { Client, OAuthSession } from '@hypersona-org/sdk'
import { createClient } from '@hypersona-org/sdk'
import type { Config, Persona } from '@/session'
import { PARTS } from '@/suite/parts'
import type { Suite } from '@/suite/suite'
import { SUITE } from '@/suite/suite'
import HomeApp from '@/home/HomeApp.vue'
import DocsApp from '../DocsApp.vue'
import type { LibraryOptions } from '../library'
import { BASE, PERSONA } from './stand-in'

// FIXTURE: Folio Docs, or Home over the same story, as App.vue mounts it, with the suite's shared state, against a stand-in `fetch`.


/** `sync` replaces where the device copies and the outbox are kept; the preview leaves it to the browser. */
export function docsHarness(fetchImpl: typeof fetch, sync?: LibraryOptions['sync'], part: 'docs' | 'home' = 'docs') {
  const config: Config = { issuer: BASE, part, parts: { tasks: 'http://tasks.test', docs: 'http://docs.test', slides: 'http://slides.test', chronicle: 'http://chronicle.test' } }
  const persona: Persona = { id: PERSONA, name: 'Personal', storage: `${BASE}/p/${PERSONA}/storage` }
  const session = { token: () => 'synthetic' } as unknown as OAuthSession
  const client: Client = createClient({ base: BASE, persona: PERSONA, fetch: fetchImpl })
  const lostCalls: boolean[] = []
  const finishes: Parameters<Suite['beforeDisconnect']>[0][] = []
  const suite = reactive({
    config, session, persona, part: PARTS[part], lost: false, busy: false,
    lose: (onScreen: boolean) => {
      lostCalls.push(onScreen)
      suite.lost = true
    },
    fail: (error: unknown) => {
      throw error
    },
    connect: () => undefined,
    another: () => undefined,
    manage: () => undefined,
    disconnect: () => undefined,
    onDisconnect: () => undefined,
    beforeDisconnect: (finish: typeof finishes[number]) => {
      finishes.push(finish)
    },
  }) as unknown as Suite & { lost: boolean }
  const Harness = defineComponent({
    setup() {
      provide(SUITE, suite)
      return () => h('div', { class: `app folio-part part-${part}` }, [h(part === 'home' ? HomeApp : DocsApp, { config, session, client, persona, fetch: fetchImpl, ...(sync === undefined ? {} : { sync }) })])
    },
  })
  return { Harness, suite, lostCalls, finishes }
}
