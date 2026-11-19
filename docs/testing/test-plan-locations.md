# CultureMap test plan – locations round

Status: draft for owner review, 2026-11-19; owner answers to QL-1…QL-6, QL-8, QL-9b/c and QL-10 applied (2026-11-19, §5.2). Remaining answers (QL-A block, QL-7, QL-9a, QL-11) applied the same day (§5.5). No question is open; plan approved. Branch `chore/upgrade`. Baseline: commit `ef6dc1d` ("adds regression tests") plus the bug-list split (decision L-D1, uncommitted).
Inputs: `work/handover-prompt-locations.md`, round one's plan (`docs/testing/test-plan.md`, the model for depth and case lists), `docs/testing/bug-policy.md`, `packages/api/test/support/README.md`, and four read-only code inventories made for this plan (location API, location import/export, admin Locations screens, housekeeping jobs).

Reading guide: §1–§7 are the plan (about 15 minutes). §5 holds the questions that block WP0. Appendices A–H hold the case lists the agents work from and the map of existing bug entries to work packages.

> **Working rules for every agent** (full text in the briefs, `work/briefs/loc/_common.md`)
> - Branch `chore/upgrade` as it is. No commit, stage, stash, reset, restore, checkout, `git clean` or branch switch. The owner commits.
> - Never connect to the developer database. Tests use only the Testcontainers database. Never print or copy values from `.env` or `.environment`.
> - Never import `apps/api/src/index.ts`, never call `startApi()`.
> - No network in tests except loopback. Geocoders and map tiles are always stubbed or blocked. No project names or personal details to external services.
> - Local markdown only; no claude.ai documents or assets.
> - Production code changes only through the seams the owner approves in §5.

---

## 1. Goals, non-goals, levels

**Goals**
1. The Locations module gets the coverage Events got in round one: API, import/export API, CSV import script, XLSX export script, admin screens (unit + browser), e2e journeys.
2. The gaps in the event housekeeping jobs are closed (`cronDbClearItems`, `cronDbHouseKeepingRun`, the spawn arguments of the other crons, the sitemap date question, the homepage highlights clear script).
3. The tests describe how today's code is meant to behave, on today's dependency versions, as the safety net for the coming upgrades (Prisma 3→6, Apollo Server 3→5, graphql 15→16, React 18, Chakra 2/3).
4. Every bug found gets its `[BUG]` test and its entry in the same step (bug policy §3.1). The open location bugs handed over from round three (KB-806…811, KB-814, the location side of KB-801, EV-2, D7, KB-305, Q31) are proven.

**Non-goals**
- No bug fixes. No coverage target. No response snapshots.
- Nothing that stays with round three: KB-812, KB-813, KB-815, KB-817, KB-818, KB-819, the event/tour highlight variants of KB-805, the register's ID lists and the sweep's Module-bullet proposals.
- No cron schedule tests (they live in `startApi.ts`, which tests never call).
- Tours and pages get only what the housekeeping gaps need (purge, D3).

**Levels** (same tooling as rounds one and two; nothing new to install)
- **Unit** (Vitest `unit`): the Locations validation schema and the location form mapping helpers.
- **Integration** (Vitest `integration`, Testcontainers): the location API over HTTP, the import/export API, the two location scripts through `runScript`, the cron job bodies through seam N2, the highlights script through the new seam S-L1.
- **Browser** (Vitest `browser`, Chromium): the Locations screens rendered with `renderWithProviders`, Apollo traffic recorded.
- **E2E** (Playwright): Locations journeys on the e2e stack, geocoder stubbed, map style blocked.
- **Visual** (Playwright `visual`, outside the gate): only if the owner says yes (QL-3).

---

## 2. What changed against the handover

These facts come from the code inventories. They overrule the handover where they differ, and the briefs repeat them.

- **The bug list is a folder now** (decision L-D1, owner request): `docs/known-bugs/<module>.md` for entries that name one module, `docs/known-bugs/cross-cutting.md` for entries that name two or more, `docs/known-bugs/README.md` for the rules. `check-bugs` reports an entry in the wrong file as an error in every mode. If a WP changes an entry's **Module** bullet, the entry moves in the same step; the appendix (H) names the one WP allowed to do that per entry. The handover prompt and the round-two common brief still name `docs/known-bugs.md`; the briefs of this round use the folder.
- **`LocationPicker`'s early return never fires today.** `apps/backend/src/config.ts` builds `mapStyleUrl` as `` `${VITE_MAP_JSON}` `` (a truthy string even when unset) and `mapOuterBounds` has a Berlin default. Browser tests therefore build the Leaflet/maplibre map, and the style fetch goes to the black-hole URL of `TEST_VITE_ENV`. WP0 does not change `TEST_VITE_ENV` (that would change existing tests and e2e). It adds an optional config override to `renderWithProviders` (for example `config: { mapStyleUrl: "" }`) so a test can make the early return fire. A production seam is needed only if that override does not work (S-L2).
- **Geocoding provider.** The location `suggestion` mutation and the import script choose the provider by `geoCodingProvider.autocomplete`, not `.import` (bug F6). Every test that geocodes sets **both** keys to the stubbed provider, so no normal test pins F6. `geocode(q)` always uses Nominatim.
- **e2e has no geocoder stub** and its job runner (`e2e/support/jobs.ts › JobScript`) knows only the event scripts. WP0 adds both.
- **Factories:** `f.location` has no `heroImage`/`images` options; there is no factory for pages, tours, tour stops, tokens or settings. WP0 adds them.
- **Pattern bullet** (decision L-D5, owner request): bugs with a shared cause in code carry ``**Pattern:** `slug` `` from the table in `docs/known-bugs/README.md`; the existing list was back-filled before WP0.
- **The location import script, the export script and the Locations screens are copies of the event code**, not shared code. Most event bugs reappear as separate location bugs (new entries naming the sibling, handover §3 rule). Shared code: the multilingual mapping and slug check (`dao/shared.ts`), `FieldPublishStatusSelect`, `FieldTextEditor`/`FieldSelect` dirty state, the core GraphQL documents used by the import/export screens, the `public/exports` static route.
- **Contributors also see the "Imports" button on the Locations list** (Events hides it). It belongs to the same Q14 entry as the import routes (WP5).
- **Deleting or purging a location cascade-deletes the tour stops that use it** (`TourStop.location onDelete: Cascade`), stops of published tours included. Not in the bug list; owner question QL-4.

