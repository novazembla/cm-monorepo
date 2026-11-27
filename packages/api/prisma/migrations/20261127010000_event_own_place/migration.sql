-- The own place of an event: a switch, a point on the map and the place terms. Existing events
-- keep working: they have no own place, no point and no place terms.

-- AlterTable
ALTER TABLE "Event" ADD COLUMN     "hasOwnPlace" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "lat" DOUBLE PRECISION,
ADD COLUMN     "lng" DOUBLE PRECISION;

-- CreateTable
CREATE TABLE "_eventPlaceTerms" (
    "A" INTEGER NOT NULL,
    "B" INTEGER NOT NULL,

    CONSTRAINT "_eventPlaceTerms_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE INDEX "_eventPlaceTerms_B_index" ON "_eventPlaceTerms"("B");

-- AddForeignKey
ALTER TABLE "_eventPlaceTerms" ADD CONSTRAINT "_eventPlaceTerms_A_fkey" FOREIGN KEY ("A") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_eventPlaceTerms" ADD CONSTRAINT "_eventPlaceTerms_B_fkey" FOREIGN KEY ("B") REFERENCES "Term"("id") ON DELETE CASCADE ON UPDATE CASCADE;
