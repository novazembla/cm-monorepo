# Round two test plan – a failing `[BUG]` test for every known bug

Status: **approved by the owner on 2026-11-19** · Date: 2026-11-19 · Branch `chore/upgrade`

The owner approved the plan with all defaults in §4: the security targets in §4.1, the answers in §4.2 and every default in §4.3. These defaults are now binding.

## 1. Goal

When round two ends, every entry in `docs/known-bugs.md` has at least one failing `[BUG]` test. That includes every security issue in `docs/known-security-issues.md`. A test may be missing only where the owner has granted an explicit exemption (§3.4).

- **Today:** 60 of 128 bug entries and 7 of 22 security issues have a failing test.
- **Round two scope:** 67 entries without a `[BUG]` test (Appendix A). The 68th, F19, was decided as intended (§4.2).
  - 66 are marked "no test yet".
  - F18 and KB-4 have only normal tests that pin today's behaviour.
  - D4 is counted among the 66. Today only its effect is tested, not the race.
- **Security:** the 15 security issues without a test are all among those 67 entries. Appendix B gives the SEC → bug ID mapping.
- **Standing rule:** from now on, any new bug gets a failing test as soon as it is found, together with its list entry (§3).

**Non-goals:**
- No bug fixes and no dependency upgrades.
- No production changes beyond the seams named in §6.
- The round-one plan, `docs/testing/test-plan.md`, stays as it is.

## 2. Ground rules carried over from round one

Every round-one rule still applies:
- Branch `chore/upgrade`. No agent commits, stages, stashes or switches branches.
- Use only the Testcontainers database. Never read `.env` or `.environment`.
- Never import `apps/api/src/index.ts` and never call `startApi()`.
- Tests assert intended behaviour and fail by assertion, not by crash or timeout. No `it.fails`, and no weakened assertions.
- Selector order: role + name → label → text → stable id.
- Test devDependencies only.
- Local markdown only.
- No network access apart from loopback. The berlin.de recorder stays the only permitted external request.

## 3. Bug policy (binding for every agent, in this round and afterwards)

WP0 copies this section word for word into `docs/testing/bug-policy.md`. It also creates a short repo-root `CLAUDE.md` that points to that file, so future sessions inherit the policy. The owner confirmed the new repo-root `CLAUDE.md` (2026-11-19).

### 3.1 A finding is recorded only with its test

When an agent finds a bug (while writing tests, reading code or fixing something else), it does the following in the same working step:

1. **Adds a failing `[BUG]` test.**
   - The title is `[BUG] <ID> <intended behaviour>`.
   - The test asserts the intended behaviour and fails by assertion today.
2. **Adds an entry to `docs/known-bugs.md`.**
   - It goes in the right area section and uses the entry format: Severity, Class (§3.5), Module (§3.5), What the code does, What it should do, Where, Proven by, and Security if it applies.
   - **Where** names the file and the function or component, for example `packages/api/src/dao/event.ts › daoEventUpdateBeginAndEnd`. **No line numbers**: they go stale with every nearby edit.
   - **Proven by** names the test as `<file> › <full test title>`.
3. **Adds the security details to the same entry if it is a security issue.**
   - A security issue is one entry, not two. The entry gets a `**Security:**` bullet: `SEC-n – <rating> – <what an attacker can do>`, plus the **Fix** idea if one is known.
   - `docs/known-security-issues.md` is a view of these entries; nobody edits it by hand (§3.7).
   - *(Transition ended on 2026-11-19 with the round-two bug-list step: the separate SEC entries are folded into the bug entries. Record verification and tests in the `**Security:**` bullet and regenerate the list with `node scripts/test/security-view.mjs`.)*
4. **Reports the finding** to the orchestrator, or in the final message of a normal session.

When an agent proves an existing entry, it changes that entry's **Proven by** from "no test yet" to the test.

### 3.2 When a test is not possible right away

Sometimes the test needs a missing seam, an owner decision or test infrastructure that does not exist yet. In that case:
- The entry still gets written, with `**Proven by:** pending – <reason>`, for example `pending – needs seam N3` or `pending – owner decision Q7`.
- The agent reports the pending item.
- `check-bugs` warns about pending entries. **When the round ends, no entry may be pending** unless it has an exemption (§3.4).

