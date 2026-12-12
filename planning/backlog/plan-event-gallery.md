# Plan: more images for events (event gallery)

Status: **owner decisions taken (§5), not scheduled.** Written 2026-12-06 from a change request. Nothing has been changed yet. Contract change: runs as a joint round with the website (`../frontend`), with one orchestrating session for both repos and, recommended, together with `plan-event-embed.md` (both change the event form, the event schema and the website's event pages). Its entry in `planned-contract-changes.md` is listed under "Open".

Re-checked 2026-12-12 against `staging`: every "missing" row in §2 is still missing. Since the plan was written:
- **Start after round `form-refill`.** That round rewrites `Events/Update.tsx` and moves the event form to a shared fill-once hook (`apps/backend/src/hooks/useFillFormOnce.ts`). G2 builds on that hook. Its lesson applies to the gallery: after a save the form must keep the images it shows, and images the save attached need their saved ids back, or the next save sends them again.
- **Preview during an upload** (round `share-access`): Preview and Update are disabled while an image upload runs. G2 checks that a gallery upload on the event form counts too, as on the location form.

## 1. Why

Change request (German, as received): "Möglichkeit weitere Bilddateien bei Veranstaltungen hinzuzufügen, so wie bei Kartenpunkten, Bsp: Museum Lichtenberg. Gilt das auch für Veranstaltungsvorschläge?"

Events should get a gallery like locations have: more images after the hero image, with alt text, credits, crop and order, edited in the admin app and shown on the website's event page. The work is mostly cloning the location gallery into the event paths.

## 2. What exists already

| Part | Today | Where |
|---|---|---|
| Database | `Event.images` / `Image.events` exist, join table `_EventToImage` is in the migrations | `packages/api/prisma/schema.prisma` |
| Delete and purge | an event's gallery images are marked DELETED with it (`contentImages: { gallery: true }`) | `dao/event.ts`, `dao/model.ts` |
| Duplicate | `eventDuplicate` copies the gallery as links to the same image rows, and leaves out images the caller may not update. The rule already says so. | `dao/event.ts › daoEventLinkableForCopy`, `daoEventLinkGallery`; `docs/rules/content.md` |
| Seed | `Event: complete` already gets three gallery photos (`galleryPhotos`) | `packages/api/src/db/seed/dev/events.ts` |
| GraphQL read | **missing**: `Event` has no `images` field | `schema/event.ts` |
| GraphQL write | **missing**: `EventUpsertInput` has no `images`, and `allowlist.Event.relations` has only `heroImage` | `schema/event.ts`, `dao/allowlist.ts` |
| Upload | **missing**: `connectWith` cannot name `events` | `routes/image.ts › IMAGE_RELATIONS` |
| Admin app | **missing**: the event form has the hero image only | `apps/backend/src/modules/Events/` |
| Share mode | **missing**: a link holder edits the event's hero image only. Round `share-access` recorded "no new relation" for event galleries; this plan changes that. | `apps/backend/src/modules/Events/Update.tsx`, `apps/backend/src/share/` |
| Website | **missing**: `event.tsx` shows the hero image only; `location.tsx` shows `<Images>` | `../frontend/components/modules/` |

The location gallery is the model for every step: `schema/location.ts`, `dao/location.ts` (read include with `galleryOrderBy`), `allowlist.ts › gallery()`, `Locations/forms/ModuleForm.tsx` (`FieldImages`), `ModuleLocationValidationSchema.ts › galleryImagesRule()`, `Locations/Update.tsx` (`fieldImagesParseIncomingImages`, the share `galleryData` / `sentImageUpdates` handling), `apps/backend/src/share/shareImageChanges.ts`.

## 3. Steps

**G1 – API.**
- `schema/event.ts`: `images: [Image]` on `Event` (and `EventShape`), `images: JSON` on `EventUpsertInput`.
- `dao/event.ts`: read include when `images` is selected, ordered by `galleryOrderBy`, as in `dao/location.ts`.
- `dao/allowlist.ts`: `images: gallery()` in `Event.relations`, so connect, set and disconnect by id and the text and order changes of linked images go through the same checks as on locations. A contributor still cannot link another user's image.
- `routes/image.ts › IMAGE_RELATIONS`: add `events`, so an upload can go straight into an event's gallery.
- Share links: `dao/shareLink.ts` and `services/serviceShareLink.ts` already read `images` of the shared record. Check that the event record is read with its gallery too. A link holder then gets the location rules: they may detach any attached image and edit only images that nothing else uses.
- Regenerate `packages/api/graphql/schema.graphql`.
- Tests (red first):
  - The event read answers the gallery in order.
  - An event update connects, sets, disconnects and reorders images.
  - A contributor linking a foreign image is refused.
  - An upload with `connectWith: { events: … }` works.
  - The housekeeping delete test covers an event gallery.
  - `event-duplicate.test.ts` checks the gallery through the API read.
  - Event cases in `share/images.test.ts` and `share/uploads.test.ts`.
  - The contract test C1 still passes on the old `documents.json`, because the change is additive.

**G2 – Admin app.**
- `Events/forms/ModuleForm.tsx`: a `FieldImages` field below the hero image.
- `ModuleEventValidationSchema.ts`: `images: galleryImagesRule()`.
- `Events/Update.tsx`: `images { … }` in both documents, `fieldImagesParseIncomingImages`, the gallery in the save, and the share-mode gallery diff (`galleryData`, `sentImageUpdates`) as in `Locations/Update.tsx`.
- Edit screen only, as for locations (`Locations/Create.tsx` has no gallery).
- Tests: e2e for an editor adding, ordering, captioning and removing gallery images of an event; a share-mode event journey with a gallery upload, a removal, and an image used elsewhere that can only be detached.

**G3 – Seed.** `Event: complete` keeps its three photos. New event cases, mirroring the location ones:
- `Event: many images` (10 gallery images, the limit of G8; ordering).
- A gallery image in ERROR, as `image processing failed` does for locations.
- A gallery image that another record also uses (share mode: detach only).

The 37 committed photos are enough if they are reused. New photos would need `scripts/seed/fetch-images.mjs`, which uses the network and is run by hand by the owner. Update `dev-seed.test.ts`, `seed/dev/README.md` (case list) and `DESIGN.md`.

**G4 – Website (`../frontend`), in the same round: one orchestrating session plans, gates and commits both repos (owner, 2026-12-12).**
- `components/modules/event.tsx`: select `images { … }` like `location.tsx` does, and render `<Images>` below the event text.
- The website's e2e covers an event with a gallery (the seed's `Event: many images`).

