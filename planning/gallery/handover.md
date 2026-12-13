# Handover: round `gallery`

Range:
- monorepo `9586c9a0` to `ae84e96f` (plus this handover's commit), branch `feat/gallery` (cut from `staging` at `3b2ec88d`);
- website (`../frontend`) `fdc6969` to `dc31d2c`, branch `feat/gallery` (cut from `staging` at `3ac6a6e`).

Kind: upgrade (a feature round in both repos). Plan and decisions: `planning/gallery/`. Runbook: `docs/runbook.md` §4 step 10.

This file is self-contained: it cites nothing in `work/`. After the round closes it is read from the tag `round/gallery`.

## 1. Result in one table
| | Baseline (before the round) | Now |
|---|---|---|
| Monorepo normal tests passed | 5187 (form-refill's final gate, reused: D1) | 5334 (`ae84e96f`, run `gallery-final-3`): unit 1754, integration 2307, e2e 106, browser 1166 + 1 FLAKE-22 timeout; the browser project alone after it: 1167 of 1167 (§11) |
| Website normal tests passed | 2595 | 2643 (`dc31d2c`) |
| `[BUG]` tests failing by assertion | 0 | 1 (KB-CV53DD, new; KB-ZX9NPC was found and closed in the round) |
| Regressions | – | 0 |
| Visual screenshots | admin 83 passed; website 129 + 2 passed | 3 admin and 11 website shots retaken and approved by the owner (D10); after WP4 and WP6 the website's 131 shots pass unchanged; the admin shots were not re-run after WP5–WP7 (API only) |
| `check-bugs --final` | – | 1 entry, 1 proven, 0 errors, 0 warnings |
| `verify:step` | monorepo: reused; website `RESULT: OK` | monorepo `gallery-final-3`: `RESULT: FAILED` only by the FLAKE-22 timeout, green otherwise, browser project alone green (§11); the earlier `gallery-final-2` on `a39be4ae` was `RESULT: OK`; website `RESULT: OK` on `dc31d2c` |
| `fallow:dead-code` (worktree runs at each commit) | "Unused dependencies (3)" (`@culturemap/core` in apps/api, `@emotion/react`, `@tiptap/pm`) | the same three, plus "Duplicate exports (3)": the event and location form rule files both export `ModuleDataExportCreateSchema`, `ModuleImportCreateSchema` and `ModuleImportUpdateSchema`. They did before the round; the report lists them since WP2's new `apps/backend/test/unit/validation/gallery-images-rule.test.ts` imports both files (bisected: absent at `7bd06405`, present at `982e048c`). No new unused code. |

Count check:
- `[BUG]`: 0 + 2 new (KB-CV53DD, KB-ZX9NPC) − 1 turned normal (KB-ZX9NPC, WP7) = 1;
- passed: the monorepo grew by 147 (new tests in WP1, WP2, WP5, WP7, and the KB-ZX9NPC test turned normal; none deleted); the website by 48.

Commits after the last full run, and what was re-run for them: only this handover and the flake log (`docs/testing/flaky-tests.md`); `gallery-final-3` ran on `ae84e96f`.

## 2. Security
### Closed
- **SEC-S2KCWV** (KB-ZX9NPC), found in WP5 and closed in WP7: the public `images` query answered any caller with every image, including unused, draft-only, failed, trashed and deleted ones and user profile images. A visitor and role `user` now get only images a published record uses and that did not fail (D13). `imageStatus` likewise answers a visitor only for an image a published record (or the caller's shared record) uses, or for an unused suggestion image with its claim key (D14).
### Open
Unchanged by the round; `docs/known-security-issues.md` lists none.

## 3. Closed IDs and patterns
- KB-ZX9NPC (above); its test in `packages/api/test/integration/images/public-image-list.test.ts` is a normal test now.

## 4. Bugs found and fixed in steps
None.

## 5. New IDs
- **KB-CV53DD** (`docs/known-bugs/cross-cutting.md`): an image's gallery position (`Image.orderNumber`) is stored on the image row, so two galleries that share an image (an event and its duplicate, or the seed's "Event: complete" and "Location: complete") share its order; reordering one reorders the other. Red by assertion. A fix needs the order on the link between image and record (a schema change).

## 6. Commits
| Step | Commit | Content |
|---|---|---|
| plan | `9586c9a0` | plan approved, decisions D1–D7 |
| runbook | `f60bde41` | a model or feature change brings dev seed records; `plan-event-embed.md` seed step |
| WP1 | `6577393b` | API: `Event.images`, the ten-image limit under the record's row lock (saves, creates, uploads, duplicate), trim migration, event export gallery columns, link holders upload into event galleries, seed "many images" 12 → 10 |
| – | `e70fb2ce`, `7bd06405` | a deploy list was started and then removed for good (D8); the READMEs no longer point to it |
| WP2 | `982e048c` | admin: event gallery (German only, D9), ten-image limit in the forms; seed: "Event: many images", "Event: image processing failed", a photo shared by "Event: complete" and "Location: complete"; KB-CV53DD recorded |
| WP3 (website) | `fdc6969` | the event page shows its gallery; test world re-recorded from `982e048c`; tests; `site.md` rule; a lead |
| WP3 | `9f7bbe70` | website documents re-recorded from `fdc6969`; contract entry to Done |
| verification | `a39be4ae` | KB-CV53DD Proven by fixed; FLAKE-11 sighting |
| visual | `8e81f6d5`, website `92d91ab` | the approved baselines (D10) |
| WP4 (website) | `4c40a65` | a gallery image that is not shown shows no credit line (D11) |
| – | `97427580`, `e9f07e61` | WP4–WP6 in the plan; D10–D12 |
| WP5 | `b45b773d` | API: public reads (locations, events, tours, tour stops, pages, lists and cards) leave out failed, trashed and deleted images; a left-out hero reads null; editors and the edit link keep them (D12); KB-ZX9NPC / SEC-S2KCWV recorded |
| WP7 | `7a4a681b` | API: the `images` list for visitors and role `user` only holds images of published records; `imageStatus(id, claimKey)` (D13, D14); KB-ZX9NPC closed; contract: new optional argument |
| WP6 (website) | `dc31d2c` | no image until it is ready: galleries skip it, a hero that is not ready draws the no-hero layout (D15); the suggestion preview polls with its claim key; world re-recorded from `7a4a681b` |
| WP6 | `ae84e96f` | website documents re-recorded from `dc31d2c`; D15 |

## 7. Dependency versions
No dependency changed.

## 8. Rule decisions
- `docs/rules/content.md` "Galleries": a location or event gallery holds at most ten images; a save (create or update) that leaves more is refused with `BAD_USER_INPUT` and "A gallery holds at most 10 images."; saves and uploads into one gallery follow each other under a lock on the record; tour stop galleries are unlimited; a duplicate takes the first ten in gallery order.
- `docs/rules/uploads.md`: an upload into a full gallery is refused with 400 and the same text; link holders may upload into an event gallery.
- `docs/rules/import-export-jobs.md`: the event export ends with ten gallery columns ("Further images (1)" … "(10)", "Bilder (1)" … "(10)").
- `docs/rules/admin-app.md` "Galleries in the admin": the event gallery (German only), the disabled add controls and the note at ten.
- Website `docs/rules/site.md` "An event shows its gallery", and in every gallery (location, event, tour stop) an image that is not shown shows no credit line; the credit appears with the picture (D11).
- `docs/rules/content.md` "Failed images": a visitor never gets an image in ERROR, TRASHED or DELETED (galleries, heroes, lists); editors and the edit link keep them (D12).
- `docs/rules/permissions.md` "Image list" and "Image status", `docs/rules/uploads.md`: who gets the `images` list and `imageStatus` (D13, D14); the claim key also opens the status poll of an unused suggestion image.
- Website `site.md`: no image until it is ready; a gallery image that is not ready takes no space, a hero that is not ready shows the page's no-hero layout; picture and credit appear together (D12, D15). The admin keeps its placeholder background (D15).
- Behaviour to know: a save that sends `images` for a record stored with more than ten before the limit is refused, even when it only removes or reorders, until it leaves ten or fewer. The migration trims such galleries, so this only meets data written outside the API after the deploy.

## 9. Review list of test changes (runbook §10)
- harness or support: `packages/api/test/support/interleave.ts` (new `holdAfter`, documented in `test/support/README.md`), `packages/api/test/support/factories.ts` (the event factory takes `images`).
- selector or setup changes with unchanged assertions: `apps/backend/test/browser/events/fixtures.ts` (`images: []` in the event fixture); website `test/locations/event-detail.test.tsx` (`event.images = []` in the hero-without-credits case).
- owner-decided behaviour changes: the event export header and column tests (`xlsx-export/export-flow`, `export-columns`, `helpers`: 27 → 37 columns, D5); `apps/backend/test/unit/events/validation-schema.test.ts` (the update schema has `images`, D3); `packages/api/test/integration/seeds/dev-seed.test.ts` (new seed records, D6).
- new tests (monorepo): `integration/uploads/gallery-limit`, `integration/content/gallery-limit`, `integration/migrations/gallery-limit-trim-migration`, `integration/xlsx-export/export-gallery`, `integration/events/event-gallery-german-save`, `integration/content/gallery-shared-order` (`[BUG]`), `unit/dao/model-gallery-guard`, `apps/backend/test/browser/events/images`, `apps/backend/test/browser/uploads/gallery-limit`, `apps/backend/test/unit/validation/gallery-images-rule`, `e2e/tests/events/gallery.spec.ts`; new cases in eleven existing API test files, `save-during-upload`, `share-mode` and `share-links.spec.ts` (SH-E6).
- new tests (website): `test/events/event-gallery.test.tsx`; two cases in `test/browser/content/images.spec.ts`; four cases in `test/app-shell/images.test.tsx` (WP4).
- owner-decided behaviour change (website, D11): `test/events/event-gallery.test.tsx` › the ERROR case also asserts no credit line.
- Race tests: each holds one write after its count and before its commit; they fail without the upload lock (proven). Without the explicit lock on save they stay green, because every save also updates the record's row, which takes the same lock.
- WP5 and WP7 (monorepo): new `integration/content/public-images-failed.test.ts` and `integration/images/image-status-visitor.test.ts`; `integration/images/public-image-list.test.ts` turned from `[BUG]` to normal tests (assertions kept and tightened). Seed-only edits, assertions unchanged (D13): eight tests in `images/image-file-api`, `auth/public-filters`, `auth/public-output` read an unused image as a visitor; their seeds now attach it to a published location. Contract snapshot `test/contract/__snapshots__/schema.graphql` (one line, `claimKey`).
- WP6 (website): new `test/pages/image-not-ready.test.tsx` (galleries and heroes on six page kinds); two cases in `test/suggestions/uploads-timing.test.tsx` (the claim key; no poll after submit). Contract-forced setup change: `test/events/event-gallery.test.tsx` › the ERROR case builds its ERROR image in the test, because the re-recorded world no longer serves one; behaviour assertions unchanged.
- Snapshot or baseline updates: the 14 shots in §1, approved (D10).

## 10. Deploy notes for the owner
- **Migration** `20261212120000_gallery_limit_trim`: a location or event gallery with more than ten images keeps its first ten (order number, then id). An image it lets go that nothing else uses (another gallery, a tour stop, a hero or profile image) is marked deleted, and the housekeeping job removes its files. One statement, safe to run twice. To see beforehand which galleries it trims: `SELECT "B", count(*) FROM "_ImageToLocation" GROUP BY "B" HAVING count(*) > 10;` and `SELECT "A", count(*) FROM "_EventToImage" GROUP BY "A" HAVING count(*) > 10;`.
- **Deploy the API, the admin app and the website together.** The website's event page asks for `images`, and its status poll sends `claimKey`; an older API answers neither.
- After the deploy, a visitor's `images` query and `imageStatus` answer less than before (D13, D14); the website and the admin app are built for that. Any other client that read images anonymously would see fewer.
- No lockfile change and no new environment variable.

## 11. Flakes and noise
- FLAKE-11 (known), in the first final monorepo `verify:step` (`gallery-final`): the browser setup file failed to import (`Unexpected token '}'`) in one session, so 128 browser files did not load, at a load average of about 9–10. The browser project alone right after it passed all 144 files, and the full re-run `gallery-final-2` (load about 4–8) was green. Logged in `docs/testing/flaky-tests.md`.
- FLAKE-22 (known, second sighting) in `gallery-final-3`: the tours list's page-size select timed out at a load of about 9; the file alone passed 9 of 9, the browser project alone 1167 of 1167.
- FLAKE-23 (new): the first browser-project re-run broke at start-up when Vite optimized `lodash/get` and reloaded (11 files failed to import their setup); the next run passed all 144 files. Both logged in `docs/testing/flaky-tests.md`.
- Noise: `map-style.json` fetch errors in the admin visual runs, `[next-prod] fetch failed` in the website gate, Emotion `:first-child` warnings.

## 12. Open points for the owner
- The 0.5em margin above a gallery whose images are all not ready stays (the gallery wrapper on the location, event and tour stop pages); removing it touches three card layouts. Say if it should go.
- Q6 and Q7 are answered (D12, D15).

## 13. Leads for the next round
- KB-CV53DD (above): the gallery order belongs on the link, not on the image.
- The `plan-event-embed.md` text still says it is "recommended in one round with the event gallery"; the gallery is done, so the embed runs alone.
- The seed shift moved some tour and venue photos (the website's recorded world follows the seed), so the next re-record after a seed change will move shots again.

## 14. Not verified for this handover
- The admin visual shots were not re-run after WP5–WP7; those steps changed only the API's answers to visitors, not what a logged-in admin reads.
- No website visual shot shows a hero or gallery image that is not ready (the shots pass unchanged); the behaviour is pinned by `test/pages/image-not-ready.test.tsx`.
- After the WP7 review fixes, only the 85 affected integration files and the types were re-run before the commit; the full run `gallery-final-3` covers them.
- No manual check in a running admin app or website; the behaviour is proven by the API, browser, e2e and website tests.
- The mobile event list shot is 88 px shorter with two more events; not explained (content of the re-recorded world, not checked further).
- The explicit row lock on a save: no test can show it is needed, because every save also updates the record's row, which takes the same lock; it stays as defence in depth.
- The website `verify:step` of WP4 ran before a one-line guard in `ApiImage` (no caption under a placeholder drawn for a missing id); after it, the two gallery test files and `tsc` were re-run.
- The website `verify:step` ran before the last test-only edits of `fdc6969` (the two tightened gallery tests and the margin); after them, the event and location folders, `tsc` and lint were re-run, and the full gate `gallery-final` on `fdc6969` was `RESULT: OK`.

