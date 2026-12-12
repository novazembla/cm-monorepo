# Decisions: round `gallery`

The product decisions come from `planning/backlog/plan-event-gallery.md` §5 (owner, 2026-12-06 and 2026-12-12). The entries below are the owner's answers to the round's questions (2026-12-12).

- **D1 Baseline:** the monorepo reuses form-refill's final gate (`verify:step` RESULT OK, 5187 passed, 0 regressions; the code since is docs only). The admin visual run and the website's `verify:step` and visual run are run fresh in WP0.
- **D2 Website placement (D-a):** the event page shows the gallery below the event text and the more-dates list, above the share icons, with the location page's component and credits ("© …"). `site.md` gets one sentence.
- **D3 Admin form (D-b):** the event gallery sits below the hero image, on the edit screen only, with the location gallery's controls. At ten images "Add image" and "add one below" are disabled for locations and events, with the note "At most 10 images" / "Höchstens 10 Bilder". The save check uses the existing max message.
- **D4 API messages (D-c):** a refused save answers `BAD_USER_INPUT` on `images` with "A gallery holds at most 10 images."; a refused upload answers 400 with the same text.
- **D5 Export (D-d):** ten columns "Further images (1)" … "(10)" / "Bilder (1)" … "(10)" are appended after "Featured image" / "Poster Bild".
- **D6 Seed (D-e):** `Location: many images` 12 → 10; new `Event: many images` (10) and `Event: image processing failed` (one gallery image in ERROR); one of `Event: complete`'s gallery photos is also used by `Location: complete`; committed photos only. The website re-records its world with the new events, and the monorepo re-records the website's documents (WP3).
- **D7 Screenshots (D-f):** admin `v2-event-update`, website `event-detail` and `event-detail-en` change; the owner approves them on one review page before they are committed.
- **D8 No deploy list (Q2, 2026-12-12):** `planning/backlog/todo-on-deploy.md` stays deleted and is not replaced; the READMEs no longer point to it. This round's deploy notes go into the handover only.
- **D9 Event gallery in German only (Q3, 2026-12-12):** the event gallery shows and requires alt text and credits in German only, like the rest of the event form; a save leaves stored English texts untouched. Location and tour stop galleries keep both languages.
- **Bug found in review:** KB-CV53DD (an image's gallery position is stored on the image, so galleries that share an image share its order); recorded, not fixed in this round.
- **D10 Visual baselines (Q4, 2026-12-12):** all 14 retaken shots approved (admin 3, website 11).
- **D11 No credit without a picture (Q5, 2026-12-12):** a gallery image that is not shown (failed processing, or not ready yet) shows no credit line; the credit appears when the picture does. Done in this round as WP4 (website).