**G5 – Contract recording**, in this order:
1. The monorepo commits G1 to G3.
2. The website re-records its world from that commit (`record-world.mjs --allow-commit <sha>`) and commits G4.
3. `packages/api/test/fixtures/frontend/documents.json` is re-recorded from that website commit (`npm run fixtures:frontend:record`).
4. C1/C7 green.
5. The API and the website are deployed together.

Move the entry in `planned-contract-changes.md` to "Done".

**G6 – Docs.**
- `docs/rules/uploads.md`: a link holder's `connectWith` may also name the gallery of an event, not only its hero image.
- `docs/rules/permissions.md`: check the share section; it already says "images attached to the record".
- `docs/rules/contract.md`: galleries are already ordered by order number, so no change is expected.
- `docs/rules/import-export-jobs.md`: the event export carries the gallery columns (G7).
- `docs/rules/content.md`: a location or event gallery holds at most ten images (G8).
- `docs/rules/uploads.md`: an upload into a full gallery is refused (G8).

Rule changes are owner decisions and are edited in the same commit as the code.

**G7 – Event export (owner decision 2).** `scripts/processEventDataExportFile.ts` gets the gallery columns of the location export (`processLocationDataExportFile.ts`):
- Ten columns after "Featured image" / "Poster Bild": "Further images (1)" to "(10)" / "Bilder (1)" to "(10)", each the gallery image's `originalFileUrl` in gallery order.
- The export query includes `images` ordered by `galleryOrderBy`.
- A gallery of more than ten images exports its first ten, as for locations.
- The event CSV import does not read these columns (out of scope).
- Tests: export columns and order for an event with a gallery, and an event with more than ten images.

