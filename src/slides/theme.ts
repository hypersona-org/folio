// The Folio Slides themes for Marp, as strings: Marp reads a theme from CSS text. Paper is the theme of Figma v45
// (384:10974); Night and Studio and the layout classes are Figma v67. `folio`, the name decks had before there were
// themes, stays as Paper so older decks look as they did.

interface Colours {
  bg: string
  fg: string
  muted: string
  line: string
  card: string
  accent: string
  cover: string
  coverFg: string
  coverMuted: string
  sun: string
}

const PAPER: Colours = { bg: '#fbf8f3', fg: '#37352f', muted: '#a5a29c', line: '#e9e9e7', card: '#fff', accent: '#b23a68', cover: '#1f1b2e', coverFg: '#fff', coverMuted: 'rgba(255, 255, 255, 0.6)', sun: '#f2b84b' }
const NIGHT: Colours = { bg: '#1e1b2b', fg: '#f4f1ea', muted: 'rgba(244, 241, 234, 0.55)', line: 'rgba(244, 241, 234, 0.2)', card: '#2a2639', accent: '#f2b84b', cover: '#12101b', coverFg: '#fff', coverMuted: 'rgba(255, 255, 255, 0.6)', sun: '#f2b84b' }
const STUDIO: Colours = { bg: '#fff', fg: '#1d2433', muted: '#8a90a0', line: '#e3e6ec', card: '#fff', accent: '#2e6fd8', cover: '#2e6fd8', coverFg: '#fff', coverMuted: 'rgba(255, 255, 255, 0.75)', sun: '#fff' }
const GLAZE: Colours = { bg: '#103f3a', fg: '#fbf3e4', muted: 'rgba(251, 243, 228, 0.66)', line: 'rgba(251, 243, 228, 0.22)', card: '#1a4d47', accent: '#f0b64f', cover: '#103f3a', coverFg: '#fbf3e4', coverMuted: 'rgba(251, 243, 228, 0.7)', sun: '#f0b64f' }
const CLAY: Colours = { bg: '#b04a26', fg: '#fff6ec', muted: 'rgba(255, 246, 236, 0.8)', line: 'rgba(255, 246, 236, 0.28)', card: '#bf5933', accent: '#ffd37a', cover: '#b04a26', coverFg: '#fff6ec', coverMuted: 'rgba(255, 246, 236, 0.85)', sun: '#ffd37a' }

