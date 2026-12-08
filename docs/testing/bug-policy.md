# Bug policy (binding for every agent and session)

Originally §3 (3.1–3.7) of the round-two plan (removed; git history), approved by the owner on 2026-11-19. Change it only with the owner.

Amended by the owner on 2026-11-19 (locations round): §3.1 step 2 now names the bug-list folder `docs/known-bugs/` and the rule for which file an entry goes in. The round-two plan keeps the old single-file wording as history.

Amended by the owner on 2026-11-19 (locations round): §3.1 step 2 adds the optional **Pattern** bullet (shared causes for generic fixes); §3.5 rule 5 and §3.6 follow from it.

Amended by the owner on 2026-11-21 (upgrade runbook, now `docs/runbook.md` §8): a bug that an upgrade step finds and fixes in the same step needs a red-first proof, not an ID or an entry. See "Listed exceptions" below.

### 3.1 A finding is recorded only with its test

When an agent finds a bug (while writing tests, reading code or fixing something else), it does the following in the same working step:

1. **Adds a failing `[BUG]` test.**
   - The title is `[BUG] <ID> <intended behaviour>`.
   - The test asserts the intended behaviour and fails by assertion today.
2. **Adds an entry to the bug list `docs/known-bugs/`.**
   - **Which file:** an entry whose **Module** bullet names exactly one module goes in `docs/known-bugs/<module>.md`; an entry that names two or more modules goes in `docs/known-bugs/cross-cutting.md`. When a later change adds or removes a module, the entry moves to the matching file in the same step. `README.md` in that folder holds the rules, "Decided as intended" and "Owner questions", never entries. `check-bugs` reports an entry in the wrong file as an error. *(Owner decision, 2026-11-19: the single file `docs/known-bugs.md` was split into this folder.)*
   - It goes in the right area section and uses the entry format: Severity, Class (§3.5), Module (§3.5), Pattern if one applies, What the code does, What it should do, Where, Proven by, and Security if it applies.
   - **Pattern** (owner decision, 2026-11-19): a pattern is a shared cause in code – one code location, or a set of copies of the same logic, where one generic change fixes every member. The entry names it as ``**Pattern:** `slug` `` (one or more slugs) when its **Where** lies in a location the pattern lists; the patterns are listed in the `## Patterns` table of `docs/known-bugs/README.md` (slug, what goes wrong, every code location or copy, generic fix). A bug in copied code that matches no pattern yet gets a new row. A pattern is not a class: the **Class** bullet names the kind of bug, the **Pattern** bullet the code one fix would change. `**Also:**` keeps its meaning (other IDs for the same bug). `check-bugs --pattern <slug>` lists a pattern's bugs.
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

In `[BUG]` titles and in the bug list, an ID like `D4` always means the README bug ID. Round decisions are numbered within their round's decisions file, and rounds before the restructure used prefixed IDs (`R2-D1`, `API-D4`, …), so they cannot be confused with bug IDs.

**New bugs** get the next free ID from the agent's own block, so two agents running in parallel never pick the same number:

- WP1: KB-101…119 and SEC-101…119
- WP2: KB-201…219 and SEC-201…219
- WP3: KB-301…319 and SEC-301…319
- WP4: KB-401…419 and SEC-401…419
- WP5: KB-501…519 and SEC-501…519
- WP6: KB-601…619 and SEC-601…619
- WP7: KB-701…719 and SEC-701…719

Locations round (owner approval of its plan, 2026-11-19; tag `round/locations`), with `block(90 + n)`: WP0 KB-9001…9019 and SEC-9001…9019, WP1 KB-9101…9119 and SEC-9101…9119, WP2 KB-9201…9219, WP3 KB-9301…9319, WP4 KB-9401…9419, WP5 KB-9501…9519, WP6 KB-9601…9619, WP7 KB-9701…9719 (SEC numbers alike). After this round the rule below continues above the highest number in use, i.e. above KB-9719 (owner answer QL-11).

