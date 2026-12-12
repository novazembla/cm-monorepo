# Plan: round `gallery`

Status: approved (2026-12-12); decisions D1–D7 in `decisions.md`
Kind: upgrade (feature, contract change), joint with the website (`../frontend`)
Branch: `feat/gallery` in both repos, cut from `staging` (monorepo `3b2ec88d`, website `3ac6a6e`)
Decisions: `planning/gallery/decisions.md`
Runbook: `docs/runbook.md`. Source: `planning/backlog/plan-event-gallery.md` (owner decisions of 2026-12-06 and 2026-12-12); this plan carries it out and replaces it when the round closes.

## 1. Goal, non-goals, contract
- **Goal:** events get a gallery like locations. The admin app edits it, link holders included. The website's event page shows it, and the event export carries it. Location and event galleries hold at most ten images, checked in the API.
- **Non-goals:** galleries in suggestions; a gallery on the create screens; gallery columns in the event CSV import; the event embed (`plan-event-embed.md`, its own round); the lead on `orderNumber` written without a lock (`leads.md`, module images-files), which stays a lead.
- **Contract that stays:** `docs/rules/contract.md`. Changes, all owner-decided in the backlog plan:
  - additive: `Event.images`, `EventUpsertInput.images`, upload `connectWith: { events }`;
  - new refusals: a save that leaves more than ten images in a gallery gets `BAD_USER_INPUT` on `images`, and an upload into a full gallery gets 400.
- **Consumers outside the repo:** the website reads `Event.images` from WP3 on. It writes no galleries.

## 2. Facts that overrule the backlog plan (checked 2026-12-12)
| Assumption | What the code says | Consequence |
|---|---|---|
| G1 "check that share links read the event gallery" | `dao/shareLink.ts › recordSelect` and `imageUses` already include event `images`. `serviceShareLink.ts › shareGrantOfLink` is generic. | Nothing to build there. The missing part is `uploads/shareConnect.ts › SHARE_CONNECT_KEYS.Event`, which lacks `events`. |
| G8 "count and link in one transaction with the row locked" | An upload is one `daoImage.create` with a nested connect, and no transaction. `assertCanLink` runs outside the write. A location update takes no lock: only Event has `lockOnUpdate`. A duplicate links its gallery past the allowlist (`daoEventLinkGallery`). | Where the limit is enforced is a design question with three entry points (save, upload, duplicate). WP1 starts with a design note. |
| G8 trim migration "as others do" | No migration in the repo updates data yet. The pattern for testing hand-written SQL is `test/integration/migrations/user-email-lower-migration.test.ts`. | The trim migration is the first data migration and gets its own SQL test. |
| Join tables | `_EventToImage`: A = Event, B = Image. `_ImageToLocation`: A = Image, B = Location. | The backlog's count query is correct. The migration must use the same columns. |
| Admin gallery save | `fieldImagesRFHFormDataToData` sends `set` plus `update`, never `connect` or `disconnect`. A removed row deletes the image right away (`imageDelete`). The save answer has no images; ids sit in the form from the upload. | After a save the event form already keeps its ids, as on locations. WP2 pins this with a test and adds no new mechanism. |
| Imported events | The berlin.de import writes no image (`scripts/import.berlin.de.calendar.ts` has no `image` at all), and the event form is not read-only for imported events. The import's hard delete already marks the gallery DELETED (`housekeeping/content-delete-images.test.ts`). | An imported event's gallery is edited and kept like its hero image. No extra rule. |
| Seed | `Event: complete` already has three gallery photos. `Location: many images` has 12 (`seed/dev/index.ts`, case `manyImages`). | Once the website selects `images`, its `event-detail` shots show a gallery. |

## 3. Dependency map
n/a: no dependency changes.

## 4. Steps
Three implementing steps. Each step is one commit per repo.

### WP0 Baseline
- **Kind:** groundwork, nothing changes.
- **Monorepo:** form-refill's final gate is reused (D1; its run folder is gone, so the first ledger of the round is the final T4). Visual run: `TZ=Europe/Berlin npx playwright test -c e2e/playwright.config.ts --project=visual`, all green expected.
- **Website:** `npm run verify:step` and `npm run test:visual` on `3ac6a6e`, counts to `work/gallery-baseline/`.
- **Before:** read `uptime` and the top processes. Check that `apps/api/culturemap.js` and the generated Prisma client exist.