### 3.3 IDs and editing the shared lists

**One ID per bug.** The test title uses exactly the ID in the entry heading:
- `EV-`, `IO-`, `BD-`, `CSV-`, `XLS-` and `UI-` IDs from round one;
- README IDs `S…`, `D…`, `F…` and `A…`;
- `KB-` IDs.

For example, the test for entry `### S1 …` is titled `[BUG] S1 anonymous uploads …`.

In `[BUG]` titles and in `known-bugs.md`, an ID like `D4` always means the README bug ID. The round-two decisions log uses `R2-D1, R2-D2, …`, so its IDs cannot be confused with bug IDs.

**New bugs** get the next free ID from the agent's own block, so two agents running in parallel never pick the same number:

- WP1: KB-101…119 and SEC-101…119
- WP2: KB-201…219 and SEC-201…219
- WP3: KB-301…319 and SEC-301…319
- WP4: KB-401…419 and SEC-401…419
- WP5: KB-501…519 and SEC-501…519
- WP6: KB-601…619 and SEC-601…619
- WP7: KB-701…719 and SEC-701…719

Outside a round, a session takes the next free number above the highest one in use.

**Editing the shared lists while agents run in parallel:**
- Use only the Edit tool, with targeted replacements or inserts.
- Re-read the relevant part of the file just before each edit.
- Never rewrite the whole file, and never edit from a stale copy.
- Edit only your own entries: those of your WP (Appendix A) plus the new ones in your ID block.
- Never write or change counts. From the bug-list step on, the lists contain no stored counts at all; `check-bugs --summary` calculates them on demand (§3.7).

### 3.4 Exemptions

A bug may stay without a test only with an exemption. Its entry then reads `**Proven by:** exempt – <reason> (owner decision <ref>)`.
- An agent may propose an exemption.
- The orchestrator and the advisor review it, and the owner decides at the end of the round.
- The target is zero exemptions.

### 3.5 Cross-cutting bug classes: the same bug in other modules

Most bugs are not specific to one module. A missing ownership check on events probably also exists on locations, tours and pages. The same goes for a time-zone mistake in one import and the same date code elsewhere. Each bug therefore belongs to one or more **classes**, and every class is checked across **all modules**, not only where it was first found.

**Classes** (WP0 seeds them; an agent may propose a new one to the orchestrator):
- **ACCESS** – role checks, owner taken from the request, writes to foreign records, nested writes through JSON inputs, owner and status fields in forms. Examples: EV-5…8, IO-1, IO-4…8, S1, S2, S7, S10, S11, S15, UI-1, UI-9, UI-10, UI-12, KB-3.
- **RAW-INPUT** – raw Prisma `where` or `data` input from the client, and missing input validation. Examples: EV-7, S6, F37.
- **DATETIME** – time zones, DST, date ranges, begin/end order, derived first/last dates. Examples: EV-1, BD-2, BD-3, BD-13, UI-5, D5, D3.
- **I18N** – missing translations, wrong-language fallbacks, hard-coded labels. Examples: EV-2, BD-9, XLS-3, UI-21, A9.
- **ASYNC** – un-awaited promises, races, missing locks or transactions. Examples: KB-1, D4, D11, D12, D14, F30, UI-22.
- **JOB-STATUS** – status and exit codes of imports, exports and jobs. Examples: CSV-4, XLS-1, BD-11, BD-12, KB-4, F4.
- **FILES** – public storage, cleanup order, paths, downloads without login. Examples: S1, S3, XLS-2, XLS-6, F25, SEC-13.
- **DERIVED-DATA** – derived fields rebuilt wrongly (`fullText`, slugs, counts). Examples: EV-4, D13, CSV-6, IO-2.
- **QUERY** – arguments, pagination, filters and not-found handling. Examples: EV-3, F29, F31, F33, F38.
- **OUTPUT** – internal data in API output. Examples: S13, S18, KB-2.
- **FORM-UI** – dirty state, validation and accessible names in the admin app. Examples: UI-4, UI-5, KB-5, A5.
- **CONFIG** – site config and environment read wrongly or not at all. Examples: BD-6, S5, F6, F7, F36, KB-2.
- **TOOLING** – repo scripts, lint, formatting, hooks, seed imports, stale exported documents. Examples: IO-9, F9, F43, F44, KB-6.

