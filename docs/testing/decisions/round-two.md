# Decisions log – round two (R2-D…)

Part of the decisions log (index: `docs/testing/decisions-log.md`); moved unchanged from the former single file.

IDs `R2-Dn` are decisions; `D1`…`D19` (`round-one.md`) are round-one decisions, and `D4` etc. in `[BUG]` titles are README bug IDs.

### R2-D1 check-bugs: known-bugs.md is the source; three levels instead of "error" for unproven entries
Plan §5 WP0 item 1 lists "no test yet" as an error in round-two mode. WP0 made it a warning by default (one summary line with count and IDs) and an error only with `--strict` (Verification) and `--final` (after the bug-list step: also Class bullets and Summary counts). Reason: `test:all` must stay RESULT OK during the round while 67 entries are still unproven, and Verification runs before the bug-list step adds Class bullets and updates counts. The broken-link checks (unknown ID, missing/passing/crashing Proven-by test, Proven-by title without `[BUG] <ID>`, duplicate IDs, SEC → bug ID) are errors at every level. New strictness compared with round one: Proven-by tests are matched by file + exact test title (round one matched file + ID), and a crash-like failure of a Proven-by test is an error (round one: warning). The SEC "tested" rule uses the entry's first `SEC-n` (IO-7's "(and SEC-2)" does not prove SEC-2), which reproduces the plan's 15 untested SEC entries. Round-one `docs/testing/findings/` and `work/findings.md` stay as history; `run-suite` no longer runs `assemble-findings.mjs` (the script still works by hand). Alternatives: errors from day one with a `--lenient` flag in `test:all` (inverts the safe default). Undo: make `strict` the default in `scripts/test/check-bugs.mjs` `parseArgs`.

### R2-D2 Filter generalised to scopes and modules (owner request); `--wp` means the round-two WP
At the owner's request the per-WP filter is a general mechanism: `--scope <name>` (repeatable) with named sets in one data module `scripts/test/bug-scopes.mjs` (explicit IDs, ranges like `KB-301..319`, regex patterns, module names, excludes), `--module <name>` on `**Module:**` bullets (parser ready; reports "no entries carry Module bullets" until the bug-list step adds them; `--final` does not require them yet), `--only`; filters intersect. Scopes `r1-wp1…7` reproduce round one by ID family, `r2-wp1…7` are Appendix A + the WP's KB/SEC block + CSV-6/XLS-1 for r2-wp4, F19 excluded. `--wp WPn` is an alias for `<CURRENT_ROUND>-wpN` with `CURRENT_ROUND = "r2"`; the round-one directory filter (`WP_DIRS`) is gone, because WP4 adds tests inside round-one files. `test:bugs -- --wp` runs the scope's `[BUG]` tests by title (`-t` / `--grep`) in all directories. Undo: add a `dirs` key to scope definitions and filter tests by directory again in `checkBugs`/`run-suite`.

### R2-D3 F19 moved to "Decided as intended" now
Plan §4.2 assigns the move to the bug-list step. WP0 did it now (one targeted edit: entry removed from "CSV event import", one bullet added to "Decided as intended" with "owner, 2026-11-19, plan round two §4.2"), so `check-bugs` and the r2 scopes see 67 open entries from the start. Summary counts and owner question 10 are untouched (the bug-list step updates them); `check-bugs --final` reports the count mismatch until then. Undo: move the bullet back into a `### F19` entry.

### R2-D4 Mail capture with Mailpit, pinned image pulled from Docker Hub
Plan §2 allows no network beyond loopback; pulling a public Docker image is infrastructure (as for `postgres:13.13-alpine`). WP0 pulled `axllent/mailpit:v1.34.0` (pinned tag, not `latest`; the local `latest` was v1.11.1). The container runs with `MP_SMTP_AUTH_ACCEPT_ANY`, `MP_SMTP_AUTH_ALLOW_INSECURE` (TEST_ENV sends SMTP credentials) and `MP_DISABLE_VERSION_CHECK`. Tests talk to it only over loopback. Alternative: an in-process loopback SMTP sink (needs a new dependency such as `smtp-server`, or a hand-written SMTP dialogue). Undo: replace `packages/api/test/support/mail.ts`; nothing else depends on the image.

