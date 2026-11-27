-- The full address (the fields of a location's address) and the directions of an event. Both are
-- new and optional: stored events keep working and read as an empty address and no directions.

-- AlterTable
ALTER TABLE "Event" ADD COLUMN     "directions" TEXT,
ADD COLUMN     "fullAddress" JSONB DEFAULT '{}';
