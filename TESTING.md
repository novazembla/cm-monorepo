# Testing CultureMap

How the project is tested, which command to run, and how the look of the admin app (`apps/backend`) is checked.

## Requirements

- `npm install`, and once: `npx playwright install chromium`.
- **Docker.** Integration and end-to-end tests start their own Postgres (and Mailpit) through Testcontainers. Tests never touch your development database, and no value from `.env` takes effect.
- Tests run with `TZ=Europe/Berlin`; the npm scripts set it.

## The layers

| Layer | Runner | Where the tests are | What it covers |
|---|---|---|---|
| Unit | Vitest `unit` (Node) | `packages/*/test/unit`, `packages/api/test/contract`, `apps/backend/test/unit`, `scripts/test/repo-checks` | Pure functions, GraphQL schema and contract checks, repo rules (lint and config) |
| Integration | Vitest `integration` (Node + Testcontainers) | `packages/api/test/integration/<area>` | The API against a real, migrated Postgres: GraphQL, REST uploads, imports and exports, CLI scripts, crons, mail |
| Browser | Vitest `browser` (Chromium) | `apps/backend/test/browser/**/*.browser.test.tsx` | Admin app components and screens rendered in a real browser, with the GraphQL layer stubbed |
| End-to-end | Playwright `e2e` | `e2e/tests/**/*.spec.ts` | The real admin app (Vite, `:4498`) against the real API (`:4499`) and a container database |
| Visual | Playwright `visual` | `e2e/tests/visual/*.visual.spec.ts` | Screenshots of the admin app compared with stored golden images (see below) |

How the integration tests are isolated: each worker gets its own database cloned from a migrated template. Before every test it is truncated and re-seeded with a small baseline (users, a taxonomy and so on). Factories (`getFactories()`) create the rows a test needs. External services (berlin.de, geocoders) are replaced by loopback stubs or recorded fixtures; tests make no network calls beyond localhost.

## Commands

| Command | What it runs |
|---|---|
| `npm run test:unit` / `test:integration` / `test:browser` | One Vitest project |
| `npm run test:e2e` | Playwright e2e (builds `packages/core` first with `tsc -b`) |
| `npm run test:all` | The build (`verify:build`), then unit, integration, browser and e2e, including `[BUG]` tests (no visual). Must end with `RESULT: OK` |
| `npm run test:gate` | The same without `[BUG]` tests |
| `npm run verify` | Type checks (API and admin), `test:gate`, and a check that the generated GraphQL schema is committed |
| `npm run verify:step` | Like `verify`, but with `test:all`. The gate for each upgrade step |
| `npm run test:e2e:visual` | The screenshot comparison |

Run a single folder with e.g. `TZ=Europe/Berlin npx vitest run --project integration packages/api/test/integration/events`.

Things to know:
- **E2e and visual runs use fixed ports (4498/4499).** Only one can run at a time per machine.
- Reports go to `test-results/<run id>/` (`CM_TEST_RUN_ID`).
- Tests never import `apps/api/src/index.ts`; they start the API with `startTestApi()`.

## Known bugs are tests too

Every known bug has a test titled `[BUG] <ID> <intended behaviour>` that **fails on purpose**, by assertion, until the bug is fixed. It also has an entry in `docs/known-bugs/<module>.md`. `test:all` sorts its results into:

- passed;
- `[BUG]` tests failing as expected;
- **other failures**: real regressions, which make the run fail.

`node scripts/test/check-bugs.mjs` checks that tests and list entries match. Fixing a bug means making its `[BUG]` test pass and deleting its list entry. Security issues are marked in the entries, and `docs/known-security-issues.md` is generated from those marks. The full rules are in `docs/testing/bug-policy.md`.

Flaky tests: `node scripts/test/flake-report.mjs` and `docs/testing/flaky-tests.md`.

## Visual quality of the admin app

### How the screenshots are taken
The visual specs drive the admin app through the same stack as e2e: Chrome at 1280×900 (some specs at 390×844 for mobile), `en-GB`, `Europe/Berlin`. Before each shot, the helpers in `e2e/support/visual.ts` remove focus, wait until scrolling stops, scroll to the top, fix the browser clock, wait for fonts, park the mouse, turn off animations and hide the caret. Map canvases are masked. Page shots are full-page, so nothing below the fold is missed.

Per screen area the specs cover the list, the create form with its errors, the update form and the delete dialog. The golden images are committed under `e2e/tests/__screenshots__/darwin/visual/`. They exist for macOS only, because fonts render differently on other platforms.

### How a run is judged
`npm run test:e2e:visual` compares each screenshot with its golden image. A shot passes if at most **0.1 % of its pixels** differ (`maxDiffPixelRatio: 0.001`). That tolerance absorbs anti-aliasing noise, but it also means a very small shift can pass unnoticed. A passing run says "nothing visibly changed", not "not a single pixel moved".

The visual run is **not** part of `test:all`, `verify` or `verify:step`. It's run deliberately: at the start of an upgrade round to get a reference, after steps whose plan lists a visual run, and before a round is closed.

### Reviewing differences
A difference isn't automatically a failure; a person decides:

1. Run the visual project.
2. Delete `work/review/shots`, then run `node scripts/visual-review/build-page.mjs`. This builds `work/review/index.html` from the newest run's failing shots.
3. Open the page in a browser (`file://`). It shows expected, actual and diff images side by side, plus flip, an overlay slider and zoom. Approve or reject each shot and add comments or pasted screenshots. Then click "Download review".
4. `node scripts/visual-review/extract.mjs <review.json> <out dir>` turns the download into a Markdown list.
5. **Approved** shots get new golden images: `npx playwright test -c e2e/playwright.config.ts --project=visual --update-snapshots=changed <spec>`, only for the approved specs. Check with `git status` that only those PNGs changed, and commit them on their own. **Rejected** shots are fixed in code or recorded as bugs.

Details: `scripts/visual-review/README.md`.

### Rules for golden images
- Never update golden images blindly with a plain `-u`. The project owner approves every changed picture, one by one.
- A new spec may create only its **missing** images (`--update-snapshots=missing`, filtered to the new tests), and must then pass twice more without the flag. Existing images must stay byte-identical.
- A new image is only trusted after a person has looked at it, because a screenshot pins whatever rendered, bugs included.

## Further reading

`docs/runbook.md` (how test and upgrade rounds run, gates), `docs/testing/bug-policy.md` (bug rules), `packages/api/test/support/README.md` (helpers), `docs/rules/` (the product rules the tests hold), `docs/architecture.md` (how the system is built).
