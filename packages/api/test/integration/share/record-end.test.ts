/**
 * A link ends with its record: when the record is trashed through a save, trashed in bulk by the daily
 * job, deleted, or purged. The ended link and its sessions refuse at the next request. Restoring the
 * record does not bring the link back, and publishing it does not end an open one.
 *
 * Targets:
 * - packages/api/src/dao/location.ts › afterWrite
 * - packages/api/src/dao/event.ts › afterWrite
 * - packages/api/src/dao/housekeeping.ts › daoEventTrashExpired
 * - packages/api/src/dao/shareLink.ts › daoShareLinksEndForRecord, daoShareLinksEndForEndedRecords
 * - prisma ShareLink onDelete cascade (locationDelete, eventDelete, the purge)
 */
import { describe, expect, it } from "vitest";
import { getFactories, sql, testDb } from "../../support/db";
import { startTestApi } from "../../support/api";
import { PublishStatus } from "../../support/factories";
import { apiModule } from "../../support/interleave";
import {
  createShareLink,
  shareLogin,
  shareLoginRaw,
} from "../../support/share";
import { addDays, ago, days, toBerlinDay } from "../../support/time";
import { eventUpdateMutationGQL, updatePayload } from "../events/documents";
import { formStateOf } from "../events/helpers";

const LOCATION_UPDATE =
  "mutation ($id: Int!, $data: LocationUpsertInput!) { locationUpdate(id: $id, data: $data) { id status } }";
const READ = "query ($id: Int!) { location(id: $id) { id } }";

const clearItems = async () =>
  (
    await apiModule<typeof import("../../../src/cron-jobs/cronDbClearItems")>(
      "cron-jobs/cronDbClearItems"
    )
  ).cronDbClearItems();

const saveLocation = async (
  api: Awaited<ReturnType<typeof startTestApi>>,
  id: number,
  status: number,
  as: {
    as: Awaited<
      ReturnType<Awaited<ReturnType<typeof startTestApi>>["loginAs"]>
    >;
  }
) => {
  const row = await testDb().location.findUniqueOrThrow({ where: { id } });
  return api.gql(
    LOCATION_UPDATE,
    {
      id,
      data: {
        title: { de: row.title_de, en: row.title_en },
        slug: { de: row.slug_de, en: row.slug_en },
        status,
      },
    },
    as
  );
};

const linkRow = (id: number) =>
  testDb().shareLink.findUniqueOrThrow({ where: { id } });

describe("a location that is trashed, restored and published", () => {
  it("ends its links with their sessions when an editor trashes it, and a restore does not bring them back", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const loc = await getFactories().location({
      status: PublishStatus.PUBLISHED,
    });
    const first = await createShareLink("Location", loc.id);
    const second = await createShareLink("Location", loc.id);
    const session = await shareLogin(api, first.token);
    const elsewhere = await getFactories().location({
      status: PublishStatus.PUBLISHED,
    });
    const other = await createShareLink("Location", elsewhere.id);

    expect(
      (await saveLocation(api, loc.id, PublishStatus.TRASHED, { as: editor }))
        .errors
    ).toBeUndefined();

    for (const link of [first, second]) {
      expect((await linkRow(link.id)).revokedAt).not.toBeNull();
      expect(
        await testDb().shareSession.count({ where: { shareLinkId: link.id } })
      ).toBe(0);
    }
    expect((await linkRow(other.id)).revokedAt).toBeNull();
    const read = await api.gql(
      READ,
      { id: loc.id },
      { token: session.accessToken }
    );
    expect(read.errors?.[0]?.extensions?.code).toBe("UNAUTHENTICATED");

    await saveLocation(api, loc.id, PublishStatus.DRAFT, { as: editor });
    expect(
      (await shareLoginRaw(api, first.token)).res.errors?.[0]?.message
    ).toBe("Invalid share link");
    expect((await linkRow(first.id)).revokedAt).not.toBeNull();
  });

  it("keeps an open link when the record is published again", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const loc = await getFactories().location({ status: PublishStatus.DRAFT });
    const link = await createShareLink("Location", loc.id);
    const session = await shareLogin(api, link.token);

    expect(
      (await saveLocation(api, loc.id, PublishStatus.PUBLISHED, { as: editor }))
        .errors
    ).toBeUndefined();

    expect((await linkRow(link.id)).revokedAt).toBeNull();
    const read = await api.gql(
      READ,
      { id: loc.id },
      { token: session.accessToken }
    );
    expect(read.errors).toBeUndefined();
  });

  it("removes its links and sessions when it is deleted", async () => {
    const api = await startTestApi();
    const admin = await api.loginAs("administrator");
    const loc = await getFactories().location({
      status: PublishStatus.TRASHED,
    });
    const link = await createShareLink("Location", loc.id);

    const res = await api.gql(
      "mutation ($id: Int!) { locationDelete(id: $id) { result } }",
      { id: loc.id },
      { as: admin }
    );

    expect(res.errors).toBeUndefined();
    expect(await testDb().shareLink.count({ where: { id: link.id } })).toBe(0);
  });

  it("removes its links when the daily job purges it after 90 days in the trash", async () => {
    await startTestApi();
    const loc = await getFactories().location({
      status: PublishStatus.TRASHED,
    });
    const link = await createShareLink("Location", loc.id);
    await sql(`UPDATE "Location" SET "updatedAt" = $1 WHERE id = $2`, [
      ago(days(91)),
      loc.id,
    ]);

    await clearItems();

    expect(await testDb().location.count({ where: { id: loc.id } })).toBe(0);
    expect(await testDb().shareLink.count({ where: { id: link.id } })).toBe(0);
  });
});

