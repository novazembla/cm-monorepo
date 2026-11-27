# Handover: round `graphql-17`

Range: `daf99288` to `577f1c37`, branch `staging`.
Kind: upgrade. Plan and decisions: `planning/graphql-17/`. Runbook: `docs/runbook.md` §4 step 10.
This file is self-contained: it cites nothing in `work/`. After the round closes it is read from the tag `round/graphql-17`.

## 1. Result in one table
Verification as decided (D1): API tests per step, one full `verify:step` at the end, no full baseline. The baseline column therefore covers the API tests only (`unit` and `integration` projects on `packages/api`, `packages/core` and the repo checks).

| | Baseline (before the round, `daf99288`, API tests) | Now (`577f1c37`) |
|---|---|---|
| Normal tests passed | API: 2649 | API: 2830; full run: 4110 (browser 904, integration 1717, unit 1392, e2e 97) |
| `[BUG]` tests failing by assertion | API: 6 | API: 9; full run: 15 |
| Regressions | – | 0 (`verify:step` `RESULT: OK`) |
| Visual screenshots | not run (no UI change) | not run by this round; the frontend session `frontend-4b` ran `test:visual` 116/116 against `577f1c37` |
| `check-bugs --final` | – | 0 errors, 0 warnings (15 `[BUG]` tests, 10 entries in scope, all proven) |
| `verify`, `verify:build` | types, build, schema OK | `verify:step` OK (includes types, build, schema); `verify:build` OK in WP2 |
| `fallow:dead-code` | 0 issues | 0 issues |

Count check (API tests):
- `[BUG]`: 6 − 4 turned normal (KB-21201) + 7 new (KB-21201 ×4, KB-21202 ×3) = 9.
- passed: 2649 + 4 turned normal + 177 new normal tests − 0 deleted = 2830.
- The full run's 15 `[BUG]` tests are these 9 plus 6 browser `[BUG]` tests outside the API (A8 ×2, KB-18701, KB-20501, KB-20502, KB-20601), which this round did not touch.

