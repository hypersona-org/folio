import { DECK, DOCUMENT, HOME, IMAGE, PERSON, SUGGESTION, TASKS_HOME, TODO } from '../vocab'
import { StandIn } from './stand-in'

// FIXTURE: the synthetic story of the approved frames: a garden plan that mentions Anna Peeters, and two changes an
// agent suggested. The page links four to-dos of the "Garden tasks" list in Folio Tasks and the deck "Allotment season
// 2027" from Folio Slides. No real person or data.

/** A small synthetic picture of a shed on a hill, drawn for the fixture. */
const SHED_PNG = 'iVBORw0KGgoAAAANSUhEUgAAADAAAAAgCAIAAADbtmxLAAAAV0lEQVR4nGPYd/31oEIMA+6CUQeNOmjUQaMOGmgXjDpo1EEg9KI9ExcaddCog+juoIpVeZQgPE5BRgFN3kSiUQeNOAfhQcQ7YtRBow4addCog0YdhAcBAHWUEckdZiG9AAAAAElFTkSuQmCC'

export const shedPicture = () => new Blob([Uint8Array.from(atob(SHED_PNG), c => c.charCodeAt(0))], { type: 'image/png' })

export const PLAN = `This year the allotment gets three beds instead of two, and the shed finally gets a new roof before March.

Plan the beds with [Anna Peeters](ANNA) on Saturday, then order the seed potatoes.

## Beds
`

/** A to-do as Folio Tasks stores it, in Turtle: `due` is days from now. */
export function todo(name: string, options: { due?: number, done?: boolean } = {}): string {
  const schema = 'https://schema.org/'
  const xsd = 'http://www.w3.org/2001/XMLSchema#dateTime'
  const day = (days: number) => {
    const date = new Date()
    return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days).toISOString()
  }
  return `<> a <${schema}Action> ; <${schema}name> ${JSON.stringify(name)} ;
    <${schema}actionStatus> <${schema}${options.done ? 'Completed' : 'Potential'}ActionStatus> ;
    <${schema}dateCreated> "${day(-3)}"^^<${xsd}>${options.due === undefined ? '' : ` ; <${schema}scheduledTime> "${day(options.due)}"^^<${xsd}>`} .`
}

export function garden(): { server: StandIn, home: string, plan: string, anna: string, shed: string, todos: string[], other: string, deck: string, otherDeck: string } {
  const server = new StandIn()
  const toDos = server.folder(server.root, TASKS_HOME)
  const gardenTasks = server.folder(toDos, 'Garden tasks')
  const todos = [
    server.file(gardenTasks, todo('Order seed potatoes', { due: 2 }), 'text/turtle', [TODO]),
    server.file(gardenTasks, todo('Plant the garlic', { due: 8 }), 'text/turtle', [TODO]),
    server.file(gardenTasks, todo('Dig over bed 2', { done: true }), 'text/turtle', [TODO]),
    server.file(gardenTasks, todo('Fix the rain barrel tap'), 'text/turtle', [TODO]),
  ]
  const other = server.file(server.folder(toDos, 'Lisbon in May'), todo('Book the train to Lisbon', { due: 20 }), 'text/turtle', [TODO])
  const slides = server.folder(server.root, 'Slides')
  const deck = server.file(slides, '---\nmarp: true\n---\n\n# Allotment season 2027\n', 'text/markdown', [DECK])
  server.meta(deck, `<${deck}> <http://purl.org/dc/terms/conformsTo> <${DECK}> ; <http://purl.org/dc/terms/title> "Allotment season 2027" .`)
  const otherDeck = server.file(slides, '# Home renovation budget\n', 'text/markdown', [DECK])
  server.meta(otherDeck, `<${otherDeck}> <http://purl.org/dc/terms/conformsTo> <${DECK}> ; <http://purl.org/dc/terms/title> "Home renovation budget" .`)
  const home = server.folder(server.root, HOME)
  const gardenFolder = server.folder(home, 'Garden')
  server.folder(home, 'Home renovation')
  server.folder(home, 'Lisbon in May')
  const annaRecord = server.file(server.root, `<#it> a <http://www.w3.org/2006/vcard/ns#Individual> ; <http://www.w3.org/2006/vcard/ns#fn> "Anna Peeters" .`, 'text/turtle', [PERSON])
  const anna = `${annaRecord}#it`
  server.file(server.root, `<#it> a <http://www.w3.org/2006/vcard/ns#Individual> ; <http://www.w3.org/2006/vcard/ns#fn> "Jonas Willems" .`, 'text/turtle', [PERSON])
  const plan = server.file(gardenFolder, PLAN.replace('ANNA', anna), 'text/markdown', [DOCUMENT])
  server.meta(plan, `<${plan}> <http://purl.org/dc/terms/conformsTo> <${DOCUMENT}> ; <http://purl.org/dc/terms/title> "Garden plan for spring" ; <https://schema.org/mentions> ${[anna, ...todos, deck].map(iri => `<${iri}>`).join(', ')} .`)
  const tasks = server.file(gardenFolder, '# Shed checklist\n\n- [ ] Measure the roof\n', 'text/markdown', [DOCUMENT])
  server.meta(tasks, `<${tasks}> <http://purl.org/dc/terms/conformsTo> <${DOCUMENT}> ; <http://purl.org/dc/terms/title> "Shed checklist" .`)
  const shed = server.file(server.root, shedPicture(), 'image/png', [IMAGE])
  server.meta(shed, `<${shed}> <http://purl.org/dc/terms/conformsTo> <${IMAGE}> ; <http://purl.org/dc/terms/title> "shed-roof.png" ; <http://purl.org/dc/terms/description> "The shed roof in November" .`)
  const now = Date.now()
  const doc = 'https://hypersona.org/ns/docs#'
  server.file(server.root, `<#it> a <${doc}Suggestion> ; <https://schema.org/about> <${plan}> ;
    <${doc}before> "before March" ; <${doc}after> "in February, when Anna's spare tiles arrive" ; <${doc}author> "Claude" ;
    <https://schema.org/description> "Moves the roof to February, because Anna said on Tuesday her spare tiles come then." ;
    <https://schema.org/dateCreated> "${new Date(now - 2 * 60000).toISOString()}"^^<http://www.w3.org/2001/XMLSchema#dateTime> .`, 'text/turtle', [SUGGESTION])
  server.file(server.root, `<#it> a <${doc}Suggestion> ; <https://schema.org/about> <${plan}> ;
    <${doc}anchor> "then order the seed potatoes." ;
    <${doc}after> "## Watering while I am in Lisbon\\n\\nFrom 12 to 19 May Anna waters beds 1 and 2 on Tuesday and Friday. The rain barrel by the shed is enough for one week." ;
    <${doc}author> "Claude" ; <https://schema.org/description> "Adds who waters the beds while you are away." ;
    <https://schema.org/dateCreated> "${new Date(now - 60000).toISOString()}"^^<http://www.w3.org/2001/XMLSchema#dateTime> .`, 'text/turtle', [SUGGESTION])
  return { server, home, plan, anna, shed, todos, other, deck, otherDeck }
}
