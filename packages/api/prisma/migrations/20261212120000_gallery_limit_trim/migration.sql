-- A location or event gallery holds at most ten images; the API checks it from now on. This keeps the
-- first ten images of every gallery over ten, in gallery order (orderNumber, then id), and lets go of
-- the rest. A removed image that nothing else uses is marked deleted (status 6, ImageStatus.DELETED),
-- as a removal in the admin app does, so the housekeeping removes its files. An image that another
-- gallery (within its first ten), a tour stop, a hero image or a profile still uses keeps its status.
--
-- One statement, so it is all or nothing. The parts of one statement see the same rows, so "still used"
-- is read from the ranked rows (position ten or less), not from the join tables after the delete.
-- Running it again changes nothing.
-- Join tables: "_ImageToLocation" (A = Image, B = Location), "_EventToImage" (A = Event, B = Image),
-- "_ImageToTourStop" (A = Image, B = TourStop).
WITH loc AS (
  SELECT j."A" AS image_id, j."B" AS record_id,
         row_number() OVER (PARTITION BY j."B" ORDER BY i."orderNumber", i."id") AS pos
  FROM "_ImageToLocation" j JOIN "Image" i ON i."id" = j."A"
), evt AS (
  SELECT j."B" AS image_id, j."A" AS record_id,
         row_number() OVER (PARTITION BY j."A" ORDER BY i."orderNumber", i."id") AS pos
  FROM "_EventToImage" j JOIN "Image" i ON i."id" = j."B"
), cut_loc AS (
  DELETE FROM "_ImageToLocation" j USING loc
  WHERE j."A" = loc.image_id AND j."B" = loc.record_id AND loc.pos > 10
  RETURNING j."A" AS image_id
), cut_evt AS (
  DELETE FROM "_EventToImage" j USING evt
  WHERE j."B" = evt.image_id AND j."A" = evt.record_id AND evt.pos > 10
  RETURNING j."B" AS image_id
)
UPDATE "Image" i SET "status" = 6
WHERE i."id" IN (SELECT image_id FROM cut_loc UNION SELECT image_id FROM cut_evt)
  AND NOT EXISTS (SELECT 1 FROM loc WHERE loc.image_id = i."id" AND loc.pos <= 10)
  AND NOT EXISTS (SELECT 1 FROM evt WHERE evt.image_id = i."id" AND evt.pos <= 10)
  AND NOT EXISTS (SELECT 1 FROM "_ImageToTourStop" t WHERE t."A" = i."id")
  AND NOT EXISTS (SELECT 1 FROM "Event" WHERE "heroImageId" = i."id")
  AND NOT EXISTS (SELECT 1 FROM "Location" WHERE "heroImageId" = i."id")
  AND NOT EXISTS (SELECT 1 FROM "Tour" WHERE "heroImageId" = i."id")
  AND NOT EXISTS (SELECT 1 FROM "TourStop" WHERE "heroImageId" = i."id")
  AND NOT EXISTS (SELECT 1 FROM "Page" WHERE "heroImageId" = i."id")
  AND NOT EXISTS (SELECT 1 FROM "User" WHERE "profileImageId" = i."id");