describe("an event that is trashed, deleted or ends", () => {
  it("ends its links when an editor trashes it", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const ev = await getFactories().event({
      status: PublishStatus.PUBLISHED,
      dates: [{ day: "2030-05-01" }],
    });
    const link = await createShareLink("Event", ev.id);
    const session = await shareLogin(api, link.token);
    const form = await formStateOf(ev.id);

    const res = await api.gql(
      eventUpdateMutationGQL,
      {
        id: ev.id,
        data: updatePayload({ ...form, status: PublishStatus.TRASHED }),
      },
      { as: editor }
    );

    expect(res.errors).toBeUndefined();
    expect((await linkRow(link.id)).revokedAt).not.toBeNull();
    expect(
      await testDb().shareSession.count({ where: { shareLinkId: link.id } })
    ).toBe(0);
    const read = await api.gql(
      "query ($id: Int!) { event(id: $id) { id } }",
      { id: ev.id },
      { token: session.accessToken }
    );
    expect(read.errors?.[0]?.extensions?.code).toBe("UNAUTHENTICATED");
  });

  it("removes its links when it is deleted", async () => {
    const api = await startTestApi();
    const admin = await api.loginAs("administrator");
    const ev = await getFactories().event({ status: PublishStatus.TRASHED });
    const link = await createShareLink("Event", ev.id);

    const res = await api.gql(
      "mutation ($id: Int!) { eventDelete(id: $id) { result } }",
      { id: ev.id },
      { as: admin }
    );

    expect(res.errors).toBeUndefined();
    expect(await testDb().shareLink.count({ where: { id: link.id } })).toBe(0);
  });

  it("ends its links when the daily job trashes it after its last day", async () => {
    const api = await startTestApi();
    const ev = await getFactories().event({
      status: PublishStatus.PUBLISHED,
      dates: [{ day: addDays(toBerlinDay(new Date()), -3) }],
    });
    const link = await createShareLink("Event", ev.id);
    const session = await shareLogin(api, link.token);
    const live = await getFactories().event({
      status: PublishStatus.PUBLISHED,
      dates: [{ day: addDays(toBerlinDay(new Date()), 5) }],
    });
    const liveLink = await createShareLink("Event", live.id);

    await clearItems();

    expect(
      (await testDb().event.findUniqueOrThrow({ where: { id: ev.id } })).status
    ).toBe(PublishStatus.TRASHED);
    expect((await linkRow(link.id)).revokedAt).not.toBeNull();
    expect(
      await testDb().shareSession.count({ where: { shareLinkId: link.id } })
    ).toBe(0);
    expect((await linkRow(liveLink.id)).revokedAt).toBeNull();
    const read = await api.gql(
      "query ($id: Int!) { event(id: $id) { id } }",
      { id: ev.id },
      { token: session.accessToken }
    );
    expect(read.errors?.[0]?.extensions?.code).toBe("UNAUTHENTICATED");
  });
});
