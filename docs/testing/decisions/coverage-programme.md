# Decisions log – coverage programme (CV-D…)

Part of the decisions log (index: `docs/testing/decisions-log.md`). Programme-wide decisions for the five rounds that follow `docs/testing/remaining-rounds-start.md` (users → pages → taxonomies → site → components). Asked in `docs/testing/test-plan-users.md` §0, answered by the owner on 2026-11-20 (`work/users-owner-questions.md`, part B).

### CV-D1 What "all code covered" means (owner, 2026-11-20)
The owner chose a target band instead of "every file fully covered": "80%-90% we will never hit 100%".
- **Target:** at the end of the programme, line and branch coverage of the whole coverage `include` set (after exclusions) lie at 80–90 % or above. 100 % is not expected.
- **Per-file reporting stays:** every file in the include is reported in its round's handover as (a) covered and asserted, (b) excluded with a reason, or (c) known gap with reason and lead; files below the band need a reason.
- Covered lines count only if a test asserts their behaviour (a case names the file and function); no test is written only to raise a percentage.
- Measured twice per round (WP0, verification), each run alone; config in `vitest.config.ts` (`reportOnFailure: true`, reports under `test-results/<run id>/coverage`), command `npm run test:coverage` (added by the users round's WP0a).
Undo: change the band; the per-file reporting is unaffected.

### CV-D2 Exclusions and dead code (owner, 2026-11-20)
- The proposed exclusion list (plan users Appendix I.3) is approved, and `apps/api/src/processHandlers.ts` is added to the include.
- Dead code is excluded now, not deleted. The owner asked for a document **`docs/dead-duplicate-code.md`** that lists the dead and duplicate code found (unused components and hooks, unused API copies of core utils, DAO functions without callers, unused helpers inside used files), as a clean-up list for the upgrade branch. Every round appends its findings there. The exclusion reasons are kept in `docs/testing/coverage-exclusions.md`, which points to it.
Undo: remove the exclusions; delete the documents.

### CV-D3 Round order (owner, 2026-11-20)
users → pages → taxonomies (with settings) → site (homepage, rest of the API, plumbing) → components (shared admin components, coverage close-out). This replaces T-D2's "Pages next" order; Pages stays a round of its own.
Undo: reorder the remaining rounds.

### CV-D4 Takeover of round-three items (owner, 2026-11-20)
As recommended in `remaining-rounds-start.md` §3: the page part of KB-818 → round `pages` as a new page entry ("same rule as KB-818 (owner answer Q31)"; KB-818 untouched); KB-815 → round `taxonomies`; KB-817, the KB-805 highlight variants and KB-819 → round `site`; the events part of KB-818 (new events entry), the register clean-up and the Module-bullet extensions → round `components`, which closes round three. Recorded in both decisions files (R3-D5).
Undo: give the items back to round three.

### CV-D5 ID blocks (owner, 2026-11-20)
Each round takes the next free blocks at plan time (one per WP plus one spare), approved with its plan and written into `bug-policy.md` §3.3. KB-821…849 stay off limits. Round `users`: `block(106 + n)`, KB-10601…11319.
Undo: renumber before any test uses the IDs.

### CV-D6 Round `admin` inserted; admin-app work moves to it (owner, 2026-11-20)
New round order: users → **admin** → pages → taxonomies → site → components. Round `admin` (plan `docs/testing/test-plan-admin.md`, decision AG-D2) takes over the admin-app work of rounds `pages` (Pages screens and the Pages copies of UI-1, UI-2/KB-9503, KB-10404), `taxonomies` (Taxonomies and Settings screens, `SettingsLoader`, `config/settings.ts`, the Settings-only components, leads A-L6, A-L7, A-L10, A-L15), `site` (DashBoard) and `components` (the upload, image and shared-component cases of the admin plan, leads A-L3, A-L19). What stays: A-L11 with `taxonomies`; A-L1, A-L2, A-L5, A-L8, A-L9, A-L20, V-L1…V-L5, the remaining component cases, the coverage close-out and the closing of round three with `components`; every API, e2e and visual part of `pages`, `taxonomies` and `site`. Changes CV-D3.
Undo: remove round `admin` from the order and hand the cases back to the four rounds.
