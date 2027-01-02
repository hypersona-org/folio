# Legal documents of Folio and Chronicle

The short terms, privacy notice and list of providers of Folio (Tasks, Docs and Slides) and Chronicle. One set covers both. Each app shows them at `/legal/<file name without .md>` on its own address, in its own look: Folio's on the three Folio apps, Chronicle's on Chronicle.

**All three are published. The terms and the list of providers are at version 1.0 of 4 December 2026, the privacy notice at version 1.2 of 2 January 2027, which adds sharing (version 1.1 of 22 December 2026 added Memories).**

| File | Document | Page |
| --- | --- | --- |
| [terms.md](terms.md) | Folio and Chronicle: Terms of Use | `/legal/terms` |
| [privacy.md](privacy.md) | Folio and Chronicle: Privacy Notice | `/legal/privacy` |
| [providers.md](providers.md) | Folio and Chronicle: Providers | `/legal/providers` |

Hypersona's own documents (terms, privacy policy and the rest) are at https://hypersona.org/legal.

## Change a text

Edit the Markdown file and open a pull request. The diff is the review. The page follows with the next release of the apps.

- Text in `[square brackets]` is a value or a choice that is still open. Remove the brackets when it is settled.
- Plain Markdown only: headings, lists, tables, bold, italics and links. HTML in a file is shown as text, not run.
- The block at the top of a file holds `title`, `nav` (the short name in the page's menu), `order`, `version`, `date` (`yyyy-mm-dd`) and `status` (`draft` or `published`). A draft says so at the top of its page.
- A change that matters to users is a new version: raise `version` and set `date`.

Publishing a legal text is Laurens's decision; he reviews the texts himself.

## How it is shown

[`src/legal/documents.ts`](../src/legal/documents.ts) reads these files into the app's build and [`src/legal/LegalPage.vue`](../src/legal/LegalPage.vue) shows them. The page needs no connection to Hypersona. The page before Connect links to them in its footer, and the container answers `/legal/...` with the app ([`container/default.conf.template`](../container/default.conf.template)).