function themeCss(name: string, c: Colours): string {
  return `/* @theme ${name} */
/* The Folio Slides theme (Figma v45, 384:10974). A slide is 1280 by 720, so every measure here is the frame's
   660 by 372 slide scaled by 1280 / 660. */

@import 'default';

section {
  width: 1280px;
  height: 720px;
  box-sizing: border-box;
  padding: 45px 85px 90px;
  background: ${c.bg};
  color: ${c.fg};
  font-family: 'Inter Variable', Inter, system-ui, sans-serif;
  font-size: 29px;
  line-height: 1.47;
  display: block;
}

section h1,
section h2,
section h3 {
  font-family: 'Bricolage Grotesque Variable', 'Bricolage Grotesque', 'Inter Variable', sans-serif;
  font-weight: 800;
  color: ${c.fg};
  letter-spacing: -0.03em;
  margin: 0 0 30px;
  max-width: 700px;
}

section h1 {
  font-size: 92px;
  line-height: 1.02;
}

section h2 {
  font-size: 74px;
  line-height: 1.05;
}

section h3 {
  font-size: 48px;
  line-height: 1.1;
}

/* The kicker above a title, such as "2 · The plan". */
section h1,
section h2,
section h3,
section h4,
section h5,
section h6,
section p,
section ul,
section ol {
  margin-top: 0;
}

section h6 {
  font-family: 'Inter Variable', Inter, sans-serif;
  font-size: 19px;
  font-weight: 600;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: ${c.accent};
  margin: 0 0 22px;
}

section ul,
section ol {
  margin: 0;
  padding-left: 1.1em;
  max-width: 660px;
}

section li {
  margin: 0 0 19px;
  padding-left: 0.3em;
}

section ul > li::marker {
  color: ${c.accent};
  font-size: 1.1em;
}

section a {
  color: ${c.fg};
  text-decoration-color: ${c.accent};
}

/* A picture on its own line sits on the right, framed, as on the approved slide. */
section p:has(> img:only-child),
section p:has(> video:only-child) {
  position: absolute;
  right: 77px;
  top: 166px;
  margin: 0;
  width: 405px;
}

section p > img:only-child,
section p > video:only-child {
  display: block;
  width: 100% !important;
  height: 386px !important;
  object-fit: cover;
  border-radius: 23px;
}

section .folio-caption {
  display: block;
  margin-top: 10px;
  font-size: 19px;
  font-weight: 500;
  color: ${c.muted};
}

/* A file the slide links to. */
section .folio-file {
  display: inline-flex;
  align-items: center;
  gap: 12px;
  padding: 10px 18px;
  border: 2px solid ${c.line};
  border-radius: 14px;
  background: ${c.card};
  color: ${c.fg};
  font-size: 24px;
  font-weight: 500;
  text-decoration: none;
}

section .folio-file::before {
  content: 'PDF';
  font-size: 15px;
  font-weight: 700;
  color: #c2410c;
  background: #fbeaea;
  border-radius: 8px;
  padding: 4px 8px;
}

section footer,
section::after {
  font-family: 'Inter Variable', Inter, sans-serif;
  font-size: 19px;
  font-weight: 500;
  color: ${c.muted};
  bottom: 50px;
}

section footer {
  left: 85px;
}

section::after {
  right: 92px;
  content: attr(data-marpit-pagination) ' / ' attr(data-marpit-pagination-total);
}

/* The title slide: dark, with the sun. */
section.cover {
  background: ${c.cover};
  color: ${c.coverFg};
  padding-top: 0;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  padding-bottom: 150px;
}

section.cover h1,
section.cover h2 {
  color: ${c.coverFg};
}

section.cover::before {
  content: '';
  position: absolute;
  top: 70px;
  right: 110px;
  width: 190px;
  height: 190px;
  border-radius: 50%;
  background: ${c.sun};
}

section.cover footer,
section.cover::after {
  color: ${c.coverMuted};
}

/* The layouts of Figma v67: a class on the slide, such as <!-- _class: columns -->. */

/* Picture right: words on the left; a dashed place for the picture until one is inserted. */
section.picture h1,
section.picture h2,
section.picture ul,
section.picture ol,
section.picture > p:not(:has(> img:only-child)):not(:has(> video:only-child)) {
  max-width: 560px;
}

section.picture:not(:has(img, video))::before {
  content: 'Picture';
  position: absolute;
  right: 77px;
  top: 166px;
  width: 405px;
  height: 386px;
  box-sizing: border-box;
  border: 3px dashed ${c.line};
  border-radius: 23px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 24px;
  font-weight: 500;
  color: ${c.muted};
}

/* Two columns: the title across, then each ### heading with what follows it in a column of its own. */
section.columns {
  display: grid;
  grid-template-columns: 1fr 1fr;
  column-gap: 70px;
  align-content: start;
}

section.columns > :is(h1, h2, h6) {
  grid-column: 1 / -1;
  max-width: none;
}

section.columns > h3 {
  font-size: 34px;
  color: ${c.accent};
  margin: 0 0 18px;
}

section.columns > h3:nth-of-type(1) { grid-column: 1; grid-row: 3; }
section.columns > h3:nth-of-type(2) { grid-column: 2; grid-row: 3; }
section.columns > :is(ul, ol):nth-of-type(1) { grid-column: 1; grid-row: 4; }
section.columns > :is(ul, ol):nth-of-type(2) { grid-column: 2; grid-row: 4; }
section.columns > h6 { grid-row: 1; }
section.columns > :is(h1, h2) { grid-row: 2; }

/* Quote: one sentence, large, with who said it under it. */
section.quote {
  display: flex;
  flex-direction: column;
  justify-content: center;
  padding-bottom: 110px;
}

section.quote blockquote {
  margin: 0 0 30px;
  padding: 0;
  border: 0;
  font-family: 'Bricolage Grotesque Variable', 'Bricolage Grotesque', 'Inter Variable', sans-serif;
  font-weight: 800;
  font-size: 64px;
  line-height: 1.12;
  letter-spacing: -0.02em;
  color: ${c.fg};
  max-width: 1000px;
}

/* A picture takes the right side of the slide: the words keep to the left of it. */
section.quote:has(> p > img:only-child, > p > video:only-child) blockquote {
  max-width: 640px;
  font-size: 52px;
}

section.quote blockquote::before {
  content: '\\201C';
  display: block;
  font-size: 150px;
  line-height: 0.8;
  color: ${c.accent};
}

section.quote blockquote p {
  margin: 0;
}

section.quote > p {
  font-size: 26px;
  color: ${c.muted};
}

/* Big number: one figure in the accent, and what it means. */
section.number {
  display: flex;
  flex-direction: column;
  justify-content: center;
  padding-bottom: 110px;
}

section.number h1 {
  font-size: 230px;
  line-height: 0.95;
  color: ${c.accent};
  margin-bottom: 26px;
  max-width: none;
}

section.number > p {
  font-size: 34px;
  max-width: 900px;
}

/* Section and closing: dark like the cover. */
section.part,
section.closing {
  background: ${c.cover};
  color: ${c.coverFg};
  display: flex;
  flex-direction: column;
  justify-content: center;
}

section.part h1,
section.part h2,
section.closing h1,
section.closing h2 {
  color: ${c.coverFg};
}

section.part h1::before,
section.part h2::before {
  content: '';
  display: block;
  width: 80px;
  height: 10px;
  border-radius: 5px;
  background: ${c.sun};
  margin-bottom: 30px;
}

section.closing::before {
  content: '';
  position: absolute;
  right: 120px;
  bottom: 110px;
  width: 110px;
  height: 110px;
  border-radius: 50%;
  background: ${c.sun};
}

section.closing > p {
  font-size: 32px;
  color: ${c.coverMuted};
}

section.part footer,
section.part::after,
section.closing footer,
section.closing::after {
  color: ${c.coverMuted};
}

/* A tracked change Claude suggested, shown until the person accepts or rejects it. */
section ins.folio-tracked {
  color: #5b4fe0;
  text-decoration: underline;
  text-decoration-color: #5b4fe0;
}

section del.folio-tracked {
  color: #5b4fe0;
  opacity: 0.7;
}

section .folio-changed {
  position: relative;
}

section .folio-changed::before {
  content: '';
  position: absolute;
  left: -58px;
  top: 4px;
  bottom: 4px;
  width: 6px;
  border-radius: 4px;
  background: #5b4fe0;
}

section .folio-changed::marker {
  color: #5b4fe0;
}
`
}

/** Every theme Marp knows in Folio Slides. */
export const THEMES: readonly string[] = [
  themeCss('folio', PAPER),
  themeCss('paper', PAPER),
  themeCss('night', NIGHT),
  themeCss('studio', STUDIO),
  themeCss('glaze', GLAZE),
  themeCss('clay', CLAY),
]
