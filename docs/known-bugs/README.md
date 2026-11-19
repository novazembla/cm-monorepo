# Known bugs

Branch `chore/upgrade`. This folder is the single list of the **open** bugs known today (policy: `docs/testing/bug-policy.md`, §3.7 for the maintenance rules). It holds open bugs only; its target size is zero.

**Where entries go** (owner decision, 2026-11-19; the list used to be one file, `docs/known-bugs.md`):
- An entry whose **Module:** bullet names exactly one module lives in `<module>.md` (`events.md`, `locations.md`, … `admin-app.md`; module names: policy §3.5).
- An entry whose **Module:** bullet names two or more modules lives in `cross-cutting.md`.
- When a change adds or removes a module, move the entry to the matching file in the same step (cut and paste the whole entry, unchanged otherwise). `check-bugs` reports an entry in the wrong file as an error.
- Inside each file, entries sit under the same area headings as before (`## Event API`, `## Scripts and jobs`, …); add a missing area heading when you need it. `check-bugs --summary` counts by area, class and module across all files.
- This README holds the rules, the area notes, "Decided as intended" and "Owner questions" – never an entry.
- Editing while agents run in parallel: policy §3.3 applies per file (Edit tool, targeted inserts, re-read before each edit, only your own entries).

- **Fixed = entry deleted.** Whoever fixes a bug removes `[BUG] <ID>` from its test title (it becomes a normal test) and deletes the entry in the same change. There is no "Fixed" section: git history and the commit message, which names the ID, are the record.
- **No stored numbers.** The list keeps no counts, summary tables or line numbers; counts are calculated on demand (last line of this introduction).
- **One entry per bug.** Security details live in the entry's `**Security:**` bullet. `docs/known-security-issues.md` is generated from these entries by `node scripts/test/security-view.mjs`; never edit it by hand (`check-bugs --final` reports it when it is out of date).

**Sources** (round one): the `[BUG]` findings of round one (`docs/testing/findings/`), the defect tables in `docs/project/README.md` §6 (S…, D…, F…, A…) with the owner decisions recorded there, the round-one security list (SEC-1…SEC-22), `docs/testing/decisions-log.md` (D1…D19, R2-D1…) and `docs/testing/test-plan.md` §10 (owner decisions Q1…Q24 on intended behaviour). Round two (`docs/testing/test-plan-round-two.md`) added the `KB-n01…` entries and the security issues SEC-1xx…7xx.

**IDs.** Each entry is headed by one ID, and its `[BUG]` tests use exactly that ID:
- **Test ID** (`EV-`, `IO-`, `BD-`, `CSV-`, `XLS-`, `UI-`) from round one. When a README defect describes the same bug, it is merged into that entry and listed under **Also**.
- Otherwise the **README defect ID** (`S…` security, `D…` data integrity, `F…` functional API/scripts, `A…` admin SPA). If a README row bundles several defects and only part of it is in a test entry, the rest keeps the README ID with "(rest)" in the title.
- **`KB-n`** for bugs that appear in neither table. A new bug takes the next free number above the highest one in use (policy §3.3).

**Entry format** (policy §3.1): Severity, Class and Module (policy §3.5), What the code does, What it should do, Where (`file › function or component`, no line numbers; paths relative to the repo root), Proven by, and Security if it applies.

**Proven.** A bug is proven when a `[BUG]` test fails on today's code. A `[BUG]` test is named `[BUG] <ID> <intended behaviour>`; it asserts the intended behaviour and fails by assertion. These tests are excluded from the upgrade gate (`npm run test:gate`); `npm run test:bugs` runs them and `check-bugs` checks them against this list. **Proven by** names each test as `<file> › <full test title>`, or says `pending – <reason>` or `exempt – <reason> (owner decision <ref>)`.

**Severity:** critical, high, medium, low, on the README scale. **Critical** = exploitable anonymously with serious impact, or silent mass data loss. **High** = security issue that needs an account or a precondition, or data loss in normal use. **Medium** = wrong behaviour users will hit. **Low** = edge case, cosmetic or latent. Where the README and the findings disagree, the higher rating is taken and the entry says so. Exceptions, each explained in its entry: BD-3 follows the owner's later decision (Q1). EV-8, IO-7 and UI-8 are parts of a README row (S14, S2, S20) whose rating comes from its worst part, so they keep the findings rating.