Tours round (owner approval, 2026-11-20; tag `round/tours`), with `block(100 + n)`: WP0 KB-10001…10019 and SEC-10001…10019, WP1 KB-10101…10119, WP2 KB-10201…10219, WP3 KB-10301…10319, WP4 KB-10401…10419, WP5 KB-10501…10519 (SEC numbers alike). After this round the rule below continues above the highest number in use.
Round `users` (owner approval, 2026-11-20; tag `round/users`), with `block(106 + n)`: WP0 KB-10601…10619 and SEC-10601…10619, WP1 KB-10701…10719, WP2 KB-10801…10819, WP3 KB-10901…10919, WP4 KB-11001…11019, WP5 KB-11101…11119, WP6 KB-11201…11219, spare KB-11301…11319 (SEC numbers alike). After this round the rule below continues above the highest number in use.
Round `admin` (owner approval, 2026-11-20; tag `round/admin`), with `block(114 + n)`: WP0 KB-11401…11419 and SEC-11401…11419, WP1 KB-11501…11519, WP2 KB-11601…11619, WP3 KB-11701…11719, WP4 KB-11801…11819, WP5 KB-11901…11919, WP6 KB-12001…12019, WP7 KB-12101…12119, WP8 KB-12201…12219 (SEC numbers alike). After this round the rule below continues above the highest number in use.

Upgrade round `api` (owner approval of its plan, 2026-11-21; tag `round/api`), with `block(123 + n)`: WP0a and WP0c share KB-12301…12319 and SEC-12301…12319, WP1 KB-12401…12419, WP2 KB-12501…12519, … WP30 KB-15301…15319, WP17b KB-15401…15419 (SEC numbers alike). After this round the rule below continues above the highest number in use.

Upgrade round `chakra` (owner approval, 2026-11-22; tag `round/chakra`), with `block(158 + n)`: WP0 KB-15801…15819 and SEC-15801…15819, WP1 KB-15901…15919, WP2 KB-16001…16019, WP3 KB-16101…16119, WP4 KB-16201…16219, WP5 KB-16301…16319, WP6 KB-16401…16419, WP7 KB-16501…16519, WP8 KB-16601…16619, WP-V KB-16701…16719, WP9 KB-16801…16819, WP10 KB-16901…16919 (SEC numbers alike). After this round the rule below continues above the highest number in use.

Upgrade round `admin-deps` (2026-11-23; tag `round/admin-deps`), with `block(170 + n)`: WP0 KB-17001…17019 and SEC-17001…17019 (WP0a and WP0b agent 1), WP1 KB-17101…17119, … WP8 KB-17801…17819, WP-V KB-17901…17919, WP9 KB-18001…18019, WP10 KB-18101…18119; the parallel WP0b agents 2 and 3 KB-18201…18219 and KB-18301…18319; WP8m (maps) KB-18401…18419, WP-S (session flow) KB-18501…18519, the follow-up steps WP11–WP15 (AD-D19) KB-19001…19019 (SEC numbers alike). After this round the rule below continues above the highest number in use.

Round `fast-track` (owner approval, 2026-11-25; tag `round/fast-track`), with `block(200 + n)`: WP0 KB-20001…20019 and SEC-20001…20019, WP1 KB-20101…20119, WP2 KB-20201…20219, WP3 KB-20301…20319, WP4 KB-20401…20419, WP5 KB-20501…20519, WP6 KB-20601…20619, WP7 KB-20701…20719 (SEC numbers alike). After this round the rule below continues above the highest number in use.

Round `dead-code` (owner approval, 2026-11-26; tag `round/dead-code`), with `block(210 + n)`: WP0 KB-21001…21019 and SEC-21001…21019, WP1 KB-21101…21119 (SEC numbers alike). After this round the rule below continues above the highest number in use.

