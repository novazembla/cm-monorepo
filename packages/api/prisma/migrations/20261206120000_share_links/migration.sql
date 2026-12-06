-- Edit links for one location or one event, and the sessions of their holders. A link stores only the
-- hash of its token. Deleting the record, the creator or the link deletes what hangs on it. The check
-- keeps a link to exactly one record; Prisma does not model it, so it lives only here.

-- CreateTable
CREATE TABLE "ShareLink" (
    "id" SERIAL NOT NULL,
    "tokenHash" CHAR(64) NOT NULL,
    "locationId" INTEGER,
    "eventId" INTEGER,
    "createdById" INTEGER NOT NULL,
    "note" VARCHAR(200) NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "lastUsedAt" TIMESTAMP(3),
    "lastSavedAt" TIMESTAMP(3),

    CONSTRAINT "ShareLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShareSession" (
    "id" SERIAL NOT NULL,
    "shareLinkId" INTEGER NOT NULL,
    "refreshHash" CHAR(64) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShareSession_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ShareLink_tokenHash_key" ON "ShareLink"("tokenHash");

-- CreateIndex
CREATE INDEX "indexShareLinkLocationId" ON "ShareLink"("locationId");

-- CreateIndex
CREATE INDEX "indexShareLinkEventId" ON "ShareLink"("eventId");

-- CreateIndex
CREATE INDEX "indexShareLinkCreatedById" ON "ShareLink"("createdById");

-- CreateIndex
CREATE UNIQUE INDEX "ShareSession_refreshHash_key" ON "ShareSession"("refreshHash");

-- CreateIndex
CREATE INDEX "indexShareSessionLinkId" ON "ShareSession"("shareLinkId");

-- AddForeignKey
ALTER TABLE "ShareLink" ADD CONSTRAINT "ShareLink_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShareLink" ADD CONSTRAINT "ShareLink_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShareLink" ADD CONSTRAINT "ShareLink_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShareSession" ADD CONSTRAINT "ShareSession_shareLinkId_fkey" FOREIGN KEY ("shareLinkId") REFERENCES "ShareLink"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Exactly one record per link
ALTER TABLE "ShareLink" ADD CONSTRAINT "ShareLink_one_record" CHECK (("locationId" IS NULL) <> ("eventId" IS NULL));
