# Plan: round `suggestion-claim`

Status: approved by the owner on 2026-11-29
Kind: upgrade (fix with a contract change, one step)
Branch: `feat/secure-uploadd` in both repos (monorepo: off `staging` after `fix/flakes` was merged; website: off `staging`)
Decisions: `planning/suggestion-claim/decisions.md`
Runbook: `docs/runbook.md`

## 1. Goal, non-goals, contract
- **Goal:** close KB-13301 (SEC-13301). A public suggestion can take over only the suggestion image that its own visitor uploaded. `/suggestionImage` returns a claim key. `eventSuggestion` and the location `suggestion` require that key next to the image id. The claim is one conditional update in the same transaction as the insert. The website keeps the key from the upload answer and sends it.
- **Non-goals:** the website's open FE entries; image expiry (the housekeeping job already removes suggestion images unused for 24 hours); any change to `/image` and `/profileImage`.
- **Contract that stays:** `docs/rules/contract.md`, except the owner-approved change below; GraphQL schema unchanged if Q2 (a).
- **Contract change (Q1–Q3):**
  - The `/suggestionImage` answer gains `claimKey`.
  - `heroImage.connect` in both suggestion inputs takes `{ id, claimKey }`, with `claimKey` required.
  - A missing or wrong key answers `BAD_USER_INPUT` on `heroImage`, and nothing is stored.
- **Consumers outside the repo:** the website (`../frontend`). Its suggestion forms change in this round. Its GraphQL documents keep their text (`heroImage` lives inside the `$data` variable), so `documents.json` is expected to stay the same. `record-frontend-documents.mjs --check` confirms this, and I re-record if any document changed.

## 2. Facts that overrule earlier documents
| Assumption | What the code says | Consequence |
|---|---|---|
| The `nanoid` could serve as the proof (backlog proposal) | anonymous `imageStatus` answers `meta`; file names carry the `nanoid` | not a secret; a separate key (Q1) |
| Option B (hide meta of pending images) is cheap | the website's preview of the just-uploaded image reads `meta.availableSizes` from the `imageStatus` poll (`ApiImage` → `useImageStatusPoll`) | option B breaks the preview |
| An expiry is needed | `cronDbHouseKeeping` removes `type: "suggestion"` images not updated for 24 hours | no new expiry |
| The claim runs after the insert today | `eventSuggestionCreate` / `locationSuggestionCreate` create, then `daoImage.update` the image; `daoModel.create` accepts `client` | the claim moves into one transaction with the create |

## 4. Steps

### WP1 Suggestion images are claimed with a key only their upload returned
- **Kind:** implementing
- **Changes (monorepo):**
  - `services/serviceImage.ts`: a claim-key function, an HMAC-SHA256 over a fixed label, the image id and its `nanoid`, keyed with `JWT_SECRET` (Q1 a). It is checked with `timingSafeEqual`.
  - `routes/image.ts`: the `suggestionImageUploadSpec` answer adds `claimKey`.
  - `dao/allowlist.ts`: a suggestion-only strict `connect` (`id` plus `claimKey`). The shared `ref` is not widened.
  - `dao/image.ts`: `daoImageAssertSuggestionImage` becomes a claim. Inside the caller's transaction it checks the key and runs `updateMany` where id and `type: "suggestion"` match, setting `type: "image"` and the parsed alt, credits and crop. A count other than 1 refuses with `invalidInput("heroImage")`.
  - `services/serviceEvent.ts` and `services/serviceLocation.ts`: the create and the claim run in one transaction; the e-mail is sent after the commit; location geocoding stays before the transaction.
- **Changes (website):**
  - `components/forms/FieldImageUploader.tsx` keeps `claimKey` from the answer in a second form field. The `heroImage` value stays the numeric id, so the schemas and the `!isNaN` checks stay as they are.
  - `components/modules/suggest-event.tsx` and `suggest-location.tsx` send `connect: { id, claimKey }`.
  - Mock API and fixtures answer a `claimKey`: `test/mock-api/server.mjs`, `scenarios/smoke.mjs`, `test/fixtures/world/manual/suggestionImage.json`.
