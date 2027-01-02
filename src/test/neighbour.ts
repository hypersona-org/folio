import type { SharedWithMe } from '@hypersona-org/sdk'
import { DECK, DOCUMENT, IMAGE, PERSON, TODO } from '@/docs/vocab'
import { shedPicture, todo } from '@/docs/test/garden'
import { BASE, StandIn } from '@/docs/test/stand-in'

// FIXTURE: another person, Anna, who shares a page, a deck and a list with the connected one. Her storage is a stand-in
// of its own; the list of what is shared and the visit token are answered here. No real person or data, and not
// evidence about the real server: it checks no share and no token.

const DOCS_1 = 'https://shapehub.org/hypersona/docs@1#'

const PAGE = (picture: string, person: string, own: string) => `---
title: Allotment, who does what
icon: 🥕
image: https://folio.hypersona.org/covers/garden.svg
---

# What we agreed

We share the allotment from March to October. [Anna Peeters](${person}) holds the key of the shed.

![The shed roof in November](${picture})

## Who waters when

| Day | Who |
| --- | --- |
| Tuesday | Anna |
| Friday | Jonas |

- [x] Order seed potatoes
- [ ] Mend the gate

> [!NOTE]
> The rain barrel is enough for one week.

<details>
<summary>What to bring</summary>

Gloves, twine and a flask of tea.

</details>

See the [plan of the beds](${own}) and the [weather for growers](https://weather.example/growers).
`

const SLIDES = (picture: string) => `---
marp: true
title: Allotment season 2027
---

# Allotment season 2027

Three beds, one new roof

<!-- Do not forget to thank Jonas. -->

---

## What we grow

- Potatoes in bed 1
- Garlic and beans in bed 2
- Pumpkins in bed 3

---

## The shed

![The shed roof](${picture})
`

export interface Neighbour {
  server: StandIn
  page: string
  deck: string
  list: string
  /** What she shares now: change it as she would. */
  shared: SharedWithMe
  /** The answer to a request that is about her or about sharing, else undefined. */
  answer: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response | undefined>
}

export function neighbour(permission = true): Neighbour {
  const server = new StandIn('persona-2')
  const picture = server.file(server.root, shedPicture(), 'image/png', [IMAGE])
  const person = `${server.file(server.root, '<#it> a <http://www.w3.org/2006/vcard/ns#Individual> ; <http://www.w3.org/2006/vcard/ns#fn> "Anna Peeters" .', 'text/turtle', [PERSON])}#it`
  const other = server.file(server.root, '# Plan of the beds\n', 'text/markdown', [DOCUMENT])
  const page = server.file(server.root, PAGE(picture, person, other), 'text/markdown', [DOCUMENT])
  const deck = server.file(server.root, SLIDES(picture), 'text/markdown', [DECK])
  const list = server.folder(server.root, 'Garden tasks')
  server.file(list, todo('Mend the gate', { due: 0 }), 'text/turtle', [TODO])
  server.file(list, todo('Plant the garlic', { due: 8 }), 'text/turtle', [TODO])
  server.file(list, todo('Clean the water barrel'), 'text/turtle', [TODO])
  server.file(list, todo('Order seed potatoes', { done: true }), 'text/turtle', [TODO])
  const shared: SharedWithMe = {
    permission,
    shared: permission
      ? [{
          storage: `${BASE}/p/${server.persona}/storage`,
          from: { handle: 'anna' },
          things: [
            { scope: 'item', item: page, kinds: [`${DOCS_1}Document`], title: 'Allotment, who does what' },
            { scope: 'collection', collection: list, kinds: ['https://shapehub.org/hypersona/todo@1#Todo'], title: 'Garden tasks' },
            { scope: 'item', item: deck, kinds: [`${DOCS_1}Deck`], title: 'Allotment season 2027' },
          ],
        }]
      : [],
  }
  const says = (body: unknown) => new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } })
  const it: Neighbour = {
    server, page, deck, list, shared,
    async answer(input, init) {
      const url = input instanceof Request ? input.url : String(input)
      if (url === `${BASE}/.well-known/oauth-authorization-server`) {
        return says({ issuer: BASE, authorization_endpoint: `${BASE}/authorize`, token_endpoint: `${BASE}/token`, shared_with_me_supported: true })
      }
      if (url === `${BASE}/token`) return says({ access_token: 'synthetic-visit', token_type: 'Bearer', expires_in: 300 })
      if (url.endsWith('/shared-with-me')) return says(it.shared)
      return url.startsWith(`${BASE}/p/${server.persona}/`) ? server.fetch(input, init) : undefined
    },
  }
  return it
}