**Modules** that every class is checked against. Use exactly these names in `**Module:**` bullets and in the register: `events`, `locations`, `tours` (incl. tour stops), `pages`, `users` (incl. profile), `taxonomies` (incl. terms), `settings`, `homepage` (incl. highlights), `import-export`, `images-files`, `suggestions`, `search-geojson`, `scripts-jobs`, `admin-app` (admin app screens).

**The register is temporary.** `docs/testing/cross-cutting-register.md` is a work list for rounds two and three, not a permanent document. Once round three has worked through it, it is deleted. From then on the `**Class:**` and `**Module:**` bullets on each entry are the record, and `check-bugs --module <name>` lists a module's bugs.

**Rule for agents:**
1. Every bug entry you add or prove gets a `**Class:**` bullet (one or more classes) and a `**Module:**` bullet (one or more modules from the list above).
2. For each class, check the same pattern in the other modules that **your WP covers**.
   - Where it is present, it is a new bug: new entry plus `[BUG]` test (§3.1).
   - Where it is absent, write a normal test that pins the correct behaviour, if it is cheap.
3. For modules **outside your WP**, do not write tests. Add a line to the register `docs/testing/cross-cutting-register.md` under the class:
   - `<module> – suspected (<file:line if seen>) | not checked – from <bug ID>`.
   - Editing rules as in §3.3: targeted edits, only your own lines.
4. A pattern you only suspect is not a bug yet. It becomes one only when you have checked it, and then it needs its test right away.

The register has one section per class. Each section lists every module as **checked: bug (IDs)**, **checked: correct (test)**, **suspected** or **not checked**.

### 3.6 When a bug is fixed

The `[BUG]` test starts passing, and `check-bugs` reports it as an error ("bug fixed or test wrong").

The person fixing the bug then, in the same change:
- removes `[BUG] <ID>` from the test title, so it becomes a normal test;
- **deletes** the entry from `known-bugs.md`. There is no "Fixed" section: git history and the commit message (which names the ID) are the record, so the list only ever holds open bugs and shrinks as bugs are fixed.

### 3.7 Keeping maintenance cheap

The list should cost almost nothing to keep. These rules keep it that way:
- **Open bugs only.** The list covers known open bugs, not the project. Its target size is zero.
- **No stored numbers.** No counts, summary tables or line numbers in the lists. `check-bugs --summary` prints counts by severity, area, class, module, security and proof on demand.
- **One entry per bug.** Security details live in the bug entry (`**Security:**`). `docs/known-security-issues.md` is generated from the entries by a script and is never edited by hand; `check-bugs --final` reports it as an error when it is out of date.
- **No planning IDs in code.** Production code never mentions bug, seam, work-package or decision IDs; comments explain the reason in plain words. Tests carry a bug ID only in a `[BUG] <ID>` title.
- **Temporary documents end.** Plans, briefs, the cross-cutting register and decisions logs belong to their round. They are not kept up to date afterwards.
- **Later option, not decided:** move the list to an issue tracker, with `[BUG] #<issue>` titles. Decided by the owner once the number of open bugs is falling.

## 4. Owner decisions

A `[BUG]` test needs a rule to assert. The defaults below become that rule if you approve the plan.

Where possible, tests use **clearly abusive inputs**: a huge upload, an HTML file sent as an image, 100 failed logins, a foreign Origin. Those tests fail today whatever exact limit you choose later.

### 4.1 Security targets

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

### 4.2 Product decisions that block a test (owner answers, 2026-11-19)

All of these come from the owner questions in `docs/known-bugs.md`.

