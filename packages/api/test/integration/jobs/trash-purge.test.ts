/**
 * Daily clean-up `cronDbClearItems` (one run called directly): it trashes events whose
 * last date has passed and purges trashed content. Intended rule (owner decision): trashed
 * content is purged after 90 days, and the code and its log messages agree.
 *
 * The clock is frozen at the real "now": Prisma's `@updatedAt` is set to "now" on every
 * write, so the trash age is written into the DB directly (`updatedAt`), not waited for.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { PublishStatus } from "@culturemap/core";
import { getBaseline, getFactories, sql, testDb } from "../../support/db";
import { apiModule } from "../../support/interleave";
import { ago, berlin, days, toBerlinDay, useClock } from "../../support/time";

const clearItems = async () =>
  (
    await apiModule<typeof import("../../../src/cron-jobs/cronDbClearItems")>(
      "cron-jobs/cronDbClearItems"
    )
  ).cronDbClearItems();

type Kind = "Event" | "Page" | "Location" | "Tour";

const setUpdatedAt = (table: Kind, id: number, at: Date) =>
  sql(`UPDATE "${table}" SET "updatedAt" = $1 WHERE id = $2`, [at, id]);

/** One TRASHED row per content type, trashed `age` ms ago. Events have a future last date. */
async function trashedContent(age: number) {
  const f = getFactories();
  const ownerId = getBaseline().users.editor.id;
  const event = await f.event({
    status: PublishStatus.TRASHED,
    dates: [{ day: "2099-05-01" }],
  } as any);
  const location = await f.location({ status: PublishStatus.TRASHED });
  const page = await testDb().page.create({
    data: {
      title_de: "Seite",
      title_en: "Page",
      slug_de: `seite-${age}`,
      slug_en: `page-${age}`,
      status: PublishStatus.TRASHED,
      ownerId,
    },
  });
  const tour = await testDb().tour.create({
    data: {
      title_de: "Tour",
      title_en: "Tour",
      slug_de: `tour-${age}`,
      slug_en: `tour-${age}-en`,
      path: {},
      status: PublishStatus.TRASHED,
      ownerId,
    },
  });
  const at = ago(age);
  await setUpdatedAt("Event", event.id, at);
  await setUpdatedAt("Location", location.id, at);
  await setUpdatedAt("Page", page.id, at);
  await setUpdatedAt("Tour", tour.id, at);
  return {
    Event: event.id,
    Location: location.id,
    Page: page.id,
    Tour: tour.id,
  };
}

const exists = async (ids: Record<Kind, number>) => ({
  Event: !!(await testDb().event.findUnique({ where: { id: ids.Event } })),
  Location: !!(await testDb().location.findUnique({
    where: { id: ids.Location },
  })),
  Page: !!(await testDb().page.findUnique({ where: { id: ids.Page } })),
  Tour: !!(await testDb().tour.findUnique({ where: { id: ids.Tour } })),
});

describe("trash purge", () => {
  beforeEach(() => {
    useClock(new Date());
  });

  it("[BUG] D3 content trashed 8 days ago still exists after a purge run (purge after 90 days)", async () => {
    const ids = await trashedContent(days(8));
    await clearItems();
    expect(await exists(ids)).toEqual({
      Event: true,
      Location: true,
      Page: true,
      Tour: true,
    });
  });

  it("[BUG] D3 an expired event trashed today is kept although its last date was 8 days ago", async () => {
    const day = toBerlinDay(ago(days(8)));
    const ev = await getFactories().event({
      title: "Expired",
      status: PublishStatus.TRASHED,
      dates: [{ day }],
    } as any);
    const row = await testDb().event.findUnique({ where: { id: ev.id } });
    if (row?.lastEventDate?.getTime() !== berlin(day).getTime())
      throw new Error("setup: lastEventDate not set by the factory");

    await clearItems();

    expect(
      await testDb().event.findUnique({ where: { id: ev.id } })
    ).not.toBeNull();
  });

  it("content trashed 91 days ago is purged", async () => {
    const ids = await trashedContent(days(91));
    await clearItems();
    expect(await exists(ids)).toEqual({
      Event: false,
      Location: false,
      Page: false,
      Tour: false,
    });
  });

  it("content that is not trashed is never purged, however old", async () => {
    const f = getFactories();
    const ev = await f.event({
      status: PublishStatus.PUBLISHED,
      dates: [{ day: "2099-05-01" }],
    } as any);
    const loc = await f.location({ status: PublishStatus.DRAFT });
    await setUpdatedAt("Event", ev.id, ago(days(400)));
    await setUpdatedAt("Location", loc.id, ago(days(400)));

    await clearItems();

    expect(
      await testDb().event.findUnique({ where: { id: ev.id } })
    ).not.toBeNull();
    expect(
      await testDb().location.findUnique({ where: { id: loc.id } })
    ).not.toBeNull();
  });
});

describe("expired events are trashed", () => {
  it("an event whose last date was yesterday is trashed; one whose last date is today is not", async () => {
    const now = berlin(`${toBerlinDay(new Date())} 05:00`); // after the 04:00 cron time
    useClock(now);
    const f = getFactories();
    const yesterday = await f.event({
      title: "Yesterday",
      dates: [{ day: toBerlinDay(ago(days(1))) }],
    } as any);
    const today = await f.event({
      title: "Today",
      dates: [{ day: toBerlinDay(now) }],
    } as any);

    await clearItems();

    expect(
      (await testDb().event.findUnique({ where: { id: yesterday.id } }))?.status
    ).toBe(PublishStatus.TRASHED);
    expect(
      (await testDb().event.findUnique({ where: { id: today.id } }))?.status
    ).toBe(PublishStatus.PUBLISHED);
  });
});