Round `graphql-17` (owner approval, 2026-11-26), with `block(212 + n)`: WP0 KB-21201…21219 and SEC-21201…21219, WP1 KB-21301…21319, WP2 KB-21401…21419, WP4 KB-21601…21619, WP5 KB-21701…21719 (SEC numbers alike). After this round the rule below continues above the highest number in use.

Round `admin-lists` (owner approval, 2026-12-01), with `block(230 + n)`: WP0 KB-23001…23019 and SEC-23001…23019, WP1 KB-23101…23119, WP2 KB-23201…23219, WP3 KB-23301…23319, WP4 KB-23401…23419, WP5 KB-23501…23519, WP6 KB-23601…23619, WP7 KB-23701…23719, WP8 KB-23801…23819 (SEC numbers alike). After this round the rule below continues above the highest number in use.

Round `event-end` (owner approval, 2026-12-08), with `block(240 + n)`: WP0 KB-24001…24019 and SEC-24001…24019, WP1 KB-24101…24119, WP2 KB-24201…24219 (SEC numbers alike). After this round the rule below continues above the highest number in use.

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
- **ACCESS** – role checks, owner taken from the request, writes to foreign records, nested writes through JSON inputs, owner and status fields in forms. Example: a contributor can save a record owned by another user, or set a status only an editor may set.
- **RAW-INPUT** – raw Prisma `where` or `data` input from the client, and missing input validation. Example: a list query passes a client-supplied `where` object to Prisma unchecked.
- **DATETIME** – time zones, DST, date ranges, begin/end order, derived first/last dates. Example: a date saved near midnight shows up one day early after a time-zone conversion.
- **I18N** – missing translations, wrong-language fallbacks, hard-coded labels. Example: a German screen shows an English button label because the text is hard-coded instead of translated.
- **ASYNC** – un-awaited promises, races, missing locks or transactions. Example: a job reports success before the promise that writes its file has settled.
- **JOB-STATUS** – status and exit codes of imports, exports and jobs. Example: an import that failed on every row still ends with status "done" and exit code 0.
- **FILES** – public storage, cleanup order, paths, downloads without login. Example: a file deleted from the database stays readable under its public URL.
- **DERIVED-DATA** – derived fields rebuilt wrongly (`fullText`, slugs, counts). Example: renaming a record leaves its search text with the old title.
- **QUERY** – arguments, pagination, filters and not-found handling. Example: a page size of 0 returns every row instead of none or an error.
- **OUTPUT** – internal data in API output. Example: a user query returns the password hash.
- **FORM-UI** – dirty state, validation and accessible names in the admin app. Example: changing a select does not mark the form as changed, so leaving the page loses the edit without a warning.
- **CONFIG** – site config and environment read wrongly or not at all. Example: a setting saved in the admin is ignored because the code reads an environment default instead.
- **TOOLING** – repo scripts, lint, formatting, hooks, seed imports, stale exported documents. Example: a lint script reports success without checking any file.

**Modules** that every class is checked against. Use exactly these names in `**Module:**` bullets: `events`, `locations`, `tours` (incl. tour stops), `pages`, `users` (incl. profile), `taxonomies` (incl. terms), `settings`, `homepage` (incl. highlights), `import-export`, `images-files`, `suggestions`, `search-geojson`, `scripts-jobs`, `admin-app` (admin app screens).

The `**Class:**` and `**Module:**` bullets on each entry are the record; `check-bugs --module <name>` lists a module's bugs.

**Rule for agents:**
1. Every bug entry you add or prove gets a `**Class:**` bullet (one or more classes) and a `**Module:**` bullet (one or more modules from the list above).
2. For each class, check the same pattern in the other modules that **your WP covers**.
   - Where it is present, it is a new bug: new entry plus `[BUG]` test (§3.1).
   - Where it is absent, write a normal test that pins the correct behaviour, if it is cheap.
