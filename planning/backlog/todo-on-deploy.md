# To do on the next deploy (production)

Status: open. Collected from the `gallery` round. Tick each line on the server; delete this file once the deploy is done and checked.

The general deploy steps are in the root `README.md` (section "Deploy notes for the owner") and `apps/api/README.md`. This list holds only what is new or one-off for this release.

## What this release changes

- **Gallery limit (round `gallery`):** a location or event gallery holds at most ten images. The migration `20261212120000_gallery_limit_trim` keeps the first ten images of every gallery that holds more (in gallery order: order number, then id) and lets go of the rest. An image let go that nothing else uses (another gallery, a tour stop, a hero or profile image) is marked deleted, and the housekeeping job removes its files. It is one statement and changes nothing when run again.

## Before the deploy

- Optional: list the galleries the migration will trim, so their editors can be told:
  `SELECT "B" AS location_id, count(*) FROM "_ImageToLocation" GROUP BY "B" HAVING count(*) > 10;` and `SELECT "A" AS event_id, count(*) FROM "_EventToImage" GROUP BY "A" HAVING count(*) > 10;`
