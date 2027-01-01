# Folio

Tasks, docs, slides and what your assistants remember, with no backend of their own, on [Hypersona](https://hypersona.org). Everything you make lives in your own Hypersona persona, typed by shapes, so any app or agent you allow can read it too.

- **Home** (`/`): what is to do today, and the pages and decks you opened last. The sidebar beside every part holds Find, the places, your pages and your persona; on a phone it is a drawer, with a bar at the bottom. The list scrolls and your persona stays in view below it. When Hypersona refuses a tick on Home, Home says why. Find (Ctrl K) finds your pages, to-dos, lists and decks from every part, by name and then by what is written in them.
- **To-dos** (`/tasks`): lists and boards with your own statuses, a calendar and this week, steps, tags and notes. A to-do an app or assistant added or finished says so, such as "Added by Claude".
- **Pages** (`/docs`): pages in Markdown, edited as rich text. A new page opens at once, and its title is typed on the page. Claude suggests edits as tracked changes; nothing changes until you accept.
- **Slides** (`/slides`): decks in Markdown (Marp), with pictures, videos and files from your persona. Claude drafts the next slide. Present full screen, or with the presenter view: notes, the next slide and a timer in Folio, and the slides in a second window for the big screen.
- **Memories** (`/memories`): what your assistants remember about you, each with who wrote it. Correct one, and the assistant reads your version; delete one, or add your own. Memories are sensitive, so Connect leaves them out: this page asks for them on Hypersona's approval page, and the rest of Folio works without them.

**Share** in the top bar of a list, a page or a deck (in the More menu on a phone) shares it with another person by their Hypersona handle. Folio never shares on its own: Hypersona asks you to confirm on its own page, then brings you back to what you shared. For now people can only look at what you share. Share needs a Hypersona server with sharing turned on for your account.

Folio is one app with one consent: connect once and your to-dos, pages and slides all open. Memories asks once more, for memories alone. `/` shows the landing page before you connect, and Home after.

It runs at https://folio.hypersona.org against the production Hypersona. Chronicle, its journal sibling, is [hypersona-org/chronicle](https://github.com/hypersona-org/chronicle).

## Run it

You need Node 22 or later.

```shell
npm ci
npm run lint        # ESLint (typescript-eslint, eslint-plugin-vue)
npm run typecheck   # vue-tsc
npm test            # unit tests (Vitest)
npm run coverage    # unit tests with coverage in coverage/lcov.info
npm run e2e         # checks in a browser: a phone, and several tabs (Playwright; npx playwright install chromium once)
npm run dev         # http://localhost:5180, against a local Hypersona (public/config.json)
```

`public/config.json` names the Hypersona service the dev server talks to and the client id a local Hypersona registered Folio under. A production build gets its own (below).

## How it is built and hosted

- **One page, five parts.** [`src/App.vue`](src/App.vue) connects, handles the callback, a lost connection and a persona switch, and mounts the part the address names ([`src/suite/parts.ts`](src/suite/parts.ts)). Hypersona sends the person back to `/`; the part Connect started from opens again. An address that Folio does not know opens Home. The code keeps the names Tasks and Docs for the parts at `/tasks` and `/docs`; Home ([`src/home/`](src/home/HomeApp.vue)) reads their copies on the device and stores nothing of its own.
- **One consent.** `folioAccess()` in `parts.ts` joins what Tasks, Docs and Slides need into one request with one purpose: each kind once, with every action any part uses on it. An approval page takes all an app asks for or nothing, so nobody has to give Folio their memories to connect it: `memoriesAccess()` asks for those from the Memories page, and Hypersona adds them to what Folio may do already. When the person picks another persona on that page, Folio has memories there and nothing else, so it shows the page before Connect and asks for the rest first. When Hypersona no longer takes the connection, as after Turn off access, Folio removes the memories it kept on the device, whichever part finds out, and the Memories page closes. It also removes them when the person switches Folio to another persona, since it cannot find out there that they took the access back.
- **Its own client ID document.** Folio's client id is `https://folio.hypersona.org/client.json`, served from this site: its name, logo, redirect address, terms and privacy notice.
- **GitHub Pages.** `npm run build` runs `vite build`, then [`scripts/site.mjs`](scripts/site.mjs), which writes `/config.json` and `/client.json` from `HYPERSONA_BASE_URL`, `PUBLIC_URL` and `CHRONICLE_URL`, puts the content security policy in the page as a meta tag (Pages sends no headers), and copies the page to every address the app answers, so `/tasks`, `/docs`, `/slides`, `/memories` and `/legal/*` answer 200 and any other address gets the page from `/404.html`. [`.github/workflows/pages.yml`](.github/workflows/pages.yml) tests and builds every pull request and deploys each release; see [Releases](#releases).
- **SonarQube Cloud.** `.github/workflows/sonar.yml` runs SonarQube Cloud on every pull request and every push to `main` (project `hypersona-org_folio`, settings in `sonar-project.properties`), with the coverage of `npm run coverage`. It needs no token in the repository: it signs in with the workflow's own GitHub identity (secretless analysis).
- **Offline.** The app installs as a PWA (`public/manifest.webmanifest`). [vite-plugin-pwa](https://vite-pwa-org.netlify.app) keeps the shell on the device, every script and style of the build, so a page an older build still serves loads its own chunks after a release; the data offline is the SDK sync's device copy and outbox, never the service worker's cache.
- **Undo a delete.** A deleted to-do, page or deck is gone from the screen at once, and a note at the bottom offers Undo for six seconds. Until the note goes, Folio sends nothing, so Undo brings the thing back as it was, with its address and what links to it ([`src/suite/held.ts`](src/suite/held.ts)). What is held is also noted in the browser's `localStorage`: when the tab closes or the person opens another part of Folio before the note goes, the next page of Folio, whichever part it is, on the same device and in the same persona, deletes it once the time for Undo is over ([`src/suite/owed.ts`](src/suite/owed.ts)). A disconnect or a switch to another persona sends every delete that still waits first, of whatever part, and waits for it, three seconds at most.
- **Disconnect.** A disconnect first sends what is not sent yet, for three seconds at most ([`src/suite/last.ts`](src/suite/last.ts)): of the part on screen with the words typed a moment ago, of every other part, of a tab that was closed, also the last words of a page that only Folio's own note has ([`src/docs/left.ts`](src/docs/left.ts)), and of the other open tabs, which are asked to do the same ([`src/suite/tabs.ts`](src/suite/tabs.ts)). When nothing is left it disconnects at once. When something is left, because there is no network, because Hypersona refused it or because it waits in another persona, Folio names it and asks: stay connected, switch to that persona, or disconnect and lose it ([`src/suite/unsent.ts`](src/suite/unsent.ts)). It asks too when another open tab does not answer. While it asks, it goes on sending what is only late, on a slow line or when the network comes back, and disconnects by itself once all is stored. "Keep Folio connected" stops that, also while it sends. A disconnect in one part then clears every part, of every persona Folio opened on this device since the last one: the copies, what was opened last and the changes that still wait ([`src/suite/device.ts`](src/suite/device.ts)). Other open tabs of Folio go to the start page and keep nothing either. When the tab is closed before that is done, Folio finishes it the next time it opens, before anything else. A connection that ends by itself keeps the copies, except the memories, so Connect again carries on with what still waits.
- **Changes that wait.** Whichever part of Folio is open sends what waits on the device, also what another part left. So every part opens the pages and the to-dos the same way, in [`src/docs/open.ts`](src/docs/open.ts).
- **Shared with you.** [`src/sharing/withme.ts`](src/sharing/withme.ts) reads what other people share with the person (`client.sharedWithMe()`), every minute and whenever the tab shows again. It keeps only the pages, decks and lists, and opens one to look at with a short visit token for the other person's storage (`session.visit`), one visit per storage for pages and pictures alike. A collection shared whole names no kinds, so Folio lists it only when it holds to-dos or nothing yet. A page takes its title, icon and cover from its front matter, because a visitor cannot read metadata. Nothing of it is kept on the device: it stays in memory until Disconnect or a persona switch (`forget()`), and a stopped share closes on the next read. The list is hidden where Hypersona does not let people share, and it says where to turn sharing on while the person has not let Folio see what is shared with them. The screens for it come in their own pull request.
- **What Hypersona refuses.** The SDK keeps a refused change on this device until the person decides, so it is there again after a reload: a new to-do marked "Couldn’t save" (with Undo and Try again in the list and the week; a card on the board has only the mark; it can be changed once it is saved; Try again saves a refused new list first, and finishes a refused move: the to-do is then only in the new list, with what changed on it and its steps in between), and a new memory by its words above the list, until the person closes the message. A refused new page or deck has no such sign yet.
- **Shapes.** Folio uses the kinds Hypersona ships (`todo`, `docs`, `people`, `files`, `notes`), so this repository publishes no shape package. The typed bindings in `src/generated/` come from the documents in `shape/` (`npm run generate`).
- **Who added a to-do.** Folio asks Hypersona who wrote each to-do on screen (one `HEAD` each, four at a time) and reads the name of that app or assistant from Hypersona's public catalog, `/api/catalog`. An app that is not in the catalog is never named. What it learns stays on the device, in `localStorage`, until you disconnect ([`src/tasks/writers.ts`](src/tasks/writers.ts)). "Done by" shows only when a to-do was last stored at the time it says it was finished (`endTime`), within two minutes; a done to-do without that time names nobody as its finisher.
- **Legal.** The short Folio and Chronicle terms, privacy notice and list of providers are in [`legal/`](legal/README.md) and shown at `/legal/{name}`. Published: the terms and providers at version 1.0 of 4 December 2026, the privacy notice at version 1.1 of 22 December 2026.

## Releases

The app at the address above shows the latest release, not every change on `main`. [release-please](https://github.com/googleapis/release-please) keeps one release pull request open on `main`. It collects the Conventional Commits since the last release: `fix:` raises the patch version, `feat:` the minor version, and `chore:`, `ci:` and `docs:` (Dependabot's `chore(deps):` too) release nothing. The pull request updates `CHANGELOG.md` and the version in `package.json`.

1. Merge your changes to `main`. Pull requests are tested and built; the live app does not change.
2. Merge the release pull request. That tags `vX.Y.Z` and makes the GitHub release, and `.github/workflows/release.yml` then runs Pages on the tag, which tests, builds and publishes the app.

If a release fails, re-run the failed jobs of its Release run. Do not push `v*` tags by hand, or release-please and the tags drift apart.

## License

Apache-2.0
