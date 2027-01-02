/** The kinds and terms Folio Docs reads and writes. All of them ship with the server (packages docs, files, people). */
export const DOCS = 'https://hypersona.org/shapehub/docs@1.0.0#'
/**
 * The kind Docs asks Hypersona for. A grant covers every version with the same major, so asking for 1.0.0 keeps the
 * grants people gave before 1.1.0 enough: a grant records the version asked for, and asking for another one would show
 * them the approval page again.
 */
export const DOCUMENT = `${DOCS}Document`
/**
 * The version Docs writes a page as: 1.1.0 declares the icon and cover, and keeps them in the file too (THU-1181), and
 * 1.3.0 which page it is in.
 */
export const PAGE = 'https://hypersona.org/shapehub/docs@1.3.0#Document'
export const SUGGESTION = `${DOCS}Suggestion`
/** Folio Slides decks: Docs reads their titles only, to link a page to one. */
export const DECK = `${DOCS}Deck`
/** Folio Tasks to-dos, in the version Tasks writes, and the earlier versions another app may have written. */
export const TODO = 'https://hypersona.org/shapehub/todo@1.4.0#Todo'
export const EARLIER_TODOS = [
  'https://hypersona.org/shapehub/todo/1.3.0#Todo',
  'https://hypersona.org/shapehub/todo/1.2.0#Todo',
  'https://hypersona.org/shapehub/todo/1.1.0#Todo',
  'https://hypersona.org/shapehub/todo/1.0.0#Todo',
]
export const IMAGE = 'https://hypersona.org/shapehub/files@1.0.0#Image'
export const PERSON = 'https://hypersona.org/shapehub/people@1.0.0#Person'

/** Classes and predicates. */
export const DOC = 'https://hypersona.org/ns/docs#'
export const RDF_TYPE = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type'
export const CONFORMS_TO = 'http://purl.org/dc/terms/conformsTo'
export const TITLE = 'http://purl.org/dc/terms/title'
export const SCHEMA = 'https://schema.org/'
export const MENTIONS = `${SCHEMA}mentions`
/** A page's cover picture and its icon (round v126), declared in docs 1.1.0. */
export const COVER = `${SCHEMA}image`
export const ICON = `${DOC}icon`
/** The page a page is in, and its place among the others there, declared in docs 1.3.0. */
export const INSIDE = `${DOC}page`
export const POSITION = `${SCHEMA}position`
export const VCARD = 'http://www.w3.org/2006/vcard/ns#'
export const XSD_DATETIME = 'http://www.w3.org/2001/XMLSchema#dateTime'

/** The container the app keeps its folders and pages in, at the storage root. */
export const HOME = 'Docs'
/** The title of the folder Folio Tasks keeps its lists in when Hypersona has no home folder for to-dos yet. */
export const TASKS_HOME = 'To-dos'