### R2-D5 runScript resets the module registry after each run as well
A run's `config` (for example a refused `db.url` to make the sitemap build fail) stayed in the module registry, so a later `import()` in the same test file got the poisoned config (measured: `cronDbClearItems` silently used the dead URL). `runScript` now calls `vi.resetModules()` before and after the run. No round-one test relied on the leak (all pass). Undo: remove the second `vi.resetModules()` in `packages/api/test/support/scripts.ts`.

### R2-D6 Seams N1–N6 shape
N1 splits `generateSitemaps.ts` into exported `removeOldSitemaps(folder)` and `buildSitemaps(folder, prisma)` called by the unchanged job (also exported as `generateSitemaps`/`run`), plus the `isMainModule` guard. N2 splits `cronDbHouseKeeping` into `cronDbHouseKeepingRun()` (body) and the cron wrapper (sleep 30 s, then body); `cronDbClearItems` (which contains the trash purge) was already callable for one run and is unchanged. N3/N5 follow the round-one A3 pattern. N4 adds `apiConfig.geoCodingBaseUrls` with today's three URLs as defaults. N6 moves the handlers verbatim into `apps/api/src/processHandlers.ts` (`installProcessHandlers(proc = process)`), called from `index.ts` at the same point before `start()`. F25 needs no extra seam: a refused `db.url` makes the build fail after the delete step. Full diff: `work/r2-seams.diff`. Undo: revert those files.

### R2-D7 Two proposed classes in the register
Some entries fit none of the eleven classes of plan §3.5 (site config read wrongly: BD-6, F6, F7, F36, plus parts of KB-2 and S5; tooling: F9, F43, F44, KB-6, part of IO-9). The register lists them under proposed classes CONFIG and TOOLING, outside the class × module grid. Where a regular class also fits (IO-9 QUERY, KB-2 OUTPUT, S5 ACCESS) the entry carries it too. The orchestrator decides whether to accept them. Undo: delete the "Proposed classes" section.