- **D2 / Q22 – decided.** Deleting an image sets the hero or profile image relation to null. It never deletes content or users.
- **D3 / Q23 – decided.** Trashed content is purged after **90** days, and the code and the messages agree.
- **KB-2 / Q2 – decided.** `createdAt` and `updatedAt` stay visible. KB-2 is not a security issue. It stays a low bug, because the config block has no effect; the test asserts the documented config effect on a test key.
- **KB-3 / Q17 – decided.** The owner select is disabled for every non-editor, including on their own event. Owner confirmed: check the same owner select in every other module that has one (locations, tours, pages). That check is tracked as the cross-cutting class ACCESS (§3.5).
- **F18 / Q11 – no answer, so the default applies.** An import without `taxMapping.eventType` fails once, up front, with one clear message, before any row runs.
- **F19 / Q10 – decided as intended.** CSV-imported events are **not** flagged `isImported`. F19 gets no test. The bug-list step moves it to "Decided as intended, not bugs" (round-two scope drops from 68 to 67 entries).
- **KB-4 / Q8 – decided.** Every failed CSV import exits non-zero, the same as berlin.de (Q6).
- **A8 / Q20 – decided.** A contributor's "View import" action on their own export looks disabled until it works.

### 4.3 Questions that become bugs depending on your answer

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

## 5. Work packages

The work runs in the same order as round one:
1. WP0.
2. WP1–WP7 in parallel.
3. Verification.
4. The bug-list step.
5. The cross-cutting sweep.

Each WP owns its own test directories and its own entries in Appendix A. File ownership is as strict as in round one.

### WP0 – infrastructure and policy

1. **Change `check-bugs.mjs` so that `docs/known-bugs.md` is the single source of truth.**
   - Accept every ID form from §3.3 in `[BUG]` titles.
   - Read the **Proven by** bullets instead of `work/findings.md` `**Test:**` bullets. Round-one fragments stay as history.
   - Report an **error** for:
     - an entry with "no test yet" or an empty Proven by (round-two mode only);
     - a Proven by that names a test that does not exist or does not fail by assertion;
     - a `[BUG]` test whose ID has no entry;
     - two entries with the same heading ID;
     - an entry without a `**Class:**` or `**Module:**` bullet (from the end of the bug-list step on, `--final`);
     - a generated `docs/known-security-issues.md` that is out of date (`--final`).
   - Add `--summary`, which prints the counts by severity, area, class, module, security and proof (§3.7).
   - Report a **warning** for each `pending` entry.
   - Add a `--strict` flag that makes `pending` an error too. It is used at the end of the round.
   - Make the same cross-check between SEC entries and the bug IDs they reference.
2. **Write the cross-cutting register** `docs/testing/cross-cutting-register.md` (§3.5). Seed it with the classes, the module list and every round-one and README bug ID mapped to its classes. Mark each module as known bug, suspected or not checked.
3. **Write the bug policy:** add `docs/testing/bug-policy.md` (copied from §3) and the repo `CLAUDE.md` pointer, and add a "Bug policy" section to `packages/api/test/support/README.md`.
4. **Add the seams in §6.** Each one must be behaviour-preserving and reviewed by the advisor.
5. **Add test infrastructure:**
   - **Mailpit Testcontainer helper** for SEC-20 and F39.
   - **Upload helper:** multipart requests to `startTestApi`, with temporary upload directories inside the sandbox cwd.
   - **Geocoder stub servers** on loopback: autocomplete and geocode providers.
   - **Real `sharp`** on fixture images in the sandbox.
   - **Clock helper** with fake timers, for purge ages, token expiry and rate windows.
   - **A deterministic interleaving helper**, so races can be tested:
     - it holds a chosen promise (for example the token `deleteMany`) until the test releases it;
     - it uses `vi.spyOn` on the DAO or service export inside the `startTestApi` process.
   - **A `repo` check location** for tooling bugs: read-only tests in the unit project under `scripts/test/repo-checks/`. They run ESLint and Prettier programmatically, resolve imports and check files exist. They never write to git.
6. **Add smoke tests** for every new helper and seam. Finally, run `test:all`; it must give the round-one result unchanged.

### WP1 – Auth, sessions, tokens, CORS, public output (security)

**Entries:** S4, S5, S6, S9, S13, S16, S17, S18, F34, F39, KB-1.

- **Level:** integration via `startTestApi`. CORS tests use real HTTP requests with an `Origin` header.
- **KB-1:**
  - Use the interleaving helper: hold the old-token delete until the new token has been written.
  - Assert that the session survives.
  - Assert as well: two logins in a row both leave a usable session.
- **F39:** two users each request verification. When one user verifies, the other user's token must still work.

### WP2 – Uploads and images (security)

**Entries:** S1, S2, S3, S7, S11, D2, F37, F4, F26.

