# Round two – handover

Date: 2026-11-19 · Branch `chore/upgrade` · **Nothing is committed or staged.** All changes are in the working tree for your review.

Plan: `docs/testing/test-plan-round-two.md` (approved). Decisions: `docs/testing/decisions-log.md` R2-D1…R2-D19. Verification details: `docs/testing/round-two-verification.md`. Round-three input: `docs/testing/cross-cutting-sweep.md`.

## 1. Result

- **`npm run test:all`** (final run, after your answers were applied): RESULT OK. 567 passed, 306 `[BUG]` tests failing by assertion, 0 other failures, 0 skipped.
- **Stability:** verification ran `test:all` three times from a clean state with identical results; after the last round-two tests were added, three more full runs gave identical results (565 / 305 / 0). Your answers added two `[BUG]` tests and one normal test and turned one `[BUG]` test into a normal one (§6); their files (including e2e P15, which now opens the export by URL) ran 3× with identical results, then `test:all` once. No `[BUG]` test ever passed; every agent ran its own files 3×.
- **`npm run verify`:** exit 0.
- **Bug list** (`node scripts/test/check-bugs.mjs --summary`): 189 open entries – 9 critical, 21 high, 52 medium, 107 low; 53 are security issues.
  - **175 proven** by failing `[BUG]` tests (round one ended with 60 of 128).
  - **13 deferred to round three:** non-security sweep findings (KB-806…815, and KB-817…819 from your answers to Q27, Q30–Q32), the planned exception.
  - **1 exempt** with your approval: KB-701 (Q29). KB-6 is fixed and deleted (Q25).
- **All 22 round-one security issues** are now tested, plus 19 new ones found in round two (41 in the generated security list).

## 2. Security first – the nine critical bugs

All nine are proven by failing tests.
- **Anyone, without logging in, can create an administrator account** – two independent ways:
  - **S2 / SEC-2** (raised from high): an upload to `/image` with `connectWith.owner.create` creates a user with any role and password. S1 (uploads without login) makes it anonymous.
  - **KB-801 / SEC-801** (found by the sweep): the public `eventSuggestion` creates an administrator through `terms`, and turns the staff account that owns suggestions into an administrator with a new password through `heroImage.update`. The location suggestion uses the same pattern (not tested).
- **Any contributor can make themselves administrator:**
  - through `owner.update` on their own event, location, tour or page (EV-7, KB-306, KB-309, KB-312);
  - through the image, term and location inputs of every content save (KB-802 / SEC-802). **A fix that only guards `owner` does not close KB-802.** One guard on every raw relation input closes all of them, but each input needs its own test.
- **Anonymous uploads** (S1 / SEC-1) and **anonymous `POST /import`** (IO-5 / SEC-3).

Other notable security results: anonymous owner-email oracle in seven modules (S6), CORS with credentials for any origin (S5), tokens valid after logout or ban (S17), no login throttling (S9), suggestion submitters' name/email/phone public in `Event.meta` (KB-101), server paths in homepage highlights (KB-805), a contributor can make housekeeping delete any file (KB-202).

## 3. What changed in the repo (review list)

