# Handover: round `gallery`

Range:
- monorepo `9586c9a0` to `a39be4ae`, branch `feat/gallery` (cut from `staging` at `3b2ec88d`);
- website (`../frontend`) `fdc6969` to `4c40a65`, branch `feat/gallery` (cut from `staging` at `3ac6a6e`).

Kind: upgrade (a feature round in both repos). Plan and decisions: `planning/gallery/`. Runbook: `docs/runbook.md` §4 step 10.

This file is self-contained: it cites nothing in `work/`. After the round closes it is read from the tag `round/gallery`.

## 1. Result in one table
| | Baseline (before the round) | Now |
|---|---|---|
| Monorepo normal tests passed | 5187 (form-refill's final gate, reused: D1) | 5299 (`a39be4ae`, run `gallery-final-2`): unit 1754, integration 2272, browser 1167, e2e 106 |
| Website normal tests passed | 2595 | 2608 (`4c40a65`'s change; 2604 on `fdc6969`) |
| `[BUG]` tests failing by assertion | 0 | 1 (KB-CV53DD, new) |
| Regressions | – | 0 |
| Visual screenshots | admin 83 passed; website 129 + 2 passed | 3 admin and 11 website shots retaken and approved by the owner (D10); after WP4 the website's 131 shots pass unchanged |
| `check-bugs --final` | – | 1 entry, 1 proven, 0 errors, 0 warnings |
| `verify:step` | monorepo: reused; website `RESULT: OK` | monorepo `RESULT: OK` (`gallery-final-2`; the first final run hit FLAKE-11, §11); website `RESULT: OK` |
| `fallow:dead-code` (worktree runs at each commit) | "Unused dependencies (3)" (`@culturemap/core` in apps/api, `@emotion/react`, `@tiptap/pm`) | the same three, plus "Duplicate exports (3)": the event and location form rule files both export `ModuleDataExportCreateSchema`, `ModuleImportCreateSchema` and `ModuleImportUpdateSchema`. They did before the round; the report lists them since WP2's new `apps/backend/test/unit/validation/gallery-images-rule.test.ts` imports both files (bisected: absent at `7bd06405`, present at `982e048c`). No new unused code. |

Count check:
- `[BUG]`: 0 − 0 turned normal + 1 new = 1;
- passed: the monorepo grew by 112 (new tests in WP1 and WP2; none deleted); the website by 9.

Commits after the last full run, and what was re-run for them: none; `gallery-final-2` ran on `a39be4ae` (only the uncommitted screenshots and this handover differ).

## 2. Security
### Closed
None.
### Open
Unchanged by the round.

## 3. Closed IDs and patterns
None.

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

## 7. Dependency versions
No dependency changed.

## 8. Rule decisions
- `docs/rules/content.md` "Galleries": a location or event gallery holds at most ten images; a save (create or update) that leaves more is refused with `BAD_USER_INPUT` and "A gallery holds at most 10 images."; saves and uploads into one gallery follow each other under a lock on the record; tour stop galleries are unlimited; a duplicate takes the first ten in gallery order.
- `docs/rules/uploads.md`: an upload into a full gallery is refused with 400 and the same text; link holders may upload into an event gallery.
- `docs/rules/import-export-jobs.md`: the event export ends with ten gallery columns ("Further images (1)" … "(10)", "Bilder (1)" … "(10)").
- `docs/rules/admin-app.md` "Galleries in the admin": the event gallery (German only), the disabled add controls and the note at ten.
- Website `docs/rules/site.md` "An event shows its gallery", and in every gallery (location, event, tour stop) an image that is not shown shows no credit line; the credit appears with the picture (D11).
- Behaviour to know: a save that sends `images` for a record stored with more than ten before the limit is refused, even when it only removes or reorders, until it leaves ten or fewer. The migration trims such galleries, so this only meets data written outside the API after the deploy.

## 9. Review list of test changes (runbook §10)
- harness or support: `packages/api/test/support/interleave.ts` (new `holdAfter`, documented in `test/support/README.md`), `packages/api/test/support/factories.ts` (the event factory takes `images`).
- selector or setup changes with unchanged assertions: `apps/backend/test/browser/events/fixtures.ts` (`images: []` in the event fixture); website `test/locations/event-detail.test.tsx` (`event.images = []` in the hero-without-credits case).
- owner-decided behaviour changes: the event export header and column tests (`xlsx-export/export-flow`, `export-columns`, `helpers`: 27 → 37 columns, D5); `apps/backend/test/unit/events/validation-schema.test.ts` (the update schema has `images`, D3); `packages/api/test/integration/seeds/dev-seed.test.ts` (new seed records, D6).
- new tests (monorepo): `integration/uploads/gallery-limit`, `integration/content/gallery-limit`, `integration/migrations/gallery-limit-trim-migration`, `integration/xlsx-export/export-gallery`, `integration/events/event-gallery-german-save`, `integration/content/gallery-shared-order` (`[BUG]`), `unit/dao/model-gallery-guard`, `apps/backend/test/browser/events/images`, `apps/backend/test/browser/uploads/gallery-limit`, `apps/backend/test/unit/validation/gallery-images-rule`, `e2e/tests/events/gallery.spec.ts`; new cases in eleven existing API test files, `save-during-upload`, `share-mode` and `share-links.spec.ts` (SH-E6).
- new tests (website): `test/events/event-gallery.test.tsx`; two cases in `test/browser/content/images.spec.ts`; four cases in `test/app-shell/images.test.tsx` (WP4).
- owner-decided behaviour change (website, D11): `test/events/event-gallery.test.tsx` › the ERROR case also asserts no credit line.
- Race tests: each holds one write after its count and before its commit; they fail without the upload lock (proven). Without the explicit lock on save they stay green, because every save also updates the record's row, which takes the same lock.
- Snapshot or baseline updates: the 14 shots in §1, approved (D10).

## 10. Deploy notes for the owner
- **Migration** `20261212120000_gallery_limit_trim`: a location or event gallery with more than ten images keeps its first ten (order number, then id). An image it lets go that nothing else uses (another gallery, a tour stop, a hero or profile image) is marked deleted, and the housekeeping job removes its files. One statement, safe to run twice. To see beforehand which galleries it trims: `SELECT "B", count(*) FROM "_ImageToLocation" GROUP BY "B" HAVING count(*) > 10;` and `SELECT "A", count(*) FROM "_EventToImage" GROUP BY "A" HAVING count(*) > 10;`.
- **Deploy the API, the admin app and the website together.** The website's event page asks for `images`, which an older API does not answer.
- No lockfile change and no new environment variable.

## 11. Flakes and noise
- FLAKE-11 (known), in the first final monorepo `verify:step` (`gallery-final`): the browser setup file failed to import (`Unexpected token '}'`) in one session, so 128 browser files did not load, at a load average of about 9–10. The browser project alone right after it passed all 144 files, and the full re-run `gallery-final-2` (load about 4–8) was green. Logged in `docs/testing/flaky-tests.md`.
- Noise: `map-style.json` fetch errors in the admin visual runs, `[next-prod] fetch failed` in the website gate, Emotion `:first-child` warnings.

## 12. Open points for the owner
### Q6 Hero and single-image credits without a picture
- **Context:** WP4 hides the credit of a gallery image that is not shown. Hero images and the other single images (event, location, tour, tour introduction, page and tour stop pages) still show their "©" line when their picture failed processing or is not ready. The same `caption` of `ApiImage` would cover them.
- **Options:** (a) apply the same rule to every hero and single image, in a later round or now; (b) keep them as they are.
- **Recommendation:** (a), so the rule holds for every visual; small, but it touches six page modules and their credit tests.

## 13. Leads for the next round
- KB-CV53DD (above): the gallery order belongs on the link, not on the image.
- The `plan-event-embed.md` text still says it is "recommended in one round with the event gallery"; the gallery is done, so the embed runs alone.
- The seed shift moved some tour and venue photos (the website's recorded world follows the seed), so the next re-record after a seed change will move shots again.

## 14. Not verified for this handover
- No manual check in a running admin app or website; the behaviour is proven by the API, browser, e2e and website tests.
- The mobile event list shot is 88 px shorter with two more events; not explained (content of the re-recorded world, not checked further).
- The explicit row lock on a save: no test can show it is needed, because every save also updates the record's row, which takes the same lock; it stays as defence in depth.
- The website `verify:step` of WP4 ran before a one-line guard in `ApiImage` (no caption under a placeholder drawn for a missing id); after it, the two gallery test files and `tsc` were re-run.
- The website `verify:step` ran before the last test-only edits of `fdc6969` (the two tightened gallery tests and the margin); after them, the event and location folders, `tsc` and lint were re-run, and the full gate `gallery-final` on `fdc6969` was `RESULT: OK`.

