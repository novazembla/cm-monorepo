# Handover: round `suggestion-claim`

Range: `49442ad4` (plan) to `90c28581` (WP1), branch `feat/secure-uploadd` (monorepo). Website: `d53bb0f` (code, committed by the owner) and `63bdc15` (rules, head test), branch `feat/secure-uploadd`.
Kind: upgrade (fix with a contract change, one step). Plan and decisions: `planning/suggestion-claim/`. Runbook: `docs/runbook.md` §4 step 10.
This file is self-contained: it cites nothing in `work/`. After the round closes it is read from the tag `round/suggestion-claim`.

## 1. Result in one table
| | Before the round | Now (WP1) |
|---|---|---|
| Normal tests passed (monorepo `verify:step`) | no baseline run (owner, D4) | 4488 (browser 965, integration 1866, unit 1560, e2e 97) |
| `[BUG]` tests failing by assertion (monorepo) | 2 (KB-13301, event and location) | 0 |
| Regressions | – | 0 (monorepo and website) |
| Website `verify:step` | – | RESULT OK; its 21 `[BUG]` tests of the open FE entries fail as expected |
| Visual screenshots | – | not run; no UI change (the uploader looks the same) |
| `fallow:dead-code` | 0 issues | 0 issues |
| `check-bugs --final` | – | 0 errors; monorepo list empty |
| `verify:schema` | – | unchanged schema |

Count check: no baseline. The first full run on the step tree had 4486 passed and 2 failed (both caused by the step, fixed in it, §9); the second run, on the committed tree, 4488 passed, 0 failed.

Commits after the last full run, and what was re-run for them: `dbf95fc1` and the commit of this text (handover only, nothing re-run); `record-frontend-documents --check` re-run after the website's last commit: 15 documents match.

## 2. Security
### Closed
- SEC-13301 (KB-13301): an anonymous visitor can no longer take over another visitor's pending suggestion image by its (sequential) id or its `nanoid`. Only the `claimKey` that the `/suggestionImage` answer returned opens the image; the key is an HMAC with the server's secret, stored nowhere. The claim is one conditional update in the same transaction as the new event or location, so two suggestions cannot both win, and a refused suggestion leaves the image unclaimed.
### Open
None in the monorepo (`docs/known-security-issues.md` lists no issue).

## 3. Closed IDs and patterns
| ID | Step | How |
|---|---|---|
| KB-13301 (SEC-13301) | WP1 | claim key from the upload answer, required in `heroImage.connect`; claim inside the suggestion's transaction |

Pattern rows removed or shrunk: none.

## 4. Bugs found and fixed in steps
None. Related change: the `afterWrite` hook of an event create (`dao/event.ts`) now uses the transaction client it is given. Before, inside the new suggestion transaction it read the dates through the global client and answered "not found" (unfinished work of the step, not a bug of the old code: no caller passed a transaction before).

## 5. New IDs
None.

## 6. Commits
| Step | Commit | Content |
|---|---|---|
| plan | `49442ad4` | plan and decisions |
| WP1 (monorepo) | `90c28581` | claim key, transactional claim, tests, rules, bug list, re-recorded `documents.json` |
| WP1 (website) | `d53bb0f` (owner) | uploader keeps the key, both forms send it, mock API and fixtures, tests |
| WP1 (website) | `63bdc15` | rules (`contract.md`, `site.md`), home page head test aligned with the canonical rule |

## 7. Dependency versions
None changed.

## 8. Rule decisions
- `/suggestionImage` answers a `claimKey`; `eventSuggestion` and the location `suggestion` take `heroImage: { connect: { id, claimKey }, update }`, both required; a missing or wrong key, the key of another image, or an image that is not a pending suggestion image answers `BAD_USER_INPUT` on `heroImage` and stores nothing (D1–D3, D5). Monorepo `docs/rules/uploads.md` ("Who may claim a suggestion image") and `docs/rules/contract.md` ("Hero image of a suggestion"); website `docs/rules/contract.md` and `docs/rules/site.md`.