**Production code** – behaviour-preserving seams only. Full diff: `work/r2-seams.diff` (in the gitignored `work/` folder), or `git diff -- <the files below>`:
- N1 `scripts/generateSitemaps.ts` (`removeOldSitemaps`, `buildSitemaps`, guarded `run`); N2 `cron-jobs/cronDbHouseKeeping.ts` (`cronDbHouseKeepingRun`; the cron keeps its 30 s delay); N3 `scripts/dbConvertImages.ts` (guarded `run`); N4 `config/index.ts` `geoCodingBaseUrls` (defaults = today's URLs) used by `utils/geocoding/{here,nominatim,komoot}.ts`; N5 `scripts/processLocationDataImportFile.ts` (`run(argv)`, guard); N6 new `apps/api/src/processHandlers.ts`, called from `apps/api/src/index.ts`.
- **Beyond plan §6 (advisor-approved, R2-D16):** `scripts/processLocationDataExportFile.ts` `run(argv)` with guard.
- Comment-only: the two round-one `T1` comments reworded (no plan IDs in production code any more).
- **Yours (Q25):** formatting and one unused import in `packages/api/src/nexus-graphql/schema.ts`, `utils/tools.ts`, `db/seed/init.dev.ts`, `nexus-graphql/types/nexusTypesMap.ts` – the KB-6 fix; name KB-6 in the commit message. No behaviour change.
- **Prettier config (Q26):** `prettierrc.json` deleted, `.prettierrc.json` added with the code's style (double quotes, 80 columns, `trailingComma: "es5"`). Prettier now finds it; `prettier --check` reports the same files as before and `npm run lint` exits 0, so no file needs reformatting.

**Tooling:** `scripts/test/check-bugs.mjs` (reads `docs/known-bugs.md`; levels default / `--strict` / `--final`; `--summary`; filters `--scope`, `--wp`, `--module`, `--only`), `scripts/test/bug-scopes.mjs`, `scripts/test/security-view.mjs` (generates the security list), `scripts/test/repo-checks/` (read-only repo checks), `vitest.config.ts` (repo checks in the unit project).

**Test helpers** (`packages/api/test/support/`): `mail.ts` (Mailpit, pinned `v1.34.0`), `uploads.ts`, `images.ts`, `geocoder.ts`, `time.ts`, `interleave.ts` (deterministic races), `child-api.ts` (API in its own process for hang tests).

**Tests:** `packages/api/test/integration/{auth,uploads,images,content,import-export-r2,jobs}/`, `packages/api/test/unit/{auth,config,scripts}/`, `packages/core/test/unit/utils/`, `apps/backend/test/browser/admin/`, `apps/backend/test/unit/theme/`, `e2e/tests/admin/`, `scripts/test/repo-checks/`; the F18 and KB-4 round-one characterisation tests became `[BUG]` tests.

**Docs:** `CLAUDE.md` (new, repo root), `docs/testing/bug-policy.md` (new), `docs/known-bugs.md` (new format), `docs/known-security-issues.md` (now generated – never edit by hand), `docs/testing/cross-cutting-register.md`, `docs/testing/cross-cutting-sweep.md`, `docs/testing/round-two-verification.md`, this file, the support README and the README test paragraph.

## 4. The bug list in its new form

- One entry per bug, open bugs only. Each has Severity, Class, Module, What the code does, What it should do, Where (`file › function`, no line numbers), Proven by, and a `Security:` bullet if it is one.
- No stored counts: `node scripts/test/check-bugs.mjs --summary`.
- Security list: `node scripts/test/security-view.mjs` regenerates `docs/known-security-issues.md`; `check-bugs --final` fails if it is stale.
- Fixing a bug: the `[BUG]` test starts passing; remove `[BUG] <ID>` from its title and delete the entry (policy §3.6).
- The cross-cutting register is temporary; delete it after round three.

## 5. Definition of done (plan §5)

- RESULT OK, only `[BUG]` failures, by assertion – **met**.
- 0 flaky over 3 runs – **met**.
- `verify` exits 0 – **met**.
- Every security entry proven by a failing test – **met** (all 41 issues).
- No "not checked" register cell for the modules round two touched – **met** after the sweep; the 7 "suspected" cells became bugs with your answers.
- `check-bugs --strict` / `--final` pass – **met** after your answers (0 errors). KB-701 is exempt (Q29); the 13 deferred sweep entries are the planned exception.

## 6. Your answers (2026-11-19) and what they changed

No owner question is open. Details: decisions log R2-D19.
- **Q25:** KB-6 fixed by your lint changes; entry deleted.
- **Q26:** the code's style is kept; the Prettier config is renamed and matches it (see §3). The Prettier part of F44 is fixed; F44 now covers only the git hooks.
- **Q27, Q30:** events stay visible until their last day is over → KB-817 (homepage highlights, location event list, quick search), round three.
- **Q28:** the whole `allowScripts` block is yours (R2-D14).
- **Q29:** KB-701 exempt until F9 is fixed.
- **Q31:** unused images and other files are removed → KB-818 (events, tours, pages), round three; the sweep file lists the wider "other files" check.
- **Q32:** end before start is rejected → KB-819 (suggestions), round three.
- **Q20:** "View import" on a contributor's own export is disabled and not a link → new `[BUG] A8` browser test; e2e P15 opens the export by URL.
- **Q24:** exporting every match is intended ("Decided as intended"); the paging in `meta` is dropped → KB-816 with a `[BUG]` browser test; UI-c26 no longer pins it.

## 7. Decisions I made without you

Full text, alternatives and undo steps: `docs/testing/decisions-log.md`.
- **Tooling:** check-bugs warnings by default with `--strict`/`--final` (R2-D1); general scopes and modules (R2-D2, your request); `pending – round three` counts as deferred (R2-D18); my fixes to WP0 tooling (R2-D15).
- **Process:** F19 moved early (R2-D3); classes CONFIG and TOOLING added (R2-D11); only verification runs `test:all` (R2-D12); extra location-export seam (R2-D16); child-process API with deadlines for hang tests – deadlines are for hangs, never races (R2-D17); race tests use a 5 s bounded fallback so they pass, not hang, once fixed.
- **Ratings:** S2 / SEC-2 raised to critical; the five sweep security findings tested now rather than in round three (a code-reading rating was not enough for critical).
- **Intended behaviour chosen by agents** (each is in its entry; change it if you disagree):
  - Q6: on the spring clock-change day, 02:30 is pinned as 03:30 Berlin;
  - 50 MB as the abusive upload size for `/file` and `/import` too;
  - F4 accepts ERROR or FAILEDRETRY for the corrupt image;
  - F42's "should" requires `includes`;
  - either-or assertions: F35 (input error naming `lang` or fallback), F28 (field removed or filled), S13 (fields filtered or query refused);
  - KB-405 applies your Q15 answer to imports as well;
  - entry corrections from measurement: F36 (arrays are replaced, only `defaultPageSize` is a bug), F8 (`missionStatment` has no effect), S10 (retargeting through update is not possible today), F21 (latent on V8, proven by capturing the comparator), KB-204 (the upload never answers; the API keeps answering other requests);
  - SEC-12's Intended line rewritten to your §4.1 rule.
- **Disclosures:** one unintended request to the internet (Mailpit version check, R2-D13; you accepted it). Your dependency change is recorded (R2-D14).

## 8. Traps for whoever fixes bugs

- **Tests that change meaning after another fix:**
  - the anonymous `[BUG] S2` test passes once S1 is fixed even if S2 is not (the other six S2 tests keep proving it);
  - KB-3, KB-603, KB-604 also need UI-12 fixed (`FieldSelect` does not pass `isDisabled` on);
  - a fix for A11 that moves `"dark"` under `config` changes what the A9 colour tests compare.
  - fixing A8's `ownerId` part makes the own-record branch of `canView` match, which enables "View import" for contributors; that contradicts your Q20 answer unless `canView` drops the branch (the new `[BUG] A8` View test catches it).
- **Round-one tests to update with a fix:** KB-601/KB-602 break the "Tour author"/"Filtern"/"Pulication status" selectors (support README, events browser tests, the e2e smoke); XLS-c8 must change with KB-403; CSV-c19 conflicts with Q9 (CSV terms must be told apart from editor-added terms).
- **Harness gaps:**
  - `startTestApi` merges `culturemap.js` before the DAOs load – production does it the other way round. A config-only fix (KB-2, F36) can pass in tests and fail in production; WP3's two config tests import in production order. Round three: make the harness load in production order.
  - The F44 hooks test reads the git config of whoever runs it.
  - `verify` type-checks no test code (KB-702).
- **Rule slips (no damage found):** several agents rewrote shared docs as whole files instead of targeted edits. Verification's lost-edit checks (SEC lines, register index against all entries) found nothing lost.

## 9. Round three

Order proposed by the sweep (`docs/testing/cross-cutting-sweep.md`):
1. ACCESS and RAW-INPUT across all modules – one guard for every raw relation input, before the Apollo, Prisma and React upgrades.
2. KB-805 together with S13; then the location jobs (KB-806, KB-807, KB-814), location import/export (KB-808…811), KB-812, KB-813, KB-815.
3. Regression tests for the cells found correct.
4. The tests for your answers: KB-817, KB-818, KB-819, and the "other files" check for Q31.
Also: register cells marked "checked" with incomplete ID lists (listed at the end of the sweep file); location `suggestion` and event/tour highlights variants of KB-801/KB-805 are untested.

## 10. Before you commit or push

- **Working exploits are in the repo.** `docs/known-bugs.md` (S2, KB-801, KB-802, EV-7, KB-306/309/312), `docs/testing/cross-cutting-sweep.md` and the `[BUG]` tests (`uploads/upload-access.test.ts`, `images/suggestion-nested-writes.test.ts`, `content/nested-relations.test.ts`, `events/event-permissions.test.ts`) contain exact payloads for creating an administrator without logging in. The remote is `origin` on GitHub; check its visibility before pushing. A private remote is fine; for a public one, push only after the fixes, or move the payload details out first.

- `npm run lint` exits 0 (your four fixes, Q25; the renamed Prettier config, Q26). Lint covers `apps/backend/` including its tests, but no other test code.
- `verify` rebuilt `packages/*/dist`; rebuild before serving or deploying.
- After the first deploy: confirm one scheduled export, the 06:00 berlin.de sync, housekeeping, sitemaps and the image conversion still run (scripts now execute only when run directly).