- **Level:** integration (REST routes and GraphQL image mutations), with real `sharp` for F4 and F26.
- **D2:** delete an image that is connected as a hero or profile image. The content and the user must still exist.
- **F4:** one corrupt image in a batch. The other images must reach READY, and the corrupt one ERROR.

### WP3 – Content API, core and API config

**Entries:** D5 (rest), D7 (rest), F28 (rest), S10, D11, D13 (rest), F8, F29, F30, F31, F33, F35, F38, F41, F42, KB-2, F36.

- **Level:** integration. F41 and F42 are unit tests in `packages/core/test/`. F36 and KB-2 are unit or integration tests on the config.
- **D11:**
  - Use the interleaving helper to make the 5th of the nine owner updates fail.
  - Assert that nothing changed (all or nothing).
- **F38:** `/geojson` via real HTTP.

### WP4 – Import/export remainder, CSV and XLSX remainder

**Entries:** S15, D4, D12, D14, F18, KB-4, F23, F24 (rest). F19 is out (decided as intended, §4.2).

- **Level:** integration with `run()`.
- **D4:**
  - Start two runs for the same import with the interleaving helper. The second run must refuse to start, or must wait.
  - Not by timing.
- **D12:** the interleaving helper delays the file delete. The mutation must not resolve before the file is gone.
- **F18 and KB-4:** keep the round-one characterisation tests until the decision. Then turn them into `[BUG]` tests that assert the decided rule.

### WP5 – Scripts, jobs, sitemaps, geocoding, location import

**Entries:** D3, F5, F6, F7, F10, F20, F21, F22, F25, F27, F40.

- **Level:** integration via the §6 seams. `child_process` is mocked where a job spawns scripts (F7, F27).
- **D3:** fake clock; content trashed 8 days ago must still exist after the purge.
- **F25:** an interleaving seam makes the sitemap build fail. The old sitemaps must still be there.

### WP6 – Admin SPA

**Entries:** A5 (rest), A8 (rest), A9, A10, A11, KB-3, KB-5.

- **Level:** browser (RTL via `renderWithProviders`). E2e only where the bug needs real navigation, such as A10 (persistence across reloads).
- **A11:** a unit test on the theme object. Chakra must resolve the key; assert the resolved style value.

### WP7 – Tooling and repo hygiene

**Entries:** F43, F44, KB-6, F9.

- **Level:** `repo` checks (read-only).
  - **KB-6:** ESLint on `packages/api/src` reports zero errors.
  - **F44:** Prettier resolves a config for a source file, and the git hooks path points to a directory that exists. Read with `git config --get`; no writes.
  - **F43:** every script path named in a `package.json` exists, and every relative markdown link in `docs/` and `README.md` resolves.
  - **F9:** every import in the seed scripts resolves.

### Verification

- Run `test:all` twice from a clean state, then `verify`.
- `check-bugs --strict`: every entry is proven or exempt, and nothing is pending.
- Diff Appendix A against `known-bugs.md` mechanically: every ID listed there has a failing test.
- Check the diff: only test files, test config, the §6 seams and docs are changed.

### Bug-list step

- Add the missing `**Class:**` and `**Module:**` bullets to all entries, round-one ones included.
- Replace every `file:line` in **Where** with `file › function or component` (§3.1).
- Fold each SEC entry into its bug entry as a `**Security:**` bullet (rating, what an attacker can do, fix idea), add a small script that generates `docs/known-security-issues.md` from the entries, and generate it (§3.7).

- Remove the stored counts and the summary table from `known-bugs.md` (§3.7); the handover quotes `check-bugs --summary` instead.
- Turn the decided owner questions into entries or move them to "Decided as intended".
- Write `docs/testing/round-two-handover.md`.

### Cross-cutting sweep (after the bug-list step)

This step extracts what still has to be covered in other modules.

- **One agent, read-only on code:**
  1. It reads the register and all `**Class:**` bullets.
  2. For each class × module cell that is still "suspected" or "not checked", it reads the code and classifies it: bug, correct, or not applicable.
  3. It cites `file:line` for each.
- **Output:** `docs/testing/cross-cutting-sweep.md`, one section per class, with the cells that need tests.
  - Confirmed patterns become new bug entries. Their tests are written in round three; the entry says `pending – round three`, a deliberate, listed exception to "test right away".
  - Each cell checked as correct gets a regression test proposal for round three.