**G8 – At most ten gallery images on locations and events (owner, 2026-12-06).** The limit is checked in the API; the admin app only helps the user stay under it. Lands with G1 and G2. Ten matches the ten gallery columns of the location export and the event export (G7).
- **API, writes:** a location or event save is refused with `BAD_USER_INPUT` on `images` when the gallery afterwards holds more than ten images. The check counts the gallery as the save leaves it (`connect`, `set`, `disconnect` together). The limit belongs to the Location and Event relation rules in `dao/allowlist.ts` (or a check in `dao/link.ts` after the link rules), not to the shared `gallery()` rule, so tour stops stay as they are. A gallery already over the limit is trimmed once by a migration (decision 5), so the check never meets one.
- **API, uploads:** `routes/image.ts` refuses an upload whose `connectWith` names the gallery of a location or event that already holds ten images, with 400, and nothing is stored. The count and the link run in one transaction with the record row locked (`SELECT … FOR UPDATE`, as `daoEventLoadForCopy` does), so two uploads at the same moment cannot make eleven.
- **API, duplicate:** a copy takes at most the first ten gallery images in gallery order. This matters only for a source already over the limit.
- **Share mode:** the same limit applies to link holders; there is no separate rule.
- **Admin app:** `validation/rules.ts › galleryImagesRule()` gets `.max(10)` with a translated message (de/en). `FieldImages` hides or disables the upload at ten images and says why. Both the location and the event form use it.
- **Seed:** `Location: many images` goes from 12 to 10 images (`seed/dev/index.ts`, case `manyImages`). Its README and DESIGN lines say "12", and `dev-seed.test.ts` changes with it. The website's world lists this case (`../frontend/test/fixtures/world/record-set.mjs`), so its recording changes with the re-record in G5.
- **Tests (red first):**
  - A location save and an event save with eleven images are refused, and ten pass.
  - An upload into a full gallery is refused and leaves no file or row.
  - Two uploads at nine images at the same time: one passes, one is refused.
  - A copy of a source with more than ten images keeps ten.
  - The trim migration: a location and an event with twelve gallery images keep their first ten in gallery order; an image they no longer use is marked DELETED unless another record, tour stop or profile uses it; galleries of ten or fewer and tour stop galleries are untouched.
  - The admin form refuses an eleventh image (unit test of the rule, e2e of the hidden upload).
- **Trim (decision 5):** a Prisma migration keeps the first ten images of every location and event gallery, in gallery order (`orderNumber`, then `id`, as `dao/order.ts › galleryOrderBy`), and removes the other links from `_ImageToLocation` and `_EventToImage`. A removed image that nothing else uses (no other gallery, hero image or profile) is marked DELETED in the same migration, so housekeeping removes its file, as a record delete does. With no gallery over ten, the migration changes nothing.
- **Before deploy (optional):** the owner's count on 2026-12-06 found at most 7. To see whether the trim will touch anything, run the count query below again shortly before the deploy.

```sql
SELECT 'Location' AS model, "B" AS record_id, count(*) AS images
  FROM "_ImageToLocation" GROUP BY "B" HAVING count(*) > 10
UNION ALL
SELECT 'Event', "A", count(*)
  FROM "_EventToImage" GROUP BY "A" HAVING count(*) > 10
ORDER BY images DESC;
```

## 4. Out of scope

- Galleries in event suggestions (owner decision 1). Event and location suggestions keep the hero image only.
- A gallery on the event create screen (locations have none either).
- Gallery images in the event CSV import.

## 5. Owner decisions (2026-12-06)

1. **Suggestions ("Gilt das auch für Veranstaltungsvorschläge?"): no.** Event suggestions keep the hero image only, like location suggestions. `EventSuggestionInput` stays as it is.
2. **Event export: yes**, with gallery columns as in the location export (G7).
3. **Limit: the same as locations, and at most ten for both** (owner, 2026-12-06, replaces "no limit as on locations"). Location and event galleries hold at most ten images (G8). Tour stop galleries keep no limit.
4. **Share mode: yes.** A link holder edits the event gallery with the same rules as on a location (G1, G2).
5. **Galleries already over ten: trim them to ten** (owner, 2026-12-06). The owner's count in production on 2026-12-06 found at most 7 images in a gallery, so today nothing is trimmed. The migration of G8 stays as a safety net for a gallery that grows past ten before the deploy, and does it once; afterwards the limit holds for every record.