3. For modules **outside your WP**, do not write tests. Report the suspicion to the orchestrator, or state it in the final message of a normal session, and record it as a bullet in `planning/backlog/leads.md` (class, module, what is suspected, **Where** as `file › function`; targeted edits as in §3.3).
4. A pattern you only suspect is not a bug yet. It becomes one only when you have checked it, and then it needs its test right away (§3.1).
5. When the bug's cause is shared or copied code, give it a `**Pattern:**` bullet (§3.1 step 2). If the pattern lists copies in your WP's scope, check those copies as in rule 2; copies outside your scope are reported and recorded as in rule 3. The Pattern bullets stay after the round: they are the record of which bugs one generic change would close.

### 3.6 When a bug is fixed

The `[BUG]` test starts passing, and `check-bugs` reports it as an error ("bug fixed or test wrong").

The person fixing the bug then, in the same change:
- removes `[BUG] <ID>` from the test title, so it becomes a normal test;
- **deletes** the entry from its file in `docs/known-bugs/`. If it was the last entry naming a pattern, the pattern's row in the `## Patterns` table of `docs/known-bugs/README.md` is deleted too (`check-bugs` warns about unused rows). There is no "Fixed" section: git history and the commit message (which names the ID) are the record, so the list only ever holds open bugs and shrinks as bugs are fixed.

### 3.7 Keeping maintenance cheap

The list should cost almost nothing to keep. These rules keep it that way:
- **Open bugs only.** The list covers known open bugs, not the project. Its target size is zero.
- **No stored numbers.** No counts, summary tables or line numbers in the lists. `check-bugs --summary` prints counts by severity, area, class, module, security and proof on demand.
- **One entry per bug.** Security details live in the bug entry (`**Security:**`). `docs/known-security-issues.md` is generated from the entries by a script and is never edited by hand; `check-bugs --final` reports it as an error when it is out of date.
- **No planning IDs in code.** Production code never mentions bug, seam, work-package or decision IDs; comments explain the reason in plain words. Tests carry a bug ID only in a `[BUG] <ID>` title.
- **Temporary documents end.** Plans, briefs and decisions logs belong to their round. They are not kept up to date afterwards.
- **Later option, not decided:** move the list to an issue tracker, with `[BUG] #<issue>` titles. Decided by the owner once the number of open bugs is falling.

---

## Listed exceptions to "test right away" (not part of the plan copy above)

- **Pending entries** (§3.2): `**Proven by:** pending – <reason>` when a seam, an owner decision or infrastructure is missing. `check-bugs` warns; `check-bugs --strict` fails until they are proven or exempt.
- **Exemptions** (§3.4): `**Proven by:** exempt – <reason> (owner decision <ref>)`, decided by the owner only.
- **Read-only agents** (reviewers, advisors, any session told not to change code): they do not write tests or list entries; they report each finding (with `file:line`) to the orchestrator or in their final message, and the agent or session that acts on it applies §3.1.
- **Found and fixed in the same upgrade step** (owner decision, 2026-11-21; `docs/runbook.md` §8). A step of an upgrade round may find a bug inside its scope and fix it in the same step. Such a bug gets no ID, no `[BUG]` title and no entry. The proof is red-first:
  - the test is written first and fails **by assertion** on the unfixed code, and the step's report shows the output;
  - the fix then makes it pass, and it is a normal test from the start;
  - the commit message and the round's handover describe the bug.
  A bug the step does not fix still gets the full §3.1 record.

## Tooling

- `node scripts/test/check-bugs.mjs` checks `[BUG]` tests against `docs/known-bugs/` (all files; misplaced entries are errors) and `docs/known-security-issues.md`: default (errors only for broken links between tests and entries), `--strict` (every entry proven or exempt, every SEC issue tested), `--final` (also Class and Module bullets, generated security list up to date), `--summary` (counts on demand). Filters: `--scope`, `--wp`, `--module`, `--only`. Details: `packages/api/test/support/README.md` › "Bug policy".