- **Round three:** WP0 of round three turns this file into its plan. Its first priority is ACCESS and RAW-INPUT across all modules, before the Apollo, Prisma and React upgrades.

### Definition of done

- `npm run test:all` reports RESULT OK. The only failures are `[BUG]` tests, and they fail by assertion.
- The cross-cutting register has no class × module cell left as "not checked" for the modules round two touched.
- `check-bugs --strict` passes: 128 + N entries, each with a failing `[BUG]` test or an owner-approved exemption.
- Every entry with a `**Security:**` bullet is proven by a failing `[BUG]` test, and the generated `docs/known-security-issues.md` is up to date (`check-bugs --final`).
- 0 flaky tests over 3 runs.
- `npm run verify` exits 0. The gate excludes `[BUG]` tests as before.

## 6. Production seams (behaviour-preserving, applied by WP0)

These extend the round-one seams A1–A4 and U1–U5. Each one only exports or splits existing code; it does not change what the code does when run normally.

- **N1 – sitemaps:** export `generateSitemaps` and the delete/build steps as functions, with an `isMainModule` guard (F5, F25).
- **N2 – housekeeping and cron:** export the job bodies of `cronDbHouseKeeping`, `cronDbClearItems` and the trash purge, so a test can call one run directly (D3, D4, F27).
- **N3 – image conversion:** export the `dbConvertImages` batch function, with an `isMainModule` guard if it is a script (F4, F26).
- **N4 – geocoder:** read the provider base URL from the existing config, so tests can point it at a loopback stub. Production default unchanged (F6, F21, F22).
- **N5 – location CSV import:** `run()` export with an `isMainModule` guard, like A1–A4 (F20).
- **N6 – process handlers:** export the handler-installing function so a test can install it on a fake `process` (F10).
- **N7 – seed scripts:** none. F9 is checked by import resolution only.

If an agent needs any other seam, it stops and reports. The orchestrator asks the advisor, and every additional seam is listed in the handover.

## 7. Orchestration

- Working agents use Opus. The advisor is consulted:
  - before and after WP0;
  - on any seam beyond §6;
  - on test-vs-code doubts;
  - before the final report.
- **Separate run IDs:** WP agents set `CM_TEST_RUN_ID` to `r2-wpN`. They run only their own directories and `check-bugs --wp`, which now filters by the entry list in Appendix A.
- **Commands only WP7 or the verification agent may run:** `test:all`, `verify`, `test:gate`, `test:bugs`, `test:e2e*` and builds. WP6 may run single e2e specs once WP7 hands over the port lock; the README's "must not run concurrently" list applies.
- **Scratchpad:** `work/_orchestrator-scratchpad-r2.md`.
- **Briefs:** `work/briefs/r2/`.
- **Decisions log:** `docs/testing/decisions-log.md`, continued with `R2-D…` IDs.

## Appendix A – the 67 entries without a `[BUG]` test

Format: `ID – title (WP, level; where the intended behaviour comes from)`.

- **"Entry"** means the entry's **What it should do** line.
- **"§4.x"** means the default in this plan.

**Event API**
- D5 (rest) – event date update matches and rewrites dates wrongly (WP3, integration; entry)
- D7 (rest) – inline JSON literals dropped, caller's object mutated (WP3, unit or integration; entry)

**dataImport / dataExport API and REST upload**
- F28 (rest) – event query and type inconsistencies (WP3, integration; entry)
- S1 – anonymous uploads to `/image`, `/profileImage`, `/file`; SEC-1, critical (WP2, integration; §4.1)
- S2 – uploads take owner and relations from the request; SEC-2 (WP2, integration; §4.1)
- S3 – no size, type or rate limits on uploads; SEC-8 (WP2, integration; §4.1)
- S15 – import/export permission derived from the client's `type`; SEC-19 (WP4, integration; §4.1)
- D12 – import/export delete does not await the file delete (WP4, integration + interleaving; entry)
- D14 – a DataImport can be deleted while a run is in progress (WP4, integration + interleaving; entry)
- F37 – REST upload input handling (WP2, integration; entry)