- **Owns (monorepo):**
  - Production files: `packages/api/src/services/serviceImage.ts`, `serviceEvent.ts`, `serviceLocation.ts`, `packages/api/src/routes/image.ts`, `packages/api/src/dao/image.ts`, `packages/api/src/dao/allowlist.ts`.
  - Tests: `packages/api/test/integration/images/{event-suggestion-image,location-suggestion-image,suggestion-nested-writes,documents}.ts`, `packages/api/test/integration/locations/location-suggestion*.test.ts`, `packages/api/test/integration/uploads/upload-answer.test.ts`, and the other suggestion tests that connect an image (found by grep), plus a test-support helper for the key if needed.
  - Docs: `docs/known-bugs/suggestions.md`, `docs/known-security-issues.md` (generated), `docs/rules/uploads.md`, `docs/rules/contract.md`, `planning/backlog/planned-contract-changes.md`.
  - Fixture if a document changed: `packages/api/test/fixtures/frontend/documents.json`.
- **Owns (website):** the files above, plus `test/suggestions/uploads.test.tsx`, `uploads-timing.test.tsx`, `docs/rules/contract.md` and `docs/rules/site.md`.
- **Closes:** KB-13301 (SEC-13301); no pattern.
- **Keeps:**
  - Every other test in `images/`, `locations/`, `uploads/` and `jobs/housekeeping.test.ts`, with assertions unchanged.
  - The test "a refused date leaves the suggestion image it names unclaimed".
  - The contract tests and the schema snapshot.
- **Test changes expected:**
  - The two `[BUG] KB-13301` tests are renamed, with their assertions unchanged.
  - Green tests that connect their own suggestion image get the key in their setup, with their assertions unchanged.
  - The website's `uploads*.test.tsx` add the key to the mocked answer. Their `connect` assertion changes, because the website now sends the key (an owner-approved contract change, Q2/Q3).
  - New green tests:
    - the right key is accepted;
    - id plus `nanoid` is refused;
    - the key of another image is refused;
    - two simultaneous claims of one image store one suggestion;
    - `/image` and `/profileImage` answers carry no `claimKey`;
    - on the website, the key goes from the upload answer into the mutation.
- **Contract impact:** Q1–Q3; rule decisions in `docs/rules/` of both repos.
- **Gate tier:** T1 during the work. Then one full final gate:
  - monorepo `CM_TEST_RUN_ID=suggestion-claim-wp1 npm run verify:step`, then the website's `npm run verify:step`, one after the other under the test-rig lock;
  - then `check-bugs --final`, `security-view --check`, `record-frontend-documents.mjs --check`, lint, and the dead-code delta.
  - No visual change is expected; the uploader looks the same.
- **Undo:** `git revert` of the step's commit in each repo.

## 6. Owner questions
File: `work/suggestion-claim-questions.md`.
| # | Question | Recommendation | Answer |
|---|---|---|---|
| Q1 | What proves the upload | (a) HMAC claim key, nothing stored | (a), D1 |
| Q2 | Where the proof goes | (a) inside `heroImage.connect` | (a), D2 |
| Q3 | Rollout | (a) required at once, deploy together | (a), D3 |
| Q4 | Branch and baseline | (b) no baseline, one final gate | branch `feat/secure-uploadd`, no baseline, D4 |

Defaults by analogy: see the question file.

## 7. Orchestration
- **Order:** one `worker` for the monorepo, and a second `worker` for the website started after it. The website reads the answer field name the monorepo worker fixes; the two repos have disjoint paths. Then one `reviewer` over both diffs, fixes, the final gate, and one commit per repo.
- **Agents:** `worker` ×2, `reviewer` ×1, `runner` for gate log reading if the gate fails.

## 8. Definition of done
- [ ] both repos committed; the monorepo message says `closes KB-13301 (SEC-13301)`
- [ ] both `verify:step` RESULT OK, 0 regressions; the only ledger change is the two closed tests
- [ ] `check-bugs --final` 0 errors, `security-view --check` up to date, no new dead code
- [ ] rules updated in both repos; §1 of `planned-contract-changes.md` in Done with a deploy note (deploy together)
- [ ] handover written
