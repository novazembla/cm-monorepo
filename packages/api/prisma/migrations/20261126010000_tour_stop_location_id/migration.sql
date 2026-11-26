-- The column of a tour stop's location was spelt "loactionId". It is renamed in place, with its
-- foreign key: the stored values stay, and the column is NOT NULL already, so there is nothing to
-- clean up first.

-- AlterTable
ALTER TABLE "TourStop" RENAME COLUMN "loactionId" TO "locationId";

-- RenameForeignKey
ALTER TABLE "TourStop" RENAME CONSTRAINT "TourStop_loactionId_fkey" TO "TourStop_locationId_fkey";