**CSV event import**
- F18 – a missing `taxMapping.eventType` crashes every row (WP4, integration; §4.2)
- ~~F19~~ – decided as intended (§4.2); no test, moved to "Decided as intended" by the bug-list step
- KB-4 – failed CSV imports exit with different codes (WP4, integration; §4.2)

**XLSX export**
- F23 – operator precedence in the export status check (WP4, integration; entry)

**Admin SPA and scripts shown there**
- F24 (rest) – export script details (WP4, integration; entry)
- A5 (rest) – event date rows: mutation and no "add date" (WP6, browser; entry)
- A8 (rest) – list refetch and the "own" branch on import/export lists (WP6, browser; entry + §4.2)
- A9 – toast status ignored, dialog buttons hard-coded in English (WP6, browser; entry)
- A10 – the chosen UI language is not persisted (WP6, e2e; entry)
- A11 – Chakra theme keys at the wrong level (WP6, unit; entry)
- KB-3 – owner select enabled for a contributor on their own event (WP6, browser; §4.2)
- KB-5 – keyword search loses its accessible name once text is typed (WP6, browser; entry)

**Contract / core**
- F41 – `isParsableNumeric` returns true for every non-empty string (WP3, unit; entry)
- F42 – role permission dedupe uses `in` on arrays (WP3, unit; entry)

**Other API areas**
- S4 – any token type works as an access token; SEC-9 (WP1, integration; §4.1)
- S5 – CORS reflects any origin with credentials; SEC-10 (WP1, integration over HTTP; §4.1)
- S6 – anonymous filters on raw Prisma input; SEC-11 (WP1, integration; §4.1)
- S7 – image update and delete without ownership check; SEC-12 (WP2, integration; §4.1)
- S9 – no brute-force protection on login; SEC-14 (WP1, integration + clock; §4.1)
- S10 – tour stop ownership check ignores the target; SEC-15 (WP3, integration; §4.1)
- S11 – public suggestions can rewrite any image; SEC-7 (WP2, integration; §4.1)
- S13 – public queries expose internal data; SEC-17 (WP1, integration; §4.1)
- S16 – password reset reveals registered emails; SEC-20 (WP1, integration + Mailpit; §4.1)
- S17 – access tokens cannot be revoked; SEC-21 (WP1, integration; §4.1)
- S18 – the output blacklist does not recurse into nested arrays; SEC-22 (WP1, unit or integration; §4.1)
- KB-1 – login deletes old tokens without `await` (about 1 in 10 logins loses its session) (WP1, integration + interleaving; entry)
- F39 – `authVerifyEmail` deletes the verification tokens of all users (WP1, integration + Mailpit; entry)
- D2 – deleting a connected Image row deletes content or users (WP2, integration; §4.2)
- D11 – user delete changes nine owners without a transaction (WP3, integration + interleaving; entry)
- D13 (rest) – a partial user update blanks the user's `fullText` (WP3, integration; entry)
- F8 – homepage query fails or returns empty highlight terms (WP3, integration; entry)
- F10 – process handlers swallow exceptions and exit early (WP5, unit via N6; entry)
- F29 – `tour` without arguments returns the first tour (WP3, integration; entry)
- F30 – `setting(id)` filters an un-awaited Promise (WP3, integration; entry)
- F31 – `term(id)` not found gives a non-null violation instead of 404 (WP3, integration; entry)
- F33 – `pageSize > 500` uses different sizes for `skip` and `take` (WP3, integration; entry)
- F34 – public queries fail for some logged-in callers (WP1, integration; entry)
- F35 – search: invalid `lang`, unused `termIds`, console noise (WP3, integration; entry)
- F38 – `/geojson`: AND mode drops the `s` filter, a bad term id gives 500 (WP3, integration over HTTP; entry)

