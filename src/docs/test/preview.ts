import '@fontsource-variable/inter'
import '@fontsource-variable/bricolage-grotesque'
import '@/style.css'
// The same style sheets, in the same order, as the suite (src/main.ts): the apps share one page, so a class of one
// app's sheet reaches the others, and the preview shows that as the suite does.
import '@/suite/colours.css'
import '@/suite/folio.css'
import '@/tasks/tasks.css'
import '@/tasks/card.css'
import '@/tasks/dnd.css'
import '@/suite/ui.css'
import { createApp } from 'vue'
import { DOCUMENT, ICON, TITLE } from '../vocab'
import { garden } from './garden'
import { docsHarness } from './mount'

// Development only: shows Folio Docs (with `?home`, Home) on the synthetic garden story, without a server or a sign-in. With `?lines` the
// beds are to-do lines that are Folio Tasks to-dos, and one line an agent wrote, as round v56 draws them. With `?long`
// the page goes on for 24 more lines, with `?table` it starts with a wide table, with `?drawing` it holds a drawing, and with `?links` there are more pages to link to.
const { server, home: docs, plan, todos } = garden()
if (new URLSearchParams(window.location.search).has('lines')) {
  const names = ['Order seed potatoes', 'Plant the garlic', 'Dig over bed 2']
  const lines = names.map((name, i) => `- [${i === 2 ? 'x' : ' '}] [${name}](${todos[i]})`).join('\n')
  server.change(plan, { body: `${server.body(plan)}\n${lines}\n- [ ] Clear the gutter on the shed\n` })
}
if (new URLSearchParams(window.location.search).has('long')) {
  const lines = Array.from({ length: 24 }, (_, i) => `Line ${i + 1} of the notes.`)
  server.change(plan, { body: `${server.body(plan)}\n${lines.join('\n\n')}\n` })
}
if (new URLSearchParams(window.location.search).has('table')) {
  const rows = [
    '| # | What | Who | Asked | Price | Starts | Takes | What they said |',
    '| -: | - | - | - | -: | - | - | - |',
    '| 1 | Kitchen cabinets | Maes & Zoon | 12 April | € 8 400 | 7 June | 9 days | Doors in oak cost € 600 more. Keeps the old worktop. |',
    '| 2 | Worktop | Steen Atelier | 14 April | € 1 950 | 18 June | 1 day | Measures again once the cabinets stand. |',
  ]
  server.change(plan, { body: `Three quotes so far.\n\n${rows.join('\n')}\n\nThe bank holds enough.\n` })
}
if (new URLSearchParams(window.location.search).has('drawing')) {
  const code = [
    'flowchart LR', '  A[Throw] --> B[Dry for a week]', '  B --> C{Cracked?}', '  C -- yes --> D[Back to clay]', '  D --> A',
    '  C -- no --> E[First firing]', '  E --> F[Glaze]', '  F --> G([Shelf])',
  ]
  server.change(plan, { body: `A bowl takes about three weeks.\n\n\`\`\`mermaid\n${code.join('\n')}\n\`\`\`\n\nA bowl that dries too fast cracks.\n` })
}
if (new URLSearchParams(window.location.search).has('links')) {
  const pages = [[docs, 'Paint and colours', '🎨'], [server.folder(docs, 'A week in Lisbon'), 'Packing', '🎒'], [docs, 'Seed swap', undefined]] as const
  for (const [folder, title, icon] of pages) {
    const page = server.file(folder, `What to know about ${title.toLowerCase()}.\n`, 'text/markdown', [DOCUMENT])
    server.meta(page, `<${page}> <http://purl.org/dc/terms/conformsTo> <${DOCUMENT}> ; <${TITLE}> "${title}"${icon === undefined ? '' : ` ; <${ICON}> "${icon}"`} .`)
  }
}
// The browser tests (e2e/docs.e2e.ts) play another app that writes in the page.
Object.assign(window, { server, plan })
const home = new URLSearchParams(window.location.search).has('home')
if (!home) window.location.hash = encodeURIComponent(plan)
createApp(docsHarness(server.fetch, undefined, home ? 'home' : 'docs').Harness).mount('#app')
