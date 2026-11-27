# Plan: round `joint-1` (monorepo side)

Status: approved by the owner on 2026-11-27 (answers given in the frontend session, which drives this round unattended on the owner's word). Decisions: `planning/joint-1/decisions.md`.
Kind: upgrade (features; production code)
Branch: `staging` (owner, 2026-11-27).
Partner round: frontend `joint-1` (branch `chore/upgrade`); one release, both sides deployed together.
Runbook: `docs/runbook.md`; IDs `block(220)` … `block(223)` for WP0 … WP3.

## 1. Goal, non-goals, contract
- **Goal:**
  1. `event(slug).locations` answers the venue's `address` (today always `null`: the selects in `dao/event.ts` leave it out).
  2. Venues have a Bluesky link instead of a Twitter link in the admin app, the validation, the location import and export, the seeds and the tests.
  3. Seed data the frontend's recorded test world needs (a venue with a Bluesky link; addresses on venues that events link to; an event without own accessibility terms linked to a venue with icon accessibility terms, if not already present).
  4. The frontend documents fixture re-recorded after the frontend's commit.
- **Non-goals:** accessibility inheritance in the API (the owner chose display on the website only); the public events filter; event social links; a data migration of stored `twitter` values; KB-13301.
- **Contract:** `docs/rules/contract.md`.
  - **C-a** (document): `frontendSettings+event` gains `locations.address` and `locations.terms { taxonomyId iconKey }`. Additive; `documents.json` re-recorded in WP3.
  - **C-b** (data): `socialMedia.bluesky` replaces `socialMedia.twitter` for venues. No schema change (`socialMedia` is `JSON`, no key whitelist).
  - Both entries in `planning/backlog/planned-contract-changes.md`; moved to "Done" in WP3.

## 2. Owner decisions (2026-11-27; full text in `decisions.md`)
- D1 Bluesky replaces Twitter in the suggestion form and on the venue page (website), and in the admin app and import/export (here).
- D2 Stored `twitter` values stay in the data, no longer shown or edited; no migration.
- D3 The import/export column "Twitter" becomes "Bluesky" at the same position; an old file's "Twitter" column is ignored on import.
- D4 Any URL is a valid Bluesky link, like the other social fields.
- D5 Accessibility inheritance is website display only; no API change.

## 3. Steps
### WP0 Baseline
- T4 `CM_TEST_RUN_ID=joint-1-wp0 npm run verify:step`, ledger, `check-bugs --final`, `flake-report` → `work/joint-1-baseline/`. Scopes in `scripts/test/bug-scopes.mjs` (`CURRENT_ROUND = "joint-1"`).

### WP1 Venue address and term fields on event venues
- **Changes:** `packages/api/src/dao/event.ts › eventDeclaration.includes` (`list` and `single`): `address: true` in the `locations` select, the `PUBLISHED` filter for the public view unchanged.
- **Tests:** integration: `event(slug) { locations { address terms { id taxonomyId iconKey } } }` returns the venue's address object and its terms for a published venue in the public view; an unpublished venue stays out.
- **Owns:** `packages/api/src/dao/event.ts`, a new test under `packages/api/test/integration/events/`.
- **Contract impact:** C-a (additive). **Gate:** T2 (`integration`). **Undo:** revert.

### WP2 Bluesky instead of Twitter; seed data
- **Review fix:** the import run never reads a retired column, whatever a mapping assigns it to (`scripts/lib/importRun.ts › mapKeyToHeader`).
- **Changes:** `apps/backend/src/modules/Locations/forms/ModuleForm.tsx`, `ModuleLocationValidationSchema.ts`, `Create.tsx`, `Update.tsx` (the `pick`s), `apps/backend/src/locales/{de,en}/translation.json`; `packages/core/src/utils/import/index.ts` (header labels); `packages/api/src/scripts/processLocationDataImportFile.ts` (`socialMediaKeys`, the value); `processLocationDataExportFile.ts` (cell, header; position unchanged); `packages/api/src/db/seed/dev/index.ts` (Bluesky values; the "feature-complete" venue keeps a legacy twitter value for the website's tests; the event seed is untouched, events have no Bluesky field); `packages/api/test/support/factories.ts`.
- **Tests changed (owner-decided D1–D3):** the files a grep for `twitter` lists in `apps/backend/test/` and `packages/api/test/integration/` (create, import, export columns and flow, headers, documents `SOCIAL_KEYS`); new: an import file with a "Twitter" column imports without error and stores no `twitter`; a stored `twitter` value is not shown in the admin form.
- **E2E visual:** `e2e/tests/visual/locations.visual.spec.ts` shows the label: the changed shot goes on the review page for the owner (approval is the owner's, recorded as open in the handover).
- **Contract impact:** C-b. **Gate:** T4 (admin, core and API). **Undo:** revert.

### WP3 Frontend documents fixture (after the frontend's WP2 commit)
- **Changes:** `npm run fixtures:frontend:record` → `packages/api/test/fixtures/frontend/documents.json`; contract entries C-a, C-b to "Done".
- **Gate:** T3 checkpoint (includes the contract tests). **Undo:** revert.

### Verification and handover
Runbook §4 step 8 (T4, `check-bugs --final`, `security-view --check`, lint, `fallow:dead-code`, hygiene grep), handover from `docs/templates/handover.md` with the deploy note (with the frontend; no migration).