**Scripts and jobs**
- F40 – `htmlToText` replaces only the first `<br>` and `</p>` (WP5, unit; entry)
- D3 – trashed content is purged after 7 days, not 90 (WP5, integration via N2 + clock; §4.2)
- D4 – housekeeping can start a second import/export run, no lock (WP4, integration + interleaving via N2; entry; the ERROR effect is already proven by CSV-4 and XLS-1)
- F4 – one failing image leaves the whole conversion batch in PROCESSING (WP2, integration via N3; entry)
- F5 – sitemap index entries are joined with commas (WP5, integration via N1; entry)
- F6 – import geocoding uses the autocomplete provider setting (WP5, integration via N4; entry)
- F7 – script child processes ignore the site config (WP5, integration, mocked `child_process`; entry)
- F9 – seed scripts import a package that does not exist (WP7, repo check; entry)
- F20 – location CSV import dereferences missing fields (WP5, integration via N5; entry)
- F21 – the geocoding distance sort comparator never returns 1 for a larger distance (WP5, unit; entry)
- F22 – geocoder request and error handling defects (WP5, integration via N4; entry)
- F25 – sitemaps are deleted before the new ones are built (WP5, integration via N1; entry)
- F26 – image sizes upscale in one dimension (WP2, integration via N3; entry)

**Tooling and config**
- F27 – housekeeping logs the wrong count; spawn errors are never caught (WP5, integration via N2, mocked `child_process`; entry)
- KB-2 – `privateJSONDataKeys` in `apps/api/culturemap.js` has no effect (WP3, integration; §4.2)
- F36 – `updateApiConfig` duplicates arrays and ignores top-level `defaultPageSize` (WP3, unit; entry)
- F43 – stale scripts, dangling links and undeclared dependencies (WP7, repo check; entry)
- F44 – Prettier config not discovered; git hooks never run (WP7, repo check, read-only; entry)
- KB-6 – `npm run lint` fails at `HEAD` (WP7, repo check; entry)

**Count:** WP1 11 · WP2 9 · WP3 17 · WP4 8 · WP5 11 · WP6 7 · WP7 4 = **67**.

## Appendix B – security issues without a test, mapped to bug entries

Every security issue that has no test yet already has a bug entry, so proving that entry proves the SEC entry. The agent updates both: the bug entry's **Proven by**, and the SEC entry's **Verified** and **Test** lines.

- SEC-1 → S1 (WP2)
- SEC-2 → S2 (WP2)
- SEC-7 → S11 (WP2)
- SEC-8 → S3 (WP2)
- SEC-9 → S4 (WP1)
- SEC-10 → S5 (WP1)
- SEC-11 → S6 (WP1)
- SEC-12 → S7 (WP2)
- SEC-14 → S9 (WP1)
- SEC-15 → S10 (WP3)
- SEC-17 → S13 (WP1)
- SEC-19 → S15 (WP4). The consequence is already proven by IO-4; the `type` mismatch itself is not.
- SEC-20 → S16 (WP1)
- SEC-21 → S17 (WP1)
- SEC-22 → S18 (WP1)

Already tested in round one: SEC-3, SEC-4, SEC-5, SEC-6, SEC-13, SEC-16, SEC-18.

## Appendix C – what the approved §4.3 defaults mean for the work packages

**New bugs.** Each one gets a new `KB-` entry from the WP's ID block and a `[BUG]` test.
- Q1 – detect a slug collision between DE and EN (WP3)
- Q7 – the new-term warning follows the import language (WP4)
- Q9 – a re-import keeps manually added terms (WP4; it extends the CSV-6 entry rather than adding a new one)
- Q13 – DELETED and SUGGESTION events get their own labels in exports (WP4)
- Q14 – no trailing newlines in exported description cells (WP4)
- Q15 – a refused export run also leaves `log` and `errors` untouched (WP4; it extends XLS-1)
- Q16 – the owner select is labelled "Owner", not "Tour author" (WP6)
- Q19 – fix the untranslated texts "Filtern" and "Pulication status", and the delete dialog that asks about "the user" (WP6)

**Pinned, no bug.** A normal test pins the behaviour.
- Q6 – DST 02:30 times keep the Berlin wall time (WP4; a normal test, or a `[BUG]` test if today's code differs)

**No change.** The `What it should do` line of the existing entry is updated; no new test.
- Q4 – an editor may change another editor's import (WP4 adds a normal test that pins it)
- Q18 – yup's generic "This field is a required field" stays
- Q3 / IO-9 – delete the stale core documents
- Q5 / BD-13 – fix the code (local midnight)
- Q12 / XLS-3 – "Importiert" / "Importiert mit Warnung(en)"
- Q21 / UI-21 – show "Trans. not found"