### WP1 API: event gallery and the ten-image limit (G1, G7, G8 API part, G6 rule texts)
- **Kind:** groundwork. A `design-note` comes first, on where the limit is enforced. It must:
  - cover save (create and update, location and event), upload (`locations` and `events`, incl. link holders) and duplicate;
  - be safe against two writes at once: two uploads at nine, an upload during a save;
  - map to `BAD_USER_INPUT` on `images` for saves and 400 for `/image`, leaving no file and no row;
  - weigh an app check under a row lock (`lockOnUpdate` for Location too, a locked count in the upload's create) against a database trigger that locks the record row;
  - keep tour stop galleries unlimited.

  The orchestrator and the advisor pick the design. The owner sees it only if it changes a contract point. Each choice has a known consequence:
  - **App check under a row lock** (the expected choice): factories and the seed bypass it. `Location: many images` (12) and L-XLS14 (eleven images via the factory) stay as they are until WP2.
  - **Database guard** (trigger or constraint): the seed goes from 12 to 10 in WP1, not WP2. L-XLS14 and the trim-migration test must build galleries over ten another way, and those test changes move into WP1.
- **Changes:**
  - `schema/event.ts`: `images` on `Event`, `EventShape`, `EventUpsertInput`.
  - `dao/event.ts`: a `single` include with `galleryOrderBy`.
  - `dao/allowlist.ts`: `Event.relations.images: gallery()`, and `events` in `Image.relations` (upload link).
  - `routes/image.ts › IMAGE_RELATIONS`: `events`. `uploads/shareConnect.ts`: `Event: ["heroImageEvents", "events"]`.
  - The limit, as designed. The duplicate copies at most the first ten.
  - Event export: ten gallery columns after "Featured image" / "Poster Bild" (`processEventDataExportFile.ts`), as in the location export.
  - The trim migration (`packages/api/prisma/migrations/<ts>_gallery_limit_trim/`).
  - `packages/api/graphql/schema.graphql` and the C1 snapshot regenerated.
  - Rules: `uploads.md`, `content.md`, `import-export-jobs.md`, `permissions.md` (check), as in backlog G6.
- **Owns:**
  - production: `packages/api/src/{schema/event.ts, dao/event.ts, dao/allowlist.ts, dao/link.ts, dao/model.ts, dao/location.ts, routes/image.ts, uploads/shareConnect.ts, services/serviceImage.ts, services/serviceEvent.ts, scripts/processEventDataExportFile.ts}`, as far as the design needs them; `packages/api/prisma/migrations/<new>`; `packages/api/graphql/schema.graphql`; `docs/rules/{uploads,content,import-export-jobs,permissions}.md`.
  - tests: `packages/api/test/{integration,unit,contract}/…`, `packages/api/test/support/factories.ts` (event factory `images` option).
- **Tests written first (red):**
  - event read answers the gallery in order (`events/event-read.test.ts`, `field-selection/single-relations.test.ts`);
  - event update with `set`, `update` (texts, order) and `disconnect` (`events/event-update.test.ts`);
  - a contributor's foreign image is refused (`content/nested-relations.test.ts`);
  - an upload with `connectWith: { events }` by an editor, by a contributor on a foreign event (refused), and by a link holder (`uploads/upload-access.test.ts`, `share/uploads.test.ts`, `unit/uploads/share-connect.test.ts`);
  - the event cases of `share/images.test.ts`;
  - the limit: eleven refused and ten pass, for a location and an event save; an upload into a full gallery refused with no file and no row; two uploads at nine at once (one passes); a copy of a source with twelve keeps ten (`event-duplicate.test.ts`); tour stops unlimited;
  - event export columns and order, and the eleventh image not exported (`xlsx-export/`);
  - the trim migration on a scratch database: as in the backlog's G8 list;
  - `unit/dao/allowlist.test.ts` and `unit/schema/field-order.test.ts` follow the new input shape;
  - owner decision 1 is pinned: an event suggestion that carries `images` is refused. Suggestions use `allowlist.ts › suggestionInput`, not `Event.relations`, so this test is expected green; it guards against a later change.
- **Keeps:** the location gallery tests (L-A12, L-A25, L-A36, nested-relations, nested-order); `housekeeping/content-delete-images.test.ts`; the existing duplicate tests; `location-export/export-columns.test.ts` (L-XLS14 builds eleven images through the factory, which stays allowed); C7 and C8 unchanged (the website document changes only in WP3).
- **Test changes expected:** XLS column-position helpers (`xlsx-export/helpers.ts`), an owner-decided layout change; snapshots C1 and `schema.graphql`.
- **Contract impact:** as §1, already decided.
- **Gate tier:** T2: `integration` and `unit`, `verify:types:api-tests`, `verify:schema`, `verify:migrations`, lint.
- **Undo:** `git revert <commit>`. The migration only trims galleries over ten; production has none today (owner's count, 2026-12-06).

### WP2 Admin app and seed (G2, G8 admin part, G3)
- **Kind:** implementing.
- **Changes:**
  - `Events/forms/ModuleForm.tsx`: `FieldImages` after the hero image, on update only. `connectWith={{ events: { connect: { id } } }}`. `EventQueryResult.images`.
  - `Events/forms/ModuleEventValidationSchema.ts`: `images: galleryImagesRule()` in the update schema. Locations keep it in their create schema.
  - `Events/Update.tsx`:
    - `images { id meta status alt credits }` in both query documents, and `fieldImagesParseIncomingImages` in the fill;
    - `galleryData` and `sentImageUpdates` as in `Locations/Update.tsx`, `...galleryData` in the save.
  - `validation/rules.ts › galleryImagesRule()`: `.max(10)` with the existing `validation.array.max` message.
  - `components/forms/FieldImages.tsx`: at ten rows, "Add image" and "add one below" are disabled, with a translated note (de/en).
  - Seed:
    - `Location: many images` goes to 10;
    - new `Event: many images` (10) and `Event: image processing failed` (a gallery image in ERROR);
    - a shared gallery image (`Event: complete` gets one photo that `Location: complete` also uses), for detach-only in share mode;
    - photos reused from the 35 committed ones;
    - `seed/dev/README.md`, `DESIGN.md`, `dev-seed.test.ts`.
- **Owns:**
  - `apps/backend/src/{modules/Events/**, validation/rules.ts, components/forms/FieldImages.tsx, locales/{de,en}/translation.json}`;
  - `packages/api/src/db/seed/dev/**`;
  - `apps/backend/test/browser/{events,uploads,share,locations}/…` (new files or new cases);
  - `e2e/tests/{events,share}/…`;
  - visual baselines that the owner approves.
- **Tests:**
  - browser:
    - event gallery order, remove and empty slot (clones of `locations/images.browser.test.tsx` and `uploads/gallery.browser.test.tsx`);
    - an event gallery upload disables Update (an entry in `uploads/save-during-upload.browser.test.tsx`);
    - a save keeps the gallery ids, and the next save sends no duplicates;
    - share mode sends only changed image texts;
    - the eleventh slot cannot be added, for location and event;
    - the rule unit test.
  - e2e:
    - an editor adds, orders, captions and removes gallery images of an event (`e2e/tests/events/`);
    - a share-mode event journey with a gallery upload, a removal, and a shared image that can only be detached (`e2e/tests/share/share-links.spec.ts`).
- **Keeps:** every existing `events/*` and `locations/*` browser test; `events-dates/*`; `update-schema` tests; AG-UP13 entries; SH-E1 to SH-E5.
- **Visual:** `v2-event-update.png` changes (the empty gallery). Possibly also `lv2-location-update.png` (the note only shows at ten, so probably not). Shots are retaken and go on the review page; nothing is committed before the owner's approval.
- **Contract impact:** none beyond WP1.
- **Gate tier:**
  - T3: all Vitest projects, the `verify:types:*` scripts, `verify:schema`, and the e2e specs of events, locations and share;
  - visual run for the changed shots.
- **Undo:** `git revert <commit>`.

### WP3 Website and contract recording (G4, G5)
- **Kind:** implementing, in `../frontend`, then the fixture in the monorepo.
- **Order:**
  1. The monorepo has committed WP1 and WP2.
  2. Website:
     - `components/modules/event.tsx` selects `images { id status meta alt credits }` and renders `<Images>` after the "more dates" block and before the share icons, as `location.tsx` does;
     - `EventDetail.images` in `types/api.ts`;
     - `Event: many images` and `Event: image processing failed` in `test/fixtures/world/record-set.mjs`;
     - world re-recorded with `node scripts/test/record-world.mjs --allow-commit <WP2 sha>`;
     - tests: a jsdom test of the gallery on the event page (credits as on locations; an ERROR image as the location page handles it), and a page test that the gallery images load.
  3. Website visual run. `event-detail` and `event-detail-en` change (`Event: complete` shows its gallery). The shots go on one review page for both repos, built with the website's tool.
  4. Website commit (after approval). Then `npm run fixtures:frontend:record` in the monorepo; C8 green; `planned-contract-changes.md` moves the entry to "Done". Monorepo commit.
- **Owns:**
  - website: `components/modules/event.tsx`, `types/api.ts`, `test/fixtures/world/**`, `test/events/…`, `test/browser/…` (event specs), visual baselines;
  - monorepo: `packages/api/test/fixtures/frontend/documents.json`, `planning/backlog/planned-contract-changes.md`.
- **Website rule:** one sentence in `../frontend/docs/rules/site.md`: the event page shows the gallery as the location page does (default D-a).
- **Gate tier:**
  - website: `npm run verify:step`, plus `scripts/test/check-fixtures.mjs --strict` (part of its gate);
  - monorepo: the `contract` project.
- **Undo:** revert both commits together.

### Verification (runbook §4 step 8)
- Monorepo: `CM_TEST_RUN_ID=gallery-final npm run verify:step` (T4), the ledger, `check-bugs --final`, `security-view --check`, lint, `fallow:dead-code` delta, `verify:migrations`, the visual run.
- Website: `npm run verify:step` and `npm run test:visual`.
- Then the handover.

## 5. Harness changes and seams
| File | Change | Why | Smoke that proves it |
|---|---|---|---|
| `packages/api/test/support/factories.ts` | the event factory takes `images` (a count, as the location factory does) | the event gallery, limit, export and trim tests need events with galleries | a WP1 test: an event built with `images: 3` reads back three gallery images in order |

No production seams.

## 6. Owner questions
In `work/gallery-questions.md`; the file wins.

| # | Question | Recommendation |
|---|---|---|
| Q1 | Reuse form-refill's final gate as the monorepo baseline? | yes, run the visual and website baselines fresh |

Defaults by analogy are listed in the question file (D-a to D-f).

## 7. Orchestration
- **Order:** WP0 → WP1 (design note, then worker) → WP2 → WP3 → verification. Strictly in sequence: WP2 needs WP1's schema, and WP3 needs WP2's seed.
- **Run alone:** every gate, the e2e and visual runs, and the world recording.
- **Agents:**
  - `design-note` for WP1, from a Sonnet code map (the three maps of 2026-12-12 are in this session);
  - one `worker` per step, one `reviewer` per step;
  - `runner` for runs and shots.
- **At most** one working agent at a time.

## 8. Definition of done
- [ ] WP1 to WP3 committed (WP3 in both repos), each with its decisions
- [ ] monorepo `verify:step` RESULT OK, 0 regressions; website `verify:step` RESULT OK
- [ ] `check-bugs --final`, `security-view --check`, `fallow:dead-code` with no new findings
- [ ] every changed shot owner-approved (both repos)
- [ ] the rule texts are in `docs/rules/` (both repos); the contract entry is under "Done"
- [ ] `plan-event-gallery.md` deleted at close (its content is done); the backlog's other pointer, `plan-event-embed.md`, no longer says "together with the gallery"
- [ ] handover from `docs/templates/handover.md`, with deploy notes: the API and website deploy together, plus the count query before the deploy

### WP4 Website: no credit line without a picture (added 2026-12-12, D11)
- **Kind:** implementing, in `../frontend`.
- **Change:** `components/ui/Images` shows an image's credit only while its picture is shown (status READY, or READY after the status poll); an image in ERROR or still processing shows no credit. Used by the location, event and tour stop pages.
- **Tests:** jsdom: an ERROR image with credits shows no "©" line; a processing image shows its credit once the poll answers READY; a READY image keeps its credit. The existing ERROR test of the event gallery changes its assertion (owner-decided).
- **Rule:** `../frontend/docs/rules/site.md`.
- **Gate:** website `verify:step`; visual run (shots with an ERROR or processing gallery image may change, owner approval).

### WP5 API: public reads leave out failed images (added 2026-12-13, D12)
- **Kind:** implementing. **Change:** every public read (no login, or the public view of a reader) of a gallery or a hero or single image leaves out images with status ERROR, TRASHED or DELETED; a left-out hero reads as null. Admin and share reads unchanged. **Tests:** per module (location, event, tour, tour stop, page, lists and cards, quick search if it carries images): public read leaves them out, admin read keeps them; a processing image stays. **Contract:** no schema change; note in `planned-contract-changes.md` Done; `documents.json` unchanged unless the website's documents change. **Rules:** `docs/rules/content.md` or `uploads.md`. **Gate:** T2 (unit, integration, contract, types, lint).

### WP6 Website: no box and no credit for an image that is not ready (added 2026-12-13, D12)
- **Kind:** implementing, in `../frontend`. **Change:** galleries skip a not-ready image's box; hero and single images draw no credit without their picture (the `caption` of `ApiImage`). **Tests:** jsdom per page kind. **World:** re-recorded from the WP5 commit if the API answers change for recorded records. **Rule:** `site.md`. **Gate:** website `verify:step`, visual run.

### WP7 API: the public `images` query (added 2026-12-13, D13)
- **Kind:** implementing (closes KB-ZX9NPC / SEC-S2KCWV for `images`). **Change:** `schema/image.ts` `images` (and its dao) restrict a visitor to images used by a published record and not failed or deleted; logged-in readers unchanged. **Tests:** the `[BUG]` test turns normal; visitor, `user`, contributor, editor, link holder; the website's `imageStatus` poll keeps working. **Gate:** T2.