Commits after the last full run, and what was re-run for them: the full run ran on `577f1c37`; only round documents followed (this handover, the plan's status line), nothing re-run for them.

## 2. Security
### Closed
None.
### Open
Unchanged by the round; see `docs/known-security-issues.md` (generated, `security-view --check` up to date).

## 3. Closed IDs and patterns
| ID | Step | How |
|---|---|---|
| KB-21201 | WP1 | Selected fields go by field name, not alias (D2). The new helper `packages/api/src/schema/helpers/selectedFields.ts` replaces `graphql-parse-resolve-info`; aliased fields (`h: heroImage`, `n: totalCount`, aliased lists) now answer like unaliased ones. Found and proven in WP0, closed in WP1. |

Pattern rows removed: `selection-by-alias` (added in WP0, removed in WP1).

## 4. Bugs found and fixed in steps
- KB-21201 (above): `[BUG]` tests red by assertion in WP0 (`packages/api/test/integration/field-selection/aliases.test.ts`), green in WP1.
- Found while preparing WP2, fixed in WP2 before any gate: under graphql 17 the old positional `GraphQLError` constructor in `packages/api/src/errors/index.ts › apiGraphQLError` would have dropped `extensions.code` silently. No graphql 16 bug, so no ID. Pinned, for example, by `packages/api/test/integration/auth/authorize-refusal.test.ts`, which expects `extensions: { code: "FORBIDDEN" }` from `authorizationRejected`, built by `apiGraphQLError`.

## 5. New IDs
- **KB-21202** (open, `docs/known-bugs/cross-cutting.md`, pattern `primary-terms-with-terms`): on an event (single read and list) and on a single location, `primaryTerms` loads only when the query also selects `terms`; a query for `primaryTerms` alone answers `[]`. Three `[BUG]` tests in `packages/api/test/integration/field-selection/primary-terms.test.ts`, red by assertion. Fix decision: Q4 below.

## 6. Commits
| Step | Commit | Content |
|---|---|---|
| plan | `daf99288` | Round plan and decisions |
| WP0 | `2722c0f4` | Bug scopes and ID blocks; field-selection, page-size and error-shape pins (`packages/api/test/integration/field-selection/`); KB-21201 and KB-21202 proven |
| WP1 | `aabcf74c` | `selectedFields`/`selectedSubFields` and `variableValue` helpers; 10 schema files moved off `graphql-parse-resolve-info`; package removed; KB-21201 closed |
| WP2 | `577f1c37` | graphql 16.15.0 → 17.1.0; options-form `GraphQLError`; coerced variable values; Vitest alias to `index.mjs`; three variable-error texts (D3); contract rule sentence |
| WP3 | – | Final `verify:step` on `577f1c37`, no commit |

## 7. Dependency versions
| Package | Before | After |
|---|---|---|
| `graphql` (root, `packages/api`, `apps/backend`; one copy) | 16.15.0 | 17.1.0 |
| removed | `graphql-parse-resolve-info` 4.14.1 | – |

Config coupling to re-check on the next bumps:
- `vitest.config.ts` aliases `graphql` to `node_modules/graphql/index.mjs`. graphql 17's export map puts `module-sync` before `node`, so Node 24 loads `index.mjs` for both import and require. An alias to `index.js` creates a second graphql copy in the tests ("Expected … to be a GraphQL schema", 85 failures). Re-check the alias target on every graphql bump.
- `packages/api/src/schema/helpers/variableValue.ts` is the only reader of `info.variableValues`; on 17 that is `{ sources, coerced }` (executor `@graphql-tools/executor`). A future executor change touches only this file.
- `apps/backend/tsconfig*.json` names no graphql path.
- Validation rules: graphql 16.15.0 already had `MaxIntrospectionDepthRule` in `specifiedRules`, so introspection limits did not change with 17.

## 8. Rule decisions
- **D3 (rule):** the texts of GraphQL parse, validation and variable errors come from graphql-js and are not part of the contract; their error codes and HTTP statuses are (`docs/rules/contract.md`). Texts that changed with graphql 17, old → new:
  - Invalid e-mail on login: `Variable "$email" got invalid value "not-an-address"; Value is not a valid email address: not-an-address` → `Variable "$email" has invalid value: Value is not a valid email address: not-an-address`.
  - Unknown input field on signup: `Field "role" is not defined by type "UserSignupInput"` → `Variable "$data" has invalid value: Expected value of type "UserSignupInput" not to include unknown field "role", found: {…}.`
  - Unknown input field on profile update: same shape for `UserProfileUpdateInput` (`role` or `userBanned`).
  - Unchanged: `Cannot query field … on type …` and `Syntax Error: …`.
  - The admin app reacts to none of these texts. Q6 below asks the owner to confirm that the rule covers variable errors.
- **D2:** aliased fields answer like unaliased ones (bug fix, no rule change).
- Printed schema: unchanged (D4 not needed).

## 9. Review list of test changes (runbook §10)
13 test files new (11 integration spec files plus `helpers.ts` in `packages/api/test/integration/field-selection/`, and `packages/api/test/unit/schema/selected-fields.test.ts`), 0 tests deleted, 0 skips, 0 snapshot or baseline updates.
- `[BUG] ID` removed on closure: `packages/api/test/integration/field-selection/aliases.test.ts` (KB-21201).
- harness, support or config: `vitest.config.ts` (graphql alias), `packages/api/test/contract/collect-documents.ts` (comment only), `packages/api/test/support/README.md`, `scripts/test/bug-scopes.mjs`, `scripts/test/repo-checks/check-bugs.test.ts` (scope expectation), `docs/testing/bug-policy.md` (ID blocks).
- selector or setup changes with unchanged assertions: `packages/api/test/unit/errors/format-client-error.test.ts` (helper builds the `GraphQLError` with the options form; assertions unchanged).
- rewritten at behaviour level: none.
- owner-decided behaviour changes: `packages/api/test/integration/users-auth/auth-api.test.ts`, `packages/api/test/integration/users-auth/signup.test.ts`, `packages/api/test/integration/users-crud/profile.test.ts` (graphql-js variable-error texts, D3).
- new tests: `packages/api/test/integration/field-selection/*` (single relations, lists, totals, fragments, merging, directives, reorder answer, page size, error shapes, aliases, primary terms), `packages/api/test/unit/schema/selected-fields.test.ts`.

To confirm by the owner: the three D3 text changes (Q6).

## 10. Deploy notes for the owner
- `npm ci`: the lockfile changed (graphql 17.1.0, `graphql-parse-resolve-info` removed).
- No migrations, environment variables or scripts.
- The public frontend: graphql 17's `print()` formats object literals differently (`{ id: "asc" }`; long literals go multi-line). The next refresh of the recorded frontend documents shows a formatting-only diff. The frontend session confirmed its mock keys are unaffected.

## 11. Flakes and noise
None unexpected (flake history: 0 unexpected, 0 start-up retries). The usual Emotion `:first-child` SSR warnings.

## 12. Open points for the owner
### Q4 KB-21202: `primaryTerms` alone answers an empty list
- **Context:** proven by three `[BUG]` tests. On an event (single read and list) and on a single location, the data layer loads `primaryTerms` only when the query also selects `terms`. The admin app always selects both, so no screen shows it; a public client asking only for primary terms gets `[]`. The fix is local: three include blocks in `packages/api/src/dao/event.ts` and `packages/api/src/dao/location.ts`.
- **Options:** (a) fix it in a further step of this round (the three tests become normal tests; entry and pattern row deleted; API gate); (b) leave it open for a later round.
- **Recommendation:** (a).

### Q6 Confirm: the wording rule also covers variable errors
- **Context:** the Q2 answer (D3) named parse and validation errors; under graphql 17 the texts that changed are variable errors (section 8). The rule sentence in `docs/rules/contract.md` includes variable errors.
- **Options:** (a) keep the sentence (variable errors included); (b) map the variable messages back to the graphql 16 text and narrow the sentence.
- **Recommendation:** (a).

## 13. Leads for the next round
Reported by the frontend session (round `deps`), not checked by this round:
- `scripts/test/record-frontend-documents.mjs` skips only `.next`; the frontend now also has `.next-e2e`, `.next-testbuild`, `.next-pagetest` and `.next-pagecov`, and the script fails on a minified chunk in `.next-e2e` ("GET_GREETING: does not parse").
- The same script fails on the frontend's `test/pages/previewMatrix.ts` ("contains Bearer but no recognised .query({…}) block"); this predates this round.
- `packages/api/test/fixtures/frontend/documents.json` needs re-recording: on a copy without build dirs and `test/`, the frontend's documents are unchanged, and the only difference from the committed fixture is graphql 17's printing (no trailing newline, `{ id: "asc" }`). The contract tests pass with the committed fixture.

## 14. Not verified for this handover
- No visual run by this round (no UI change); the frontend session's `test:visual` 116/116 against `577f1c37` is its own run.
- After the final run only round documents were committed (handover, plan status); no code, test or config change.