---

## 3. Work packages

Order: WP0 alone → advisor review → rig stability step alone (L-D8) → WP1–WP7, at most three agents at the same time (same working tree, strict file ownership; L-D8) → verification → bug list and register → handover. Every WP after WP0 depends only on WP0.

Run IDs: each agent sets `CM_TEST_RUN_ID=loc-wpN`. Only WP6 runs e2e; only WP6 (for its own specs, after WP0) and the verification agent run `test:e2e*`; `test:all`, `verify`, `test:gate`, `test:bugs` and builds run only in WP0 (baseline check) and in the verification agent.

New-bug ID blocks (`block(90 + n)` of `scripts/test/bug-scopes.mjs`): WP0 KB-9001…9019 / SEC-9001…9019, WP1 KB-9101…9119 / SEC-9101…9119, WP2 KB-9201…, WP3 KB-9301…, WP4 KB-9401…, WP5 KB-9501…, WP6 KB-9601…, WP7 KB-9701…9719 (and the SEC numbers alike). On approval they go into `bug-policy.md` §3.3 under a "Locations round" line (see QL-11 for the side effect).

### WP0 – infrastructure and seams (one agent, alone)
**Owns:** `packages/api/test/{support,setup}/` (additions only), `apps/backend/test/{support,setup}/` (additions only), `e2e/support/` and `e2e/stack.ts` (additions only), `scripts/test/bug-scopes.mjs`, the approved seam files, `packages/api/test/integration/smoke/loc-*.test.ts`, `packages/api/test/unit/smoke/loc-*.test.ts`, `apps/backend/test/browser/smoke/loc-*.browser.test.tsx`, `e2e/tests/smoke/loc-*.spec.ts`.
**Tasks**
1. `bug-scopes.mjs`: scopes `loc-wp0` … `loc-wp7` (`block(90 + n)` plus the existing IDs of Appendix H per WP; KB-9101, KB-9102 and KB-9501 stay out of `loc-wp6`/`loc-wp7`, the orchestrator checks them with `check-bugs --only KB-9101,KB-9102,KB-9501,KB-807` once both sides are done); `CURRENT_ROUND = "loc"` (round three sets it back; noted in the handover).
2. Browser harness: optional config override in `renderWithProviders` (map early return); location fixtures in `apps/backend/test/support/data.ts` (a location with address, contact, social, terms, primary term, hero image, two images, two events); Apollo handlers for `location`, `locations`, `locationCreate`, `locationUpdate`, `locationDelete`, `geocode`, `moduleTaxonomies(key:"location")`.
3. Factories (additive options only): `f.location({ heroImage, images, terms, primaryTerms, address, lat, lng, status, owner })`, `f.page`, `f.tour`, `f.tourStop`, `f.token({ expires })`, `f.setting({ scope, key, json })`; images created with real files in the sandbox so file removal can be checked.
4. Geocoder stub: an additive `hold()` option that keeps the next request open until the test releases it (needed for KB-806 without timing). Existing options unchanged.
5. e2e: Nominatim and HERE geocoder stubs started by the stack and wired through `geoCodingBaseUrls` and both `geoCodingProvider` keys; `JobScript` gains `processLocationDataImportFile` and `processLocationDataExportFile`.
6. Seams the owner approves (§4), each with a smoke: importing the module runs nothing; the direct CLI run behaves as before.
7. `runScript` knows `settings.homepage.highlights.clear` (only with S-L1).
8. Smokes: the map override renders the Locations form without a map; **without** the override, maplibre builds in Chromium (style fetch to the black-hole URL) and choosing an address search result sets lat/lng – this decides where L-UI14/L-UI15 run (Appendix E); geocoder `hold()`; new factories; e2e smoke (editor opens Locations, the stack's Nominatim stub answers a `geocode` query).
9. Finally `npm run test:all`: the same result as the baseline commit (same failing `[BUG]` tests, nothing else).

**Definition of done:** tasks 1–9; no existing helper's signature or behaviour changed; diff limited to the owned files; advisor review before WP1–WP7 start.

### WP1 – Location API (integration) – Appendix A
**Owns:** `packages/api/test/integration/locations/`. Mail tests in their own file (Mailpit rule).
**Uses:** `startTestApi`, `loginAs`, factories, `startGeocoderStub` (HERE for `suggestion`, Nominatim for `geocode`), `mail.ts`.
**Entries:** Appendix H, WP1.

### WP2 – Location import/export API – Appendix B
**Owns:** `packages/api/test/integration/location-import-export-api/`.

### WP3 – Location CSV import script – Appendix C
**Owns:** `packages/api/test/integration/location-import/`, `packages/api/test/fixtures/csv-locations/`. CSVs are synthetic, `;`-separated, some with BOM; geocoder stub with coordinates inside `mapOuterBounds`; `geoCodingThrottle: 0`.

### WP4 – Location XLSX export script and download – Appendix D
**Owns:** `packages/api/test/integration/location-export/`.

### WP5 – Admin Locations, unit + browser – Appendix E
**Owns:** `apps/backend/test/unit/locations/`, `apps/backend/test/browser/locations/`. Every browser test renders through `renderWithProviders`; selector order role + name → label → text → stable `id`/`name`; `data-testid` only as a listed last resort.

### WP6 – e2e Locations journeys – Appendix F
**Owns:** `e2e/tests/locations/` (+ `e2e/tests/visual/locations.visual.spec.ts` if QL-3 is yes). Titles tagged `@locations`.

### WP7 – Event housekeeping gaps – Appendix G
**Owns:** `packages/api/test/integration/housekeeping/`. Jobs through seam N2 (`apiModule("cron-jobs/…")`), `vi.mock("child_process")` for every test that reaches a spawn, ages written directly (`updatedAt` does not follow the fake clock).

**Definition of done for WP1–WP7**
1. Every case of the WP's appendix exists under its ID (case ID at the end of the title, as in round one), or is reported with the reason it could not be written.
2. Normal tests green 3 runs in a row; `[BUG]` tests fail by assertion in all 3 runs; `check-bugs --wp WPn` 0 errors.
3. Every bug found: `[BUG]` test + entry in the right file of `docs/known-bugs/` in the same step (policy §3.1), with Class and Module bullets, and a **Pattern** bullet when the cause is shared or copied code (decision L-D5; a location bug in a copy of event code names the event entry's pattern, or the report proposes a new catalogue row – the orchestrator adds catalogue rows).
4. A test that proves an entry owned by another WP is reported (file › title); the orchestrator adds the sub-bullet after both WPs finish. Never edit another WP's entry.
5. Cross-cutting rule §3.5: same pattern in another module of the WP's scope → test; outside the scope → a register line (orchestrator applies it from the report).
6. No production file changed; nothing outside the owned directories.
7. Runtime per WP: integration < 60 s, browser < 45 s, e2e < 4 min.

**After WP1–WP7:** verification (one agent: `test:all` twice from a clean state, `verify`, `check-bugs --final`, 0 flaky over 3 runs, diff check), bug-list step (Class/Module/Pattern bullets, catalogue rows, register cells for `locations`, security view), handover `docs/testing/locations-handover.md`.

---

## 4. Production seams (owner approval needed)

Each seam only exports or labels existing code; behaviour of a normal run is unchanged; each is reviewed by the advisor and listed in the handover.

- **S-L1 – highlights clear script** (`packages/api/src/scripts/settings.homepage.highlights.clear.ts`): export the job body as `run()`, wrap the trailing CLI block in `if (isMainModule(import.meta.url)) { … }` (like N1–N5 and the location export), and start each run with empty `log`/`warnings`/`errors` arrays (they are module-level today; a single CLI run sees no difference). The exit code is **not** changed by the seam; that is KB-814's fix. Needed for KB-814 and the script's tests (L-H19…c21).
- **S-L2 – map in browser tests:** none planned. Only if WP0's config override cannot make `LocationPicker` return early, WP0 stops and the orchestrator proposes a minimal change to the owner.
- **S-L3 – accessible names** (round-one U-seams as model, `aria-label`/`id`/`inputId` only):
  - `components/forms/LocationPicker.tsx` (applied in `components/forms/FieldAutocomplete.tsx`, whose only user is `LocationPicker`, L-D6): the address search input gets the visually hidden label it already renders (`getLabelProps`/`inputId` so `htmlFor="searchLocation"` names it).
  - `components/forms/FieldImageUploader` (used by `FieldSingleImage`, `FieldImages`): the drop-zone `<input>` gets the `id` its `FormLabel htmlFor` points at; `FieldImages` gives each uploader a unique id (today all are `id="images"`).
  - Without S-L3, WP5/WP6 use placeholder text for the search box and skip image-upload UI cases (L-UI33, L-UI34), reported as such.

---

## 5. Owner questions (block WP0)

### 5.1 Defaults by analogy – approved as one block by the owner (2026-11-19)
Each follows an owner decision already taken for events. Approved, they are asserted; a failing one becomes a `[BUG]` test with a new entry naming the event sibling.
- **QL-A1 (as Q8, CSV-6):** a location re-import keeps the slugs and the status of an existing location (a PUBLISHED location stays PUBLISHED).
- **QL-A2 (as Q14, CSV-7):** the location import script checks the import owner's rights: a contributor's import changes no location of another owner and ends in ERROR; an editor's import may update any location and keeps its owner.
- **QL-A3 (as Q18):** on `locationCreate` too, a contributor cannot set another owner or the status PUBLISHED (KB-307/KB-308 cover only the update path today).
- **QL-A4 (as CSV-2's rule):** an unknown term in a location import marks that location IMPORTEDWARNINGS (today: a warning in the log, status IMPORTED).
- **QL-A5 (as the import's rule for every other column):** empty term cells in a re-import keep the location's terms (today `terms: { set: [] }` removes them all).
- **QL-A6 (as Q14, UI-8):** in the admin app a contributor gets no Locations "Imports" button and no Locations import screen.

### 5.2 Questions
Answers (owner, 2026-11-19) in bold after each question; what they mean for the cases follows in brackets.
- **QL-1 – seam S-L1** for `settings.homepage.highlights.clear.ts` (round two declined it without asking you, R2-D16). **Yes.** (WP0 adds S-L1; WP7 proves KB-814.)
- **QL-2 – sitemap:** published events whose last date has passed stay in the sitemap until the auto-trash removes them (more than 24 h later). Intended? **No – same visibility rules as the app.** (`[BUG] KB-9701`: an event leaves the sitemap once its last day is over, the KB-817 rule; L-H18.)
- **QL-3 – screenshot baselines** for the Chakra upgrade: four Locations screens (list with filter panel, update form top with the map area masked, delete dialog, import mapping), outside the gate, generated on your machine. **Yes.** (L-V1…L-V4.)
- **QL-4 – tour stops:** deleting or purging a location silently deletes every tour stop that uses it, also in published tours, and the remaining stops are not renumbered. Intended? If not: should the delete be refused while tour stops use the location, or should the stop stay without location? **Not intended – refuse to delete the location.** (`[BUG] KB-9102`: `locationDelete` is refused while a tour stop uses the location, nothing deleted, L-A47; the purge skips such a location, L-H9.)
- **QL-5 – homepage highlights clean-up:** (a) the highlight of an event that no longer exists is kept for ever; (b) highlights of TRASHED events and of trashed or purged locations and tours are never checked. Should the clean-up remove highlights whose item is missing or not published? **Yes.** (`[BUG] KB-9702` in `cronDbClearItems`, L-H4 and L-H22; `[BUG] KB-9703` in the highlights script, a separate copy, L-H23.)
- **QL-6 – `Location.events`** returns DRAFT, TRASHED and DELETED future events to logged-in readers (anonymous callers get only PUBLISHED). Intended for the admin "associated events" table? **No: TRASHED and DELETED events are never visible; drafts would ideally be marked as draft.** (`[BUG] KB-9103`: `Location.events` never returns TRASHED or DELETED events, L-A17b. The draft marker in the admin table is a wish, not a bug: listed for the handover's backlog, no test.)
- **QL-7 – `locationIds`** returns at most 150 ids without saying so (no paging arguments). Intended? **Context requested** – see §5.5.
- **QL-8 – `/geojson`** pins published locations without coordinates at 0,0. Leave them out? **Yes.** (`[BUG] KB-9104`, L-A48.)
- **QL-9 – location import geocoding:** (a) any address change sets IMPORTEDWARNINGS with "please check geo coding", even when geocoding succeeds; (b) a change of only city or street2 is not re-geocoded; (c) a failed re-geocode keeps the old coordinates without a warning. Which of these are intended? **(a) context requested – see §5.5; (b) not intended: a city- or street2-only change must be re-geocoded** (`[BUG] KB-9305`, L-CSV21); **(c) intended** (normal test L-CSV22).
- **QL-10 – seam S-L3** (accessible names for the address search and the image uploaders). **Yes.** (L-UI33, L-UI34 stay in.)
- **QL-11 – ID numbering:** with the round's blocks, "the next free number above the highest one in use" (policy §3.3) jumps above KB-9719 after this round. Keep that, or add to the policy line that sessions outside a round keep counting from the 800s? **Answer "yes" – ambiguous; re-asked in §5.5.**

### 5.5 Re-asked and answered (owner, 2026-11-19)
- **QL-A1…A6** – **all approved.**
- **QL-7 context:** `locationIds(where)` returns only ids. Nothing in this repository and nothing in the public frontend (`../frontend`) calls it; it is in the schema only (contract snapshot). Choices: (a) intended cap, pin "at most 150" as a normal test; (b) a bug: it should return all matching ids (`[BUG]`); (c) unused – leave it untested and note it for removal. **Answer: (c).** (L-A18 dropped; the handover lists `locationIds` as unused, candidate for removal.)
- **QL-9a context:** after a re-import changes street, house number or post code, the script geocodes again and always sets the location to IMPORTEDWARNINGS with the warning "address change please check geo coding result", even when the geocoder found the new address. Effect: the location shows "Imported with warnings" in the list until an editor saves it, so someone looks at the new map pin. Choices: (a) intended – a changed address is always reviewed; (b) warn only when geocoding fails or finds no point. **Answer: (a), intended.** (L-CSV9 pins IMPORTEDWARNINGS with the warning as a normal test.)
- **QL-11:** does "yes" mean (a) keep the jump: after this round the next free number is above KB-9719; or (b) sessions outside a round keep counting from the 800s (one line in policy §3.3)? **Answer: (a), keep the jump.**

### 5.3 Decided by the orchestrator (L-D2), for your information
- **Q31 for locations:** `daoLocationDelete` and the location purge in `cronDbClearItems` leave the hero image and gallery images READY and their files on disk. One new entry from WP1's block (Module `locations`, `scripts-jobs`, so `cross-cutting.md`), "same rule as KB-818 (owner answer Q31)" in **What it should do**; WP7's purge test becomes its second proof. KB-818 (round three) is not touched, although the purge sits in the same function.

### 5.4 Seen, out of scope, reported only
Recorded as register lines and in the handover, no tests this round: DELETED image rows without `meta` block the housekeeping image queue; a failed unlink leaves the remaining image sizes behind; a tour purge leaves orphaned tour stops; `cronDbClearItems` has no transaction (a failing step skips the later ones); `locations` never resolves `images`/`events` in the list; `location` loads `primaryTerms` only together with `terms`; an import or export record with an unknown `type` blocks its queue (only "spawns nothing" is pinned).

---

## 6. Orchestration

- Working agents use Opus. The advisor is consulted before and after WP0, on every seam, on test-vs-code doubts and before the final report.
- Briefs: `work/briefs/loc/` (`_common.md` adapted from the round-two and round-three common briefs, plus one brief per WP and one for verification). Scratchpad: `work/_orchestrator-scratchpad-loc.md`. Decisions: `docs/testing/decisions/locations.md` (index: `docs/testing/decisions-log.md`), `L-D1, L-D2, …`.
- Shared list editing: policy §3.3 per file of `docs/known-bugs/`; a WP edits only the entries Appendix H gives it plus new ones from its block.
- Flakiness: each agent runs its own new files 3 times; the verification agent runs `test:all` twice from a clean state plus `verify`.

## 7. Definition of done (round)

- Every case of Appendices A–G exists under its ID, or the handover lists it with the reason.
- `npm run test:all` ends with `RESULT: OK`; the only failures are `[BUG]` tests that fail by assertion. `npm run verify` exits 0. 0 flaky tests over 3 runs.
- `node scripts/test/check-bugs.mjs --final` reports 0 errors; KB-806…811 and KB-814 are proven or exempt by owner decision; no entry of this round is `pending`.
- `node scripts/test/security-view.mjs --check` is up to date.
- The diff against the owner's baseline commit holds only test files, test configuration, approved seams and docs. Nothing staged.
- Handover `docs/testing/locations-handover.md`: what passes, which failures are bugs (security first), open owner decisions, every seam and decision, and a "generic fixes" section: per pattern (`check-bugs --pattern`) the bugs one shared change would close.

---

## Appendix A – WP1 Location API (integration)

Documents: core `locationCreateMutationGQL`, `locationUpdateMutationGQL`, `locationDeleteMutationGQL`; the inline queries of `Locations/Index.tsx` and `Locations/Update.tsx` copied into `locations/documents.ts`. JSON inputs as variables, in the shapes the admin app sends (never a foreign `connect` or a nested `owner` in a normal test, KB-801/KB-802).

**Lists and single queries**
- L-A1 `locations` anonymous, mixed statuses → only PUBLISHED; `totalCount` matches.
- L-A2 `locations` contributor → only own locations, any status.
- L-A3 `locations` editor → all owners.
- L-A4 anonymous with `where: { status: DRAFT }` → still only PUBLISHED.
- L-A5 contributor with `where.owner` of another user → still only own.
- L-A6 `pageIndex`/`pageSize` (below 500) → correct slice, `totalCount` unchanged.
- L-A7 `orderBy` `title_de` asc and the SPA default `updatedAt` desc → sorted.
- L-A8 SPA filter shape (`AND` of `fullText contains` insensitive, `status in`, `terms some id in`) → matching rows only.
- L-A9 terms AND mode (one `terms some id equals` per term) → only locations with all terms.
- L-A10 only `totalCount` / only `locations` selected; a zero count → count without items / items; empty list.
- L-A11 list relations `terms`, `primaryTerms`, `heroImage` when selected → populated.
- L-A12 `location(id)` editor with the Update.tsx query → address, contactInfo, socialMedia, geoCodingInfo, meta, terms, primaryTerms, images ordered by `orderNumber`, heroImage with `cropPosition`, events, `adminUsers`, `moduleTaxonomies`.
- L-A13 `location(slug)` anonymous: published found by `slug_de` and by `slug_en`; unpublished → NOT_FOUND, `data: null`.
- L-A14 `location(id)` contributor on another owner's location → NOT_FOUND.
- L-A15 multilingual fields come back as `{ de, en }` with `null` for a missing language.
- L-A16 `Location.meta`: null anonymous, present for the contributor on an own location.
- L-A17b `[BUG] KB-9103` `Location.events` for an editor → no TRASHED or DELETED event (QL-6).
- L-A17 `Location.events`: an event that ends in 5 days is listed, one that ended yesterday is not; anonymous sees only PUBLISHED events; each event has at most 3 dates. (KB-817: never pin last-day hiding.)

**Create, update, delete**
- L-A19 `locationCreate` editor, Create.tsx payload → DRAFT, owner, terms and primary terms, address/contact/social, lat/lng; a word only in `offers` finds it by keyword.
- L-A20 `locationCreate` contributor → saved, owner = caller.
- L-A21 `locationCreate` as `user` role / anonymous → rejected, nothing written.
- L-A22 slug colliding with another location's slug in the same language → error with `Slug is not unique` and `[de,en]`.
- L-A23 `slug.de === slug.en` → error.
- L-A24 `[BUG] KB-305` new location whose German slug is another location's English slug → rejected; and the update variant.
- L-A25 `locationUpdate` editor on another owner's location, Update.tsx payload (`terms.set`, primary terms, `heroImage { connect, update { cropPosition, alt, credits } }`, `images`) → saved.
- L-A26 optional fields omitted in an update → unchanged.
- L-A27 contributor updates own / foreign location → saved / rejected, unchanged.
- L-A28 `locationUpdate` unknown id (editor) → GraphQL error, no `data`.
- L-A29 `[BUG] EV-2` `title.en: ""` → `title_en` empty (and one more field, e.g. `offers.en`).
- L-A30 `[BUG] D7` a title sent as an inline JSON literal → saved like a variable.
- L-A31 `[BUG] KB-307` contributor `locationCreate` with `owner.connect` of another user → no location owned by that user (QL-A3).
- L-A32 `[BUG] KB-308` contributor `locationCreate` with status PUBLISHED → no PUBLISHED location (QL-A3).
- L-A33 contributor sets DRAFT / FORREVIEW / TRASHED on an own location (`it.each`) → saved.
- L-A34 contributor re-saves an own location an editor PUBLISHED, status unchanged → still PUBLISHED (Q22).
- L-A35 editor sets PUBLISHED and changes the owner → saved.
- L-A36 `[BUG] KB-802` contributor cannot rewrite another user's image through the `images` input of an own location.
- L-A37 `locationDelete` editor → `result: true`; location and its join rows gone; its events still exist.
- L-A38 `locationDelete` contributor: foreign → rejected, still present; own → deleted.
- L-A39 `[BUG] KB-9101` (new, Q31, L-D2) after `locationDelete` the hero image and gallery images are marked DELETED (or removed), so housekeeping removes their files.

**Suggestion and geocode**
- L-A40 anonymous `suggestion`, HERE stub (both provider keys) returns a point inside the bounds → SUGGESTION, owner = the `ownsSubmittedSuggestions` user, lat/lng and `geoCodingInfo` stored; `meta` hidden from anonymous readers.
- L-A41 `suggestion` without a suggestions owner → error, nothing written.
- L-A42 `suggestion` when the geocoder finds nothing → stored with lat/lng null.
- L-A43 (own file, Mailpit) `settings.contactEmail` set → one mail with the link `/locations/update/<id>`; unset → no mail.
- L-A44 `[BUG] KB-801` anonymous `suggestion` cannot create an administrator through `terms.create[].locations.create[].owner.create`.
- L-A45 `[BUG] KB-801` anonymous `suggestion` cannot change password and role of the suggestions owner through `heroImage.update.owner.update`.
- L-A46 `geocode(q)` anonymous, Nominatim stub → `{ geojson, count }`; the stub received `q`.

**Tour stops and `/geojson`**
- L-A47 `[BUG] KB-9102` `locationDelete` of a location used by a tour stop (editor) → refused; location and tour stop unchanged (QL-4). A location without tour stops is deleted (L-A37).
- L-A48 `[BUG] KB-9104` `/geojson` leaves out a published location without coordinates; one with coordinates is listed (QL-8).
- L-A49 `[BUG] KB-9105` quickSearch leaves out a published location without coordinates; one with coordinates keeps its point (owner answer L-D11; follow-up step).

## Appendix B – WP2 Location import/export API

Q14: imports for editors and above, exports also for contributors (own records). `POST /import` sends the editor's session the way the SPA does.
- L-IO1 `dataImportCreate` type `location`, editor → CREATED, `lang` from input, owner = caller.
- L-IO2 same as `user` role → FORBIDDEN.
- L-IO3 `[BUG] IO-4` contributor `dataImportCreate` / `dataImports` / `dataImportRead` with type `location` → FORBIDDEN, nothing written (IO-4's proofs use type `event` only; sub-bullets).
- L-IO4 `dataImports(where: { type: "location" })` editor → all owners, no DELETED, no event imports.
- L-IO5 `POST /import` valid location CSV, EN headers → File row, import ASSIGN, one mapping entry per header except `###`.
- L-IO6 DE headers, mixed case, BOM → same.
- L-IO7 missing required group (no `street1`) → warning, still ASSIGN.
- L-IO8 fewer than 8 columns → `file: null`, error, uploaded file removed, import stays CREATED.
- L-IO9 a wrong column count within the first 5 data rows → rejected as L-IO8.
- L-IO10 `dataImportUpdate` mapping + PROCESS → stored; `lang` unchanged.
- L-IO11 `dataImportFileDelete` → CREATED, mapping and log cleared, File DELETED.
- L-IO12 `dataImportDelete` while PROCESSING / otherwise → error / deleted.
- L-IO13 `dataExportCreate` type `location`, Index.tsx `meta` → PROCESS, owner = caller, meta stored.
- L-IO14 contributor `dataExportCreate` type `location` → PROCESS, owner = caller.
- L-IO15 `dataExports(type location)` contributor → own only; editor → all; no event exports.
- L-IO16 `dataExportRead` with file → `file.meta` has URL, name, mime type, size; no `originalFilePath`.
- L-IO17 `dataExportDelete` PROCESSING / otherwise → error / deleted.
- L-IO18 `dataImportHeadersLocation` and `dataImportRequiredHeadersLocation`: exact header list (only if the contract snapshot C6 does not cover them already).

## Appendix C – WP3 Location CSV import script

Flow: `dataImportCreate` → `POST /import` (CSV from `fixtures/csv-locations/`) → `dataImportUpdate` (mapping + PROCESS) → `runScript("processLocationDataImportFile", ["--importId=<id>"], { config: { geoCodingThrottle: 0, geoCodingProvider: { autocomplete: "here", import: "here" }, ...geocoderConfig(stub) } })` → assert DB, `dataImportRead`, stub requests. Wrong-column rows sit at data row 6 or later.
- L-CSV1 EN headers, 3 rows → 3 locations IMPORTED, owner = import owner, address, lat/lng, `geoCodingInfo`, type/audience/agency terms by German name, `tax-type-1` as primary term, HTML description; import PROCESSED.
- L-CSV2 DE headers, mixed case, BOM → same result.
- L-CSV3 unknown and empty headers → ignored.
- L-CSV4 mapping reassigned by the user → value read from the reassigned column.
- L-CSV5 a row with the wrong column count → skipped with a warning; the others imported.
- L-CSV6 both titles empty → skipped with a warning; one title empty → the other copied into it.
- L-CSV7 geocoder finds nothing → IMPORTEDWARNINGS and "could not find location on map".
- L-CSV8 invalid email / social URL → IMPORTEDWARNINGS and a warning.
- L-CSV9 re-import, same titles, changed street → re-geocoded (one stub request); location IMPORTEDWARNINGS with the warning "address change please check geo coding result" although geocoding succeeded (QL-9a, intended).
- L-CSV10 re-import with an empty cell → the stored value stays.
- L-CSV11 `eventLocationId` numeric → stored.
- L-CSV12 messages in German when `lang: "de"`.
- L-CSV13 `[BUG] KB-811` English term names → terms linked.
- L-CSV14 `[BUG] KB-806` while a row is being processed (geocoder stub `hold()`), the import is PROCESSING and `dataImportDelete` is refused.
- L-CSV15 `[BUG] KB-807` a refused run (import not in PROCESS) leaves `log`, `warnings`, `errors` untouched.
- L-CSV16 `[BUG] KB-9301` (new, CSV-6 sibling, QL-A1) re-import of a PUBLISHED location with a changed description → description updated, slugs and status unchanged.
- L-CSV17 `[BUG] KB-9302` (new, CSV-7 sibling, QL-A2) contributor-owned import whose row matches another owner's PUBLISHED location → that location unchanged; import ERROR.
- L-CSV18 editor import matching another owner's location → updated, owner kept.
- L-CSV19 `[BUG] KB-9303` (new, QL-A4) unknown term → location IMPORTEDWARNINGS.
- L-CSV20 `[BUG] KB-9304` (new, QL-A5) re-import with empty term cells → terms kept.
- L-CSV21 `[BUG] KB-9305` (new, QL-9b) re-import with only the city changed (and only street2) → geocoded again (one stub request each).
- L-CSV22 re-import with a changed street whose geocoding fails → old lat/lng kept (QL-9c, intended).

(Existing in `jobs/location-import.test.ts`, not repeated: missing `--importId`, KB-501, KB-502, F20, missing file.)

## Appendix D – WP4 Location XLSX export script and download

Flow: factories → `dataExportCreate` (Index.tsx `meta`) → `runScript("processLocationDataExportFile", ["--exportId=<id>"])` → `readXlsx(sandboxPath("public/exports", file))`.
- L-XLS1 3 locations, `lang: "en"` → sheet `Export`, EN header row (exact list), 3 rows, PROCESSED with File, `originalFileUrl` ends with the file name on disk.
- L-XLS2 `lang: "de"` → DE header row and labels.
- L-XLS3 `meta.where` (status + keyword + term) → only matching rows.
- L-XLS4 `meta.orderBy` → row order follows it.
- L-XLS5 `meta.pageSize: 2` with 5 matches → 5 rows (Q24).
- L-XLS6 owner is a contributor → only own locations.
- L-XLS7 owner is `user` role → ERROR, `Access denied`.
- L-XLS8 status labels for DRAFT, FORREVIEW, PUBLISHED, REJECTED, TRASHED (`it.each`).
- L-XLS9 `[BUG] KB-808` IMPORTED / IMPORTEDWARNINGS → "Imported" / "Imported with warnings" (DE alike).
- L-XLS10 `[BUG] KB-809` DELETED and SUGGESTION get their own labels (EN and DE).
- L-XLS11 `[BUG] KB-810` description, offers and accessibility cells have no trailing newlines.
- L-XLS12 Type 1 = primary term, Types 2–5 the other type terms, agency and audience columns.
- L-XLS13 address, contact, social, `eventLocationId`, longitude/latitude columns.
- L-XLS14 Featured image and Further images 1–10 → image URLs.
- L-XLS15 zero matches → PROCESSED, no File, nothing in `public/exports` (Q11).
- L-XLS16 `[BUG] KB-807` a refused run leaves the stored export `log` and `errors` untouched (entry owned by WP3; reported for the sub-bullet).
- L-XLS17 `[BUG] XLS-6` anonymous `GET /exports/<location export>` → 401/403 (shared static route; sub-bullet).
- L-XLS18 round trip: a DE export of a location with audiences 1–4 and German term names, converted to `;` CSV and imported → same title, address and terms.

(Existing, not repeated: KB-406, KB-505, KB-506, the PROCESS control.)

## Appendix E – WP5 Admin Locations, unit + browser

**Unit** (`apps/backend/test/unit/locations/`): `ModuleLocationValidationSchema` – required title/slug for DE and EN, slug pattern, lat/lng ranges, street1/houseNumber/postCode/city required, email and URL checks, image alt/credits in the default language, hero image alt/credits only when a hero image is set. About 10 cases.

**Browser** (`apps/backend/test/browser/locations/`), map early return through the WP0 override unless a case needs the map. L-UI14 and L-UI15 need the real map (with the early return nothing sets lat/lng from the picker); if WP0's smoke shows the map cannot run in Chromium, both move to e2e (L-P8 plus a dirty-state step) – no S-L2 seam:
- L-UI1 Create: submit empty → errors on Title DE/EN, Slug DE/EN, street, house number, post code, lat/lng.
- L-UI2 Create: fill and submit → one `locationCreate` with `owner.connect` = user, DRAFT, lat/lng, `terms.connect` incl. primary, primary terms, address/contact/social picks.
- L-UI3 Create: slug error response → error at the slug field.
- L-UI4 Create: generic error → write-error banner.
- L-UI5 Create: success → navigates to `/locations/update/<id>`, toast.
- L-UI6 Update: loads → address, contact, social, terms, primary term, hero image, images and the events table populated.
- L-UI7 Update: submit → `locationUpdate` with `terms.set`, primary terms, `geoCodingInfo`, `heroImage` only when set, images.
- L-UI8 Update: change the primary term → sent.
- L-UI9 Contributor: status options Published and Rejected disabled.
- L-UI10 `[BUG] UI-9` Contributor: Suggestion, Imported, Imported with warnings disabled (shared component; sub-bullet).
- L-UI11 Contributor on own location → "Update" button present.
- L-UI12 Contributor on another owner's location → author select disabled.
- L-UI13 lat/lng typed in the number inputs → submitted values.
- L-UI14 address search: type 5 characters → one `geocode` query with `q`; a result outside the bounds is not offered; choosing a result sets lat/lng.
- L-UI15 `[BUG] KB-9502` (new, UI-4 sibling in `LocationPicker`) choosing a search result marks the form dirty: leaving asks for confirmation.
- L-UI16 `[BUG] UI-4` changing only the description marks the form dirty (shared editor; sub-bullet).
- L-UI17 "Accept choice and remove alternatives" → `geoCodingInfo` cleared in the mutation.
- L-UI18 Required taxonomy without a term → error at the taxonomy group.
- L-UI19 publishing a location and saving → the 8 cache-warming requests to the frontend URLs (as UI-c18).
- L-UI19b `[BUG] KB-9503` (new, UI-2 sibling in `Locations/Update.tsx`) changing a location from Published to Draft → the cache-warming requests are made (as UI-c19).
- L-UI20 Index: rows, status badges, total count.
- L-UI21 Index: status filter incl. SUGGESTION → `where.status.in`.
- L-UI22 Index: keyword ≥ 3 characters → `where.fullText.contains`.
- L-UI23 Index: sort header / page size → `orderBy` / `pageSize`.
- L-UI24 Index: delete → dialog, Delete disabled until `DELETE` is typed, `locationDelete({ id })`.
- L-UI25 Index: export form → disabled at 0 items; submit sends `dataExportCreate` type `location` with the current filter as `meta`.
- L-UI26 Index buttons per role: editor sees Imports and Exports; `[BUG] KB-9501` (new, Q14 SPA entry, QL-A6) contributor sees Exports but no Imports.
- L-UI27 ImportUpdate: mapping missing required groups → errors, Schedule disabled.
- L-UI28 ImportUpdate: all mapped and saved → Schedule sends PROCESS.
- L-UI29 `[BUG] UI-6` ImportUpdate reloaded while scheduled → "being processed" message (cause in the shared core query; sub-bullet).
- L-UI30 Export detail: PROCESS / PROCESSED → "being processed" / download link.
- L-UI31 `[BUG] KB-9504` (new, UI-7 sibling in `Locations/Export.tsx`) PROCESSED without file → notice that nothing matched.
- L-UI32 `[BUG] A8` a contributor's own location export: "View" enabled (cause in the shared core query; sub-bullet).
- L-UI33 (needs S-L3) hero image: alt and credits required once an image is chosen.
- L-UI34 (needs S-L3) gallery images: add, reorder, remove → `images` in the mutation.

## Appendix F – WP6 e2e Locations journeys

`e2e/tests/locations/`, titles tagged `@locations`, English UI, map style blocked, geocoder stubs from WP0.
- L-P1 editor opens Locations → seeded locations, newest update first, total count.
- L-P2 create a location (address fields, lat/lng typed) → lands on the update page; the list shows it as Draft.
- L-P3 edit: change the title, set Published, save → toast; values persist after reload.
- L-P4 delete with typed confirmation → row gone.
- L-P5 filter by status (incl. SUGGESTION), keyword, term; reset → rows match; reset restores.
- L-P6 35 locations: page size 10, page 3, open a location, go back → table state kept.
- L-P7 contributor → sees own locations only; can save an own location.
- L-P8 address search through the stubbed geocoder → result chosen; lat/lng persist after reload.
- L-P9 required taxonomy → error until a term is checked.
- L-P10 dirty form (typed field), click a sidebar link → confirm dialog; dismiss keeps the page.
- L-P11 export: filter, schedule, run the location export job, open the export, download → xlsx rows = filtered count.
- L-P12 import: create, upload CSV, mapping, schedule, run the location import job → Processed with log; locations listed as Imported.
- L-P13 `[BUG] KB-9501` (WP5's Q14 entry) contributor opens `/locations/import` and `/locations/import/create` by URL → no import screen (reported for the sub-bullet).
- L-P14 contributor: schedule export, run job, download → only the contributor's locations.
- L-P15 a SUGGESTION location: editor opens it, sets Published, saves → listed as Published.
- Visual (QL-3 yes, `e2e/tests/visual/locations.visual.spec.ts`, outside the gate, baselines on the owner's machine): L-V1 list with filter panel, L-V2 update form top (map area masked), L-V3 delete dialog, L-V4 import mapping.

## Appendix G – WP7 Event housekeeping gaps

**`cronDbClearItems`** – every case that expects a TRASHED row to survive uses ages under 7 days (today's purge limit, bug D3), so it passes today and after D3's fix; no case pins 7 days.
- L-H1 an imported event (`isImported: true`) whose last date was 3 days ago → not trashed.
- L-H2 an already TRASHED event whose last date was 3 days ago → still TRASHED, `updatedAt` unchanged.
- L-H3 a run that removes no highlight → the highlights setting is not rewritten (`updatedAt` unchanged).
- L-H4 `[BUG] KB-9702` a highlight whose event was deleted outright → removed by the run (QL-5).
- L-H5 pages and tours trashed 91 days ago → purged.
- L-H6 `[BUG] D3` a page trashed 8 days ago still exists after a purge run; same for a tour (sub-bullets of D3).
- L-H7 a location trashed 91 days ago → purged (only if `jobs/trash-purge.test.ts` does not cover locations).
- L-H8 `[BUG] KB-9101` (WP1's Q31 entry) after the purge of a location its hero image and gallery images are marked DELETED (or removed) (reported for the sub-bullet).
- L-H9 `[BUG] KB-9102` a TRASHED location used by a tour stop, trashed 91 days ago → the purge leaves location and tour stop in place (QL-4; reported for WP1's entry).

**`cronDbHouseKeepingRun`** (`child_process` mocked)
- L-H10 an expired token is deleted, a valid one kept.
- L-H11 a DataImport older than 60 days is deleted and its File set DELETED; one 59 days old is kept.
- L-H12 a DataExport older than 24 h is deleted and its File set DELETED; one 23 h old is kept.
- L-H13 a DELETED image with files → files unlinked, row deleted; a DELETED File → file unlinked, row deleted.
- L-H14 two imports in PROCESS → the oldest is spawned first.
- L-H15 an import / export in PROCESS with an unknown `type` → nothing spawned (the queue block is not pinned).

**Other crons and sitemaps** (`child_process` mocked)
- L-H16 `cronImportCalendar` spawns `node <packageBaseDir>/dist/scripts/import.berlin.de.calendar.js`, detached.
- L-H17 `cronGenerateSitemaps` and `cronDbImageResize` spawn their scripts the same way.
- L-H18 `[BUG] KB-9701` a published event whose last day is over → not in the sitemap; one ending in 5 days → listed (QL-2).

**`settings.homepage.highlights.clear.ts`** (only with S-L1)
- L-H19 `[BUG] KB-814` a run that cannot read the setting (dead DB URL) → `run()` rejects, so the CLI exits non-zero.
- L-H20 a run removes the highlights of events that ended before today and keeps the others in their order (never pin last-day hiding, KB-817).
- L-H21 a run with nothing to remove leaves the setting untouched.
- L-H22 `[BUG] KB-9702` `cronDbClearItems` removes highlights of TRASHED events and of missing or unpublished locations and tours (QL-5).
- L-H23 `[BUG] KB-9703` the highlights script removes highlights of missing or unpublished events, locations and tours (QL-5; same rule as KB-9702, separate copy).

## Appendix H – existing entries per WP

A WP edits only these entries plus new ones from its own block. "Sub-bullet" = add the test under **Proven by**. No entry here changes its **Module** bullet, so none moves between files; if a WP finds that one must, it reports it and the orchestrator moves it.
- **WP0:** none.
- **WP1:** EV-2, D7, KB-305 (`cross-cutting.md`; sub-bullets); KB-307, KB-308 (`locations.md`; create-path sub-bullets); KB-801 (`suggestions.md`; sub-bullets and an edit of the existing `**Verified:**` sub-bullet under its `**Security:**` bullet, then `node scripts/test/security-view.mjs`); KB-802 (`cross-cutting.md`; `images` sub-bullet).
- **WP2:** IO-4 (`import-export.md`, sub-bullets for L-IO3).
- **WP3:** KB-806, KB-807, KB-811 (`cross-cutting.md`).
- **WP4:** KB-808, KB-809, KB-810 (`cross-cutting.md`); XLS-6 (`import-export.md`, sub-bullet).
- **WP5:** UI-4, UI-6, UI-9, A8 (`admin-app.md`, sub-bullets).
- **WP6:** none (its proofs of WP5's Q14 entry are added by the orchestrator).
- **WP7:** D3 (`scripts-jobs.md`, sub-bullets); KB-814 (`cross-cutting.md`; proof, or the exemption from QL-1, written by the orchestrator).
**Pre-assigned new IDs** (as round one's Appendix G; a number stays unused if its test passes or the owner calls the behaviour intended):
- KB-9101 (WP1) – deleting or purging a location leaves its images and files (Q31, L-D2). KB-9102 – deleting or purging a location deletes the tour stops that use it (QL-4; Module locations, tours, scripts-jobs → `cross-cutting.md`). KB-9103 – `Location.events` returns TRASHED and DELETED events (QL-6). KB-9104 – `/geojson` pins locations without coordinates at 0,0 (QL-8).
- KB-9301 (WP3) – location re-import resets slugs and status (CSV-6 sibling). KB-9302 – location import checks no rights (CSV-7 sibling). KB-9303 – unknown term does not set IMPORTEDWARNINGS. KB-9304 – empty term cells remove the terms. KB-9305 – a city- or street2-only change is not re-geocoded (QL-9b).
- KB-9501 (WP5) – contributors reach the Locations import button and routes (UI-8 sibling, Q14). KB-9502 – choosing an address search result does not mark the form dirty (UI-4 sibling). KB-9503 – Locations cache warming reads `data.status` (UI-2 sibling). KB-9504 – zero-result location export shows only a success message (UI-7 sibling). KB-9505 – the address search sends one `geocode` query per keystroke once 5 characters are typed (`FieldAutocomplete` creates a new debounce on every render; found by WP0, L-D7); WP5 also checks whether other autocomplete fields copy it.
- KB-9701 (WP7) – sitemap lists events whose last day is over (QL-2). KB-9702 – `cronDbClearItems` keeps highlights of missing or unpublished items (QL-5). KB-9703 – the highlights script does the same (separate copy).
- Further bugs take the next free number of the WP's block above these.
- **Follow-up step (L-D11, after WP1–WP7):** KB-9105 (quickSearch, WP1 block), KB-9306 (location import without valid `taxMapping`, WP3 block), KB-9401 (location export without `taxMapping`, WP4 block); brief `work/briefs/loc/FOLLOWUP.md`.

- **Orchestrator:** the cross-WP sub-bullets (L-XLS16 → KB-807, L-P13 → KB-9501, L-H8 → KB-9101, L-H9 → KB-9102), the register's `locations` cells, the security view.
