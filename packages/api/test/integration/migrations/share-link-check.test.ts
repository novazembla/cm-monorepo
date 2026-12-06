/**
 * The check that the share-link migration adds by hand (Prisma cannot model it): a link belongs to exactly one
 * record. Run on the migrated test database, which is built with `migrate deploy`, so the constraint is there.
 * The drift check (`migration-drift.test.ts`) does not see it.
 *
 * Targets:
 * - packages/api/prisma/migrations/20261206120000_share_links/migration.sql › ShareLink_one_record
 */
import { describe, expect, it } from "vitest";
import { getBaseline, getFactories, sql, testDb } from "../../support/db";
import { createShareLink } from "../../support/share";

const insert = (
  locationId: number | null,
  eventId: number | null,
  hash: string
) =>
  sql(
    `INSERT INTO "ShareLink" ("tokenHash", "locationId", "eventId", "createdById", "expiresAt")
     VALUES ($1, $2, $3, $4, now() + interval '1 day')`,
    [hash.padEnd(64, "0"), locationId, eventId, getBaseline().users.editor.id]
  );

describe("ShareLink_one_record", () => {
  it("accepts a link to a location and a link to an event", async () => {
    const loc = await getFactories().location();
    const ev = await getFactories().event();

    await insert(loc.id, null, "a");
    await insert(null, ev.id, "b");

    expect(await testDb().shareLink.count()).toBe(2);
  });

  it("refuses a link to a location and an event at once", async () => {
    const loc = await getFactories().location();
    const ev = await getFactories().event();

    await expect(insert(loc.id, ev.id, "c")).rejects.toThrow(
      /ShareLink_one_record/
    );
    expect(await testDb().shareLink.count()).toBe(0);
  });

  it("refuses a link to no record", async () => {
    await expect(insert(null, null, "d")).rejects.toThrow(
      /ShareLink_one_record/
    );
  });

  it("refuses moving a stored link to both records", async () => {
    const loc = await getFactories().location();
    const ev = await getFactories().event();
    const link = await createShareLink("Location", loc.id);

    await expect(
      sql(`UPDATE "ShareLink" SET "eventId" = $1 WHERE id = $2`, [
        ev.id,
        link.id,
      ])
    ).rejects.toThrow(/ShareLink_one_record/);
  });

  it("deleting the record removes the link and its sessions (the foreign keys cascade)", async () => {
    const loc = await getFactories().location();
    const link = await createShareLink("Location", loc.id);
    await testDb().shareSession.create({
      data: {
        shareLinkId: link.id,
        refreshHash: "e".repeat(64),
        expiresAt: link.expiresAt,
      },
    });

    await testDb().location.delete({ where: { id: loc.id } });

    expect(await testDb().shareLink.count()).toBe(0);
    expect(await testDb().shareSession.count()).toBe(0);
  });

  it("the token hash is unique", async () => {
    const loc = await getFactories().location();
    await insert(loc.id, null, "f");

    await expect(insert(loc.id, null, "f")).rejects.toThrow(/tokenHash/);
  });
});