## 9. Review list of test changes (runbook §10)
- `[BUG] KB-13301` removed on closure: `packages/api/test/integration/images/event-suggestion-image.test.ts`, `location-suggestion-image.test.ts` (setup and assertions as before: `connect: { id }` only).
- Harness, support: new `packages/api/test/support/suggestion-claim.ts` (computes the key of a factory image through the production function), line in the support README.
- Setup changes with unchanged assertions (the key added to `connect`): the image tests above, `images/suggestion-nested-writes.test.ts`, `locations/location-suggestion.test.ts`, `packages/api/test/unit/dao/allowlist.test.ts › the shapes the admin app and the public site send accepts the suggestions of the public form`.
- Owner-decided behaviour changes (D2, D3): website `test/suggestions/uploads.test.tsx` and `uploads-timing.test.tsx` expect `connect: { id, claimKey }`; titles say so.
- Assertion changes to confirm by the owner:
  - `scripts/test/repo-checks/check-bugs.test.ts › check-bugs on the real lists (no reports) parses docs/known-bugs/…`: the guard "at least one proven entry" became "the list files were read", because the monorepo list is now empty.
  - website `test/browser/content/head.spec.ts › head: home page …`: expects the canonical link and `og:url` (`/` and `/en`) instead of no `og:url`. The failure came from the website commit `eb94cf8` (home page canonical link, rule in `site.md`), on `staging` before this round; fixed here at the owner's word.
- New tests: event and location: the key from a real upload is accepted; id plus `nanoid` refused; another image's key refused; two simultaneous suggestions for one image store one (red against an unconditional claim); the create failing after the claim stores nothing and leaves the image as before. `upload-answer.test.ts`: only `/suggestionImage` answers `claimKey`, which is not the `nanoid` and not stored. Website: the key of the latest upload goes into the mutation.

## 10. Deploy notes for the owner
- Push both `feat/secure-uploadd` branches; deploy the API and the website together; then the manual check in §14. A visitor who uploaded an image before the deploy and sends the form after it is refused once (pending images live at most 24 hours).
- No migration, no new environment variable: the key uses `JWT_SECRET`. Rotating it invalidates pending uploads only. The API refuses to make a key without a secret.
- `documents.json` re-recorded from website commit `d53bb0f`: document texts unchanged; the `page` query's file moved to `components/modules/pageQuery.ts` (an earlier website commit).

## 11. Flakes and noise
No flakes. `test-results/flake-history.jsonl` holds 2 "unexpected" entries from the first monorepo run (`suggestion-claim-wp1`): those were real failures caused by the step (§9: the allowlist unit test and the bug-list repo check), fixed in it, not flakes. The website's first run failed on the two home page head tests (§9), also not flakes. Load during the first monorepo run was about 6 to 10, with an editor's Biome server under the repo using about 96% CPU.

## 12. Open points for the owner
### Q5 Bug-list repo check without open entries
- **Context:** `scripts/test/repo-checks/check-bugs.test.ts › check-bugs on the real lists (no reports) parses docs/known-bugs/…` asserted that at least one proven entry exists, so that the parse checks do not run on nothing. With KB-13301 closed the monorepo list is empty and the test failed.
- **Options:** (a) keep the new guard "the module files were read" (committed); (b) drop the guard entirely.
- **Recommendation:** (a): it keeps the check from passing on a missing folder and holds with an empty list.
- **Answer:** (a), owner approved the handover, 2026-11-29.

### Q6 Home page head test expects the canonical address
- **Context:** website `test/browser/content/head.spec.ts › head: home page …` expected no `og:url`. Website commit `eb94cf8` (on `staging` before this round, rule in `site.md` "Every page names its canonical address") gave the home page a canonical link, and the page library sets `og:url` from it. The test now expects canonical and `og:url` `/` and `/en`, like the detail page tests.
- **Options:** (a) keep (committed in `63bdc15`); (b) the home page should not carry `og:url`: a code change on the website.
- **Recommendation:** (a): it follows the rule you decided.
- **Answer:** (a), owner approved the handover, 2026-11-29.

### Q7 Transaction client in the event create hook
- **Context:** `packages/api/src/dao/event.ts` (outside the planned paths) now passes the transaction client to `daoEventUpdateBeginAndEnd` in its `afterWrite` hook. Without it, an event created inside a transaction (now the suggestion) was read outside it and answered "not found". With no transaction the default client is used as before; the reviewer checked it.
- **Options:** (a) keep; (b) revert and claim the image after the insert (gives up the one-transaction rule of D5).
- **Recommendation:** (a).
- **Answer:** (a), owner approved the handover, 2026-11-29.

## 13. Leads for the next round
- `routes/image.ts`: if the secret were missing, the upload stores the image before the key fails; the start-up guard on `JWT_SECRET` only logs.
- `daoModel.create` reads the policy, slug and link checks through the global client while a transaction holds a connection; many parallel suggestions could exhaust the pool (the tour-stop create does the same).

## 14. Not verified for this handover
- No visual run (no UI change expected).
- No test runs the website and the API together with a real upload: the API tests run without the website, the website tests use a mock that answers a hand-written `claimKey`, and the website's real-API e2e has no image step. The two sides agree on `claimKey` by review only. After the joint deploy: upload an image in both suggestion forms, send them, and check that each suggestion is stored with its image.
