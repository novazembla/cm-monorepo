-- Prisma 6 names the pair of columns of every implicit many-to-many table as its primary key instead of a unique index.

-- AlterTable
ALTER TABLE "_EventToImage" ADD CONSTRAINT "_EventToImage_AB_pkey" PRIMARY KEY ("A", "B");

-- DropIndex
DROP INDEX "_EventToImage_AB_unique";

-- AlterTable
ALTER TABLE "_EventToLocation" ADD CONSTRAINT "_EventToLocation_AB_pkey" PRIMARY KEY ("A", "B");

-- DropIndex
DROP INDEX "_EventToLocation_AB_unique";

-- AlterTable
ALTER TABLE "_EventToTerm" ADD CONSTRAINT "_EventToTerm_AB_pkey" PRIMARY KEY ("A", "B");

-- DropIndex
DROP INDEX "_EventToTerm_AB_unique";

-- AlterTable
ALTER TABLE "_ImageToLocation" ADD CONSTRAINT "_ImageToLocation_AB_pkey" PRIMARY KEY ("A", "B");

-- DropIndex
DROP INDEX "_ImageToLocation_AB_unique";

-- AlterTable
ALTER TABLE "_ImageToTourStop" ADD CONSTRAINT "_ImageToTourStop_AB_pkey" PRIMARY KEY ("A", "B");

-- DropIndex
DROP INDEX "_ImageToTourStop_AB_unique";

-- AlterTable
ALTER TABLE "_ModuleToTaxonomy" ADD CONSTRAINT "_ModuleToTaxonomy_AB_pkey" PRIMARY KEY ("A", "B");

-- DropIndex
DROP INDEX "_ModuleToTaxonomy_AB_unique";

-- AlterTable
ALTER TABLE "_eventPrimaryTerms" ADD CONSTRAINT "_eventPrimaryTerms_AB_pkey" PRIMARY KEY ("A", "B");

-- DropIndex
DROP INDEX "_eventPrimaryTerms_AB_unique";

-- AlterTable
ALTER TABLE "_locationPrimaryTerms" ADD CONSTRAINT "_locationPrimaryTerms_AB_pkey" PRIMARY KEY ("A", "B");

-- DropIndex
DROP INDEX "_locationPrimaryTerms_AB_unique";

-- AlterTable
ALTER TABLE "_locationTerms" ADD CONSTRAINT "_locationTerms_AB_pkey" PRIMARY KEY ("A", "B");

-- DropIndex
DROP INDEX "_locationTerms_AB_unique";