### R2-D8 No IDs in production code (owner rule)
Owner rule (2026-11-19): `packages/*/src` and `apps/*/src` mention no bug, plan, seam, WP or decision IDs; comments explain the why in plain words. The round-two seams follow it. Not changed (round-one files outside WP0's seams): `nexusTypesEvent.ts` (`@ts-expect-error T1 …`) and `types/missing/minimist.ts` ("seam T1"). In test code bug IDs stay only in `[BUG]` titles and smoke test names that name a call site.

### R2-D9 bug-policy.md: verbatim copy plus a separate exceptions section
`docs/testing/bug-policy.md` holds plan §3.1–3.6 word for word (checked by diff). Because the repo `CLAUDE.md` says the file "also lists the exceptions", a clearly separated section after the copy lists them (pending, exemptions, the sweep's `pending – round three`, read-only agents report instead of writing tests) and points to the tooling. Undo: delete that section.

### R2-D10 Maintenance rules §3.7 (owner, 2026-11-19)
The owner approved cheaper-maintenance rules (plan §3.7 and changed §3.1, §3.3, §3.5, §3.6, §5): open bugs only (fixed entries are deleted), no stored counts or line numbers, one entry per bug with a `**Security:** SEC-n – rating – text` bullet, a generated `known-security-issues.md`, no planning IDs in production code, temporary documents end with their round. Consequences in WP0: `bug-policy.md` re-copied from the current §3.1–3.7; the Summary-count check (R2-D1) is dropped; `--summary` prints counts on demand; `--final` = `--strict` + Class and Module bullets + a marked, empty hook for the generated security list (the bug-list step writes the generator); the parser accepts `**Where:**` as `file:line` and `file › function` and the new `**Security:**` form, and an SEC id counts as existing if it is in `known-security-issues.md` or defined by such a bullet; the `--strict` SEC rule is now entry-based (an SEC issue is tested when an entry whose first SEC reference is that issue is proven), so it keeps working once the security list is generated. The register intro says it is a temporary work list for rounds two and three. Undo: restore the previous check-bugs rules from R2-D1.

### R2-D11 Classes CONFIG and TOOLING added (orchestrator, 2026-11-19)
WP0 found entries that fit none of the eleven classes of plan §3.5 (BD-6, S5, F6, F7, F36, KB-2; IO-9, F9, F43, F44, KB-6). The orchestrator accepted the two proposed classes before WP1–WP7 started, so all agents tag with the same set. Plan §3.5 and `bug-policy.md` (verbatim copy) list them; the register has sections for both. The module names in §3.5 were also fixed to the exact slugs used by `check-bugs --module` (`events` … `admin-app`). Alternative: fold them into existing classes (CONFIG into OUTPUT/JOB-STATUS) — rejected, it blurs the sweep. Undo: remove the two bullets and register sections; re-tag the entries.

### R2-D12 Only the verification agent runs `test:all` in round two (orchestrator, 2026-11-19)
Plan §7 allows WP7 to run `test:all`, `verify` and e2e. In round two WP7 only writes read-only repo checks, and a full run while six other agents run Vitest would compete for ports and `e2e/.state.json`. So WP7 runs only its own files; WP6 is the only agent that runs e2e (its own specs); `test:all` and `verify` run only in Verification. Undo: none needed.

### R2-D13 Unintended external request during WP0 (disclosure, 2026-11-19)
While setting up mail capture (R2-D4), WP0 ran `docker run axllent/mailpit:latest version` once. Mailpit's `version` command checks GitHub for the latest release, so one request went to the internet. No project or personal data was sent (a plain release lookup). The test container now runs the pinned `v1.34.0` with `MP_DISABLE_VERSION_CHECK`. Recorded so the owner knows plan §2 was breached once.

### R2-D14 Dependency change during round two is the owner's (2026-11-19)
`@swc/core` 1.13.5 → 1.16.22 (`apps/backend/package.json`), root `@types/node` ^22 → ^24, the `"@swc/core@…": true` keys in the root `package.json` and the resulting `package-lock.json` changes (08:33–08:34) were made by the owner, not by an agent. Verification found the whole root `allowScripts` block (18 keys) is new; the owner confirmed on 2026-11-19 that the other 15 keys are theirs too (round-two owner question Q28), so the whole block is the owner's. Verification reports them as owner changes, separately from the 14 accepted round-one bumps. The owner also accepted the one-off Mailpit version check (R2-D13).

### R2-D15 Orchestrator fixes to WP0 tooling during round two (2026-11-19)
- `scripts/test/repo-checks/support.ts` `lintFiles`: added `parserOptions.tsconfigRootDir` = repo root. Without it every file was a fatal parse error, because the test cwd is the sandbox (found by WP7). The WP0 smoke now also asserts that no message is fatal.
- `scripts/test/check-bugs.mjs`: a **Proven by** line may start with a note in parentheses followed by the test sub-bullets (agents wrote "(deterministic: …)" and kept old notes like "(the `/import` part is IO-5)").
- `scripts/test/repo-checks/check-bugs.test.ts`: no longer pins the number of proven/unproven entries (60/67); it changes whenever a bug is proven, found or fixed (§3.7).

### R2-D16 Extra seam: location CSV export `run()` (approved beyond plan §6)
Approved by the orchestrator and advisor after WP1–WP7: `packages/api/src/scripts/processLocationDataExportFile.ts` exports `run(argv = process.argv.slice(2))` (`doChores`) with an `isMainModule` guard, exactly like the location import (N5). Behaviour-preserving: the cron path `node dist/scripts/processLocationDataExportFile.js --exportId=n` still runs the job (direct-run smoke: exits 1 without `--exportId`, as before). `runScript("processLocationDataExportFile")` added. No seam for `settings.homepage.highlights.clear.ts` (declined). Diff appended to `work/r2-seams.diff`. Undo: revert the file.

### R2-D17 Child-process API helper for hang and event-loop tests
Needed for KB-203 (multer hang + unhandled rejection) and KB-204 (a 50 MB CSV without line breaks blocks the event loop for minutes): in-process, such tests would hang or block the Vitest worker. `packages/api/test/support/child-api.ts` starts the API from src in its own process (node + tsx loader in one process, so a SIGKILL leaves no wrapper orphan), assembled like `startTestApi()` (no `startApi()`, no crons), on an ephemeral loopback port, cwd in the test sandbox, against the worker's test DB, with the production process handlers. `@culturemap/core` resolves to src through a per-child tsconfig (`TSX_TSCONFIG_PATH`), so a stale `packages/core/dist` does not matter. Deadlines (`fetchWithDeadline`, `withDeadline`) detect hangs and are not a race tool. Alternative: reuse the e2e stack (fixed ports 4498/4499, `e2e/.state.json`, `startApi()` with crons) – rejected, it cannot run in parallel. Undo: delete `child-api.ts`, `child-api-entry.ts` and their smoke.

### R2-D18 `pending – round three` is a deferred state in check-bugs (orchestrator, 2026-11-19)
The bug policy lists the cross-cutting sweep's `pending – round three` as a deliberate exception to "test right away". `check-bugs` now parses it as **deferred**: reported as one grouped note and in `--summary`, never an error under `--strict`/`--final`; an SEC issue whose entries are all deferred or exempt is not an error either. Every other `pending – …` stays an error under `--strict`. `CLAUDE.md` now describes the generated security list and this state. Undo: drop the `deferred` branch in `parseProvenBy`.

### R2-D19 Owner answers to the round-two questions applied (2026-11-19)
The owner answered Q20 and Q24–Q32. Applied:
- Q25: the four lint fixes are the owner's; KB-6 is fixed and its entry deleted (the lint repo check stays a normal test). The commit that contains the four files should name KB-6.
- Q26: the code's style wins. The config was renamed from `prettierrc.json` to `.prettierrc.json`, so Prettier finds it, and set to the code's style (double quotes, 80 columns, `trailingComma: "es5"`). `prettier --check` on all four source trees reports exactly the same files before and after; `npm run lint` exits 0. This fixes the Prettier part of F44 (its test lost `[BUG] F44`; a normal test pins the style). Undo: restore `prettierrc.json` from git and delete `.prettierrc.json`.
- Q20: "View import" on a contributor's own export is disabled and not an active router link: new `[BUG] A8` browser test. e2e P15 opens the export by URL instead of clicking that link.
- Q24: exporting every match is intended ("Decided as intended"); storing the paging in `meta` is a bug: KB-816 with a `[BUG]` browser test. UI-c26 no longer pins `pageIndex`/`pageSize`.
- Q27, Q30, Q31, Q32: the seven suspected sweep cells became KB-817, KB-818, KB-819, `pending – round three` like the other sweep findings. Q31 ("images and other files") is wider than the cells checked; the sweep file lists it as a round-three check.
- Q28: R2-D14 now covers the whole `allowScripts` block.
- Q29: KB-701 is exempt until F9 is fixed.
Alternative for Q26: keep the file undiscovered and only change its contents – rejected, it would have no effect.

### R2-D20 Q18 reversed: a required choice gets a specific message (owner, 2026-11-20)
The round-two default Q18 ("keep yup's generic message for a required taxonomy", approved with the other §4.3 defaults) is reversed. The owner: "I actually would expect everywhere 'Please select at least one item' or something more specific than a required field message." The "Decided as intended" line for Q18 is removed from `docs/known-bugs/README.md`; KB-10409 (`docs/known-bugs/admin-app.md`) is the bug, with `[BUG]` tests for the taxonomy groups and the tour stop location.
Undo: put the README line back and remove the taxonomy part of KB-10409 and its tests.

## Owner decisions of the round-two plan (moved verbatim from `test-plan-round-two.md` §4)

"plan round two §4.1", "§4.2" and "§4.3" in bug entries refer to the sections below. Other section references inside it point to the round-two plan, which was removed from the repo (git history).


A `[BUG]` test needs a rule to assert. The defaults below become that rule if you approve the plan.

Where possible, tests use **clearly abusive inputs**: a huge upload, an HTML file sent as an image, 100 failed logins, a foreign Origin. Those tests fail today whatever exact limit you choose later.

### §4.1 Security targets

- **SEC-1 (S1).** Anonymous `/image`, `/profileImage` and `/file` are rejected with 401 or 403, and nothing is stored. Already decided as Q12 in the round-one plan, §9.
- **SEC-2 (S2).** When logged in, the owner comes from the token. `ownerId` in the form is ignored or rejected. `connectWith` cannot attach anything to another user's records. Already decided as Q24.
- **SEC-8 (S3).** No exact limits are set here; you choose them when fixing.
  - A 50 MB upload to `/image` is rejected.
  - An HTML or SVG file posted as an image is rejected.
  - 11 `/suggestionImage` requests from one client within 1 minute are throttled: at least one of them gets 429 (limit: 10 per minute).
- **SEC-9 (S4).** A refresh token or preview token used as an access token is rejected.
- **SEC-10 (S5).** A request with `Origin: https://evil.example` does not get that origin back in `Access-Control-Allow-Origin` together with `Allow-Credentials: true`. Only configured origins are reflected.
- **SEC-11 (S6).** An anonymous caller cannot filter on fields it cannot read, such as owner email or password hash. The request is rejected, or the filter is ignored.
- **SEC-12 (S7).** Updating or deleting another user's image without editor rights is rejected, and the image stays unchanged.
- **SEC-7 (S11).** A public suggestion cannot change an existing image that it did not create.
- **SEC-14 (S9).** After 10 wrong passwords for one account, further attempts are throttled or blocked. The test asserts that the 11th attempt is refused, even with the correct password, within the same minute.
- **SEC-15 (S10).** A tour stop cannot be connected to another user's tour, or have its target changed to one, without editor rights.
- **SEC-17 (S13).** Anonymous public queries do not return the internal fields named in the SEC-17 entry.
- **SEC-19 (S15).** The import/export permission check uses the record's stored `type`, not the `type` sent by the client.
- **SEC-20 (S16).** A password reset request gets an identical response for a registered and an unregistered email. The mail goes only to the registered address; the test checks this with Mailpit.
- **SEC-21 (S17).** After logout, the access token issued before logout is rejected. Decided: the token is rejected immediately (a server-side check).
- **SEC-22 (S18).** The output blacklist also removes blacklisted keys inside nested arrays.

### §4.2 Product decisions that block a test (owner answers, 2026-11-19)

All of these come from the owner questions in `docs/known-bugs.md`.

- **D2 / Q22 – decided.** Deleting an image sets the hero or profile image relation to null. It never deletes content or users.
- **D3 / Q23 – decided.** Trashed content is purged after **90** days, and the code and the messages agree.
- **KB-2 / Q2 – decided.** `createdAt` and `updatedAt` stay visible. KB-2 is not a security issue. It stays a low bug, because the config block has no effect; the test asserts the documented config effect on a test key.
- **KB-3 / Q17 – decided.** The owner select is disabled for every non-editor, including on their own event. Owner confirmed: check the same owner select in every other module that has one (locations, tours, pages). That check is tracked as the cross-cutting class ACCESS (§3.5).
- **F18 / Q11 – no answer, so the default applies.** An import without `taxMapping.eventType` fails once, up front, with one clear message, before any row runs.
- **F19 / Q10 – decided as intended.** CSV-imported events are **not** flagged `isImported`. F19 gets no test. The bug-list step moves it to "Decided as intended, not bugs" (round-two scope drops from 68 to 67 entries).
- **KB-4 / Q8 – decided.** Every failed CSV import exits non-zero, the same as berlin.de (Q6).
- **A8 / Q20 – decided.** A contributor's "View import" action on their own export looks disabled until it works.

### §4.3 Questions that become bugs depending on your answer

The owner approved every default below. Each default that means "change today's behaviour" becomes a bug: the bug-list step adds an entry, and the WP that owns the area adds a `[BUG]` test. These bugs are not counted among the 67 entries.

- Q1: slug collision between DE and EN – default: detect it
- Q4: an editor changes another editor's import – default: allowed
- Q6: DST 02:30 times – default: pin Berlin wall time
- Q7: language of the new-term warning – default: follow the import language
- Q9: re-import keeps manually added terms – default: keep them
- Q12: German export labels – default: "Importiert" / "Importiert mit Warnung(en)"
- Q13: labels for DELETED and SUGGESTION in exports – default: own labels
- Q14: trailing newlines in exports – default: remove
- Q15: a refused run leaves `log` and `errors` untouched – default: yes
- Q16: "Tour author" – default: "Owner"
- Q18: required-taxonomy message – default: keep yup's message
- Q19: untranslated texts – default: fix
- Q21: missing EN title in the EN list – default: show "Trans. not found"
- BD-13 / Q5: the autumn DST date – default: fix the code
- IO-9 / Q3: stale core documents – default: delete them