**Security.** A security issue has a `**Security:** SEC-n – <rating> – <what an attacker can do>` bullet on its main entry, with the verified facts below it. Other entries that belong to the same issue carry a one-line reference (`see SEC-n (main entry …)`). The rating uses the scale of `docs/known-security-issues.md`; it can differ from the entry's severity. Entries checked for security impact and judged harmless say so in their `**Security:**` bullet.

**Question numbers.** A bare `Qn` (e.g. "owner, Q18") is a round-one owner decision from `docs/testing/test-plan.md` §10. Round-two decisions carry "plan round two §4.2" or "§4.3" (e.g. "owner default Q9, plan round two §4.3"). Answers to the round-two owner questions (Q20, Q24–Q32 of the round-two list) are cited as "round-two owner question Qn".

Counts: `node scripts/test/check-bugs.mjs --summary`.

## Area notes

- **berlin.de sync:** Tests call the exported `run()` against a local fixture server. "run() rejects" stands for "the CLI exits non-zero".
- **Admin SPA:** Browser tests live in `apps/backend/test/browser/` (round one: `events/`, round two: `admin/`), e2e tests in `e2e/tests/`.

---

## Decided as intended, not bugs

These behaviours look like bugs, but the owner decided they are intended. They are not bug entries.

- **README D1:** a feed with `events: {}` deletes every event still flagged `isImported`. By design (Q2). Taken-over events are never deleted; non-2xx responses must keep throwing before the cleanup. (The `events: []` variant not being treated the same way is a bug: BD-10.)
- **Imported events leaving the feed are hard-deleted** while still flagged `isImported`; taken-over events stay (Q3, BD-c21–c23b).
- **A berlin.de run with per-event errors ends PROCESSED** (Q5, BD-c31).
- **berlin.de updates replace manually added locations and terms** while the event is imported (Q7; the intended part of README D10, BD-c34).
- **README D5, first part:** `eventUpdate` without `dates` deletes all dates. Intended for now (Q17, E23). The rest of D5 is listed above.
- **Zero matching events → export ends PROCESSED without a file** (Q11, XLS-c16; part of README F24). Only the SPA message is a bug: UI-7.
- **A contributor may re-send an unchanged status they could not set** (e.g. an already PUBLISHED event stays PUBLISHED) (Q22, E48).
- **Exports are open to contributors, limited to their own events** (Q14; matches today, XLS-c6, D23, P15, UI-c32).
- **F19: CSV-imported events are not flagged `isImported`.** The create branch of the CSV import (`packages/api/src/scripts/processEventDataImportFile.ts › processDataImportedRow`) does not set `isImported`, so `cronDbClearItems` treats these events like manual ones and trashes them after their last date. Intended (owner, 2026-11-19, plan round two §4.2, Q10); no test. Moved here from "CSV event import" by round-two WP0.
- **An editor may update or delete another editor's import** over GraphQL (`dataImportUpdate`/`dataImportDelete`) (owner default Q4, plan round two §4.3). Pinned by the normal test `packages/api/test/integration/import-export-r2/access.test.ts › an editor may update and delete another editor's import`.
- **berlin.de termine at 02:30 on the clock-change days keep the Berlin wall time** (owner default Q6, plan round two §4.3): on the autumn day a termin 02:30–02:45 is stored as 02:30–02:45 Berlin; on the spring day, when 02:30 does not exist, it is stored as 03:30–03:45 Berlin (the agent's choice for the missing hour). Pinned for both process time zones by the normal tests in `packages/api/test/integration/import-export-r2/berlin-dst.test.ts`.
- **A required taxonomy without a choice shows yup's generic "This field is a required field"** instead of "Please select at least one item" (owner default Q18, plan round two §4.3).

- **An export contains every match and ignores the list's paging** (`pageIndex`/`pageSize`) (owner, 2026-11-19, round-two owner question Q24). Pinned by the round-one test `export-flow.test.ts › XLS-c5 meta.pageSize 2 with 5 matches exports all 5 events`. Storing the paging in `meta` at all is a bug: KB-816.

## Owner questions

Open product questions. Each needs an owner decision before a test or fix can pin it. All questions of round one and round two are answered (plan round two §4.2 and §4.3; round-two owner questions Q20 and Q24–Q32 on 2026-11-19). The answers are in the entries that cite them or under "Decided as intended". No question is open (round-three owner question Q33, answered 2026-11-19, is KB-842).
