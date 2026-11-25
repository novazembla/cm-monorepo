/**
 * Daily clean-up `cronDbClearItems` (one run called directly): trashing of expired events,
 * the trash purge and the homepage highlights clean-up. Gaps next to `jobs/trash-purge.test.ts`.
 *
 * Ages are written into the DB directly (`updatedAt` is set by the Prisma client to "now")
 * and always as the last setup step: any later Prisma write would reset them. A TRASHED row
 * that is expected to survive is younger than 7 days, so the case holds before and after the
 * purge limit is corrected. Highlight cases that pass today use only published items whose
 * events end clearly in the future or ended at least 3 days ago (never the last day itself).
 */
import { describe, expect, it } from "vitest";
import { getFactories, sql, testDb } from "../../support/db";
import { ImageStatus, PublishStatus } from "../../support/factories";
import { apiModule } from "../../support/interleave";
import {
  addDays,
  ago,
  berlin,
  days,
  freezeDate,
  toBerlinDay,
} from "../../support/time";

const clearItems = async () =>
  (
    await apiModule<typeof import("../../../src/cron-jobs/cronDbClearItems")>(
      "cron-jobs/cronDbClearItems"
    )
  ).cronDbClearItems();

type Table = "Event" | "Page" | "Location" | "Tour" | "Setting";

const setUpdatedAt = (table: Table, id: number, at: Date) =>
  sql(`UPDATE "${table}" SET "updatedAt" = $1 WHERE id = $2`, [at, id]);

const today = () => toBerlinDay(new Date());
const pastDay = () => addDays(today(), -3);
const futureDay = () => addDays(today(), 5);

const highlightsRow = async (): Promise<any> =>
  testDb().setting.findUnique({ where: { key: "highlights" } });

async function setHighlights(json: { type: string; id: number }[]) {
  const { id } = await getFactories().setting({
    scope: "homepage",
    key: "highlights",
    json,
  });
  return id;
}

describe("clear items: expired events", () => {
  it("an imported event whose last date was 3 days ago is not trashed (L-H1)", async () => {
    const ev = await getFactories().event({
      title: "Imported",
      isImported: true,
      dates: [{ day: pastDay() }],
    });

    await clearItems();

    expect(
      (await testDb().event.findUnique({ where: { id: ev.id } }))?.status
    ).toBe(PublishStatus.PUBLISHED);
  });

  it("an already trashed event whose last date was 3 days ago stays trashed and is not rewritten (L-H2)", async () => {
    const ev = await getFactories().event({
      title: "Trashed",
      status: PublishStatus.TRASHED,
      dates: [{ day: pastDay() }],
    });
    await setUpdatedAt("Event", ev.id, ago(days(2)));
    const before = (await testDb().event.findUnique({ where: { id: ev.id } }))!
      .updatedAt;

    await clearItems();

    const row = await testDb().event.findUnique({ where: { id: ev.id } });
    expect(row?.status).toBe(PublishStatus.TRASHED);
    expect(row?.updatedAt).toEqual(before);
  });
});

describe("clear items: trash purge", () => {
  it("[BUG] D3 a page trashed 8 days ago still exists after a purge run (L-H6)", async () => {
    const page = await getFactories().page({ status: PublishStatus.TRASHED });
    await setUpdatedAt("Page", page.id, ago(days(8)));

    await clearItems();

    expect(
      await testDb().page.findUnique({ where: { id: page.id } })
    ).not.toBeNull();
  });

  it("[BUG] D3 a tour trashed 8 days ago still exists after a purge run (L-H6)", async () => {
    const tour = await getFactories().tour({ status: PublishStatus.TRASHED });
    await setUpdatedAt("Tour", tour.id, ago(days(8)));

    await clearItems();

    expect(
      await testDb().tour.findUnique({ where: { id: tour.id } })
    ).not.toBeNull();
  });

  it("[BUG] KB-9101 after the purge of a location its hero image and gallery images are marked DELETED or removed (L-H8)", async () => {
    const loc = await getFactories().location({
      status: PublishStatus.TRASHED,
      heroImage: true,
      images: 2,
    });
    await setUpdatedAt("Location", loc.id, ago(days(91)));
    const imageIds = [loc.heroImage!.id, ...loc.images.map((i) => i.id)];

    await clearItems();

    if (await testDb().location.findUnique({ where: { id: loc.id } }))
      throw new Error("setup: the location was not purged");
    const images = await testDb().image.findMany({
      where: { id: { in: imageIds } },
      select: { id: true, status: true },
    });
    expect(images.filter((i) => i.status !== ImageStatus.DELETED)).toEqual([]);
  });

  it("[BUG] KB-818 after the purge of an event its hero image is marked DELETED or removed", async () => {
    const ev = await getFactories().event({
      status: PublishStatus.TRASHED,
      heroImage: true,
    });
    const imageId = (await testDb().event.findUniqueOrThrow({
      where: { id: ev.id },
    }))!.heroImageId!;
    await setUpdatedAt("Event", ev.id, ago(days(91)));

    await clearItems();

    if (await testDb().event.findUnique({ where: { id: ev.id } }))
      throw new Error("setup: the event was not purged");
    const images = await testDb().image.findMany({
      where: { id: imageId },
      select: { id: true, status: true },
    });
    expect(images.filter((i) => i.status !== ImageStatus.DELETED)).toEqual([]);
  });

  it("[BUG] KB-818 after the purge of a page its hero image is marked DELETED or removed", async () => {
    const page = await getFactories().page({
      status: PublishStatus.TRASHED,
      heroImage: true,
    });
    await setUpdatedAt("Page", page.id, ago(days(91)));

    await clearItems();

    if (await testDb().page.findUnique({ where: { id: page.id } }))
      throw new Error("setup: the page was not purged");
    const images = await testDb().image.findMany({
      where: { id: page.heroImage!.id },
      select: { id: true, status: true },
    });
    expect(images.filter((i) => i.status !== ImageStatus.DELETED)).toEqual([]);
  });

  it("the purge leaves a trashed location that a tour stop uses, and the tour stop, in place (L-H9)", async () => {
    const f = getFactories();
    const used = await f.location({
      title: "Used by a stop",
      status: PublishStatus.TRASHED,
    });
    const unused = await f.location({
      title: "Unused",
      status: PublishStatus.TRASHED,
    });
    const tour = await f.tour({ title: "Published tour" });
    const stop = await f.tourStop({
      tourId: tour.id,
      locationId: used.id,
      number: 1,
    });
    await setUpdatedAt("Location", used.id, ago(days(91)));
    await setUpdatedAt("Location", unused.id, ago(days(91)));

    await clearItems();

    if (await testDb().location.findUnique({ where: { id: unused.id } }))
      throw new Error("setup: the location purge did not run");
    expect({
      location: !!(await testDb().location.findUnique({
        where: { id: used.id },
      })),
      tourStop: !!(await testDb().tourStop.findUnique({
        where: { id: stop.id },
      })),
    }).toEqual({ location: true, tourStop: true });
  });
});

describe("clear items: homepage highlights", () => {
  it("[BUG] KB-817 a highlighted event stays on the homepage on the morning of its last day", async () => {
    const ev = await getFactories().event({
      title: "Last day",
      dates: [{ day: "2030-04-01", begin: "20:00", end: "23:00" }],
    });
    await setHighlights([{ type: "event", id: ev.id }]);
    freezeDate(berlin("2030-04-01 08:00"));

    await clearItems();

    expect((await highlightsRow()).value.json).toEqual([
      { type: "event", id: ev.id },
    ]);
  });

  it("a run that removes no highlight does not rewrite the highlights setting (L-H3)", async () => {
    const f = getFactories();
    const ev = await f.event({
      title: "Future",
      dates: [{ day: futureDay() }],
    });
    const loc = await f.location({ title: "Published place" });
    const tour = await f.tour({ title: "Published tour" });
    const json = [
      { type: "event", id: ev.id },
      { type: "location", id: loc.id },
      { type: "tour", id: tour.id },
    ];
    const settingId = await setHighlights(json);
    await setUpdatedAt("Setting", settingId, ago(days(2)));
    const before = (await highlightsRow()).updatedAt;

    await clearItems();

    const row = await highlightsRow();
    expect(row.value.json).toEqual(json);
    expect(row.updatedAt).toEqual(before);
  });

  it("[BUG] KB-9702 a highlight whose event was deleted outright is removed by the run (L-H4)", async () => {
    const f = getFactories();
    const gone = await f.event({
      title: "Gone",
      dates: [{ day: futureDay() }],
    });
    const kept = await f.event({
      title: "Kept",
      dates: [{ day: futureDay() }],
    });
    await setHighlights([
      { type: "event", id: gone.id },
      { type: "event", id: kept.id },
    ]);
    await testDb().event.delete({ where: { id: gone.id } });

    await clearItems();

    expect((await highlightsRow()).value.json).toEqual([
      { type: "event", id: kept.id },
    ]);
  });

  it("[BUG] KB-9702 the run removes highlights of trashed events and of missing or unpublished locations and tours (L-H22)", async () => {
    const f = getFactories();
    const event = await f.event({
      title: "Published",
      dates: [{ day: futureDay() }],
    });
    const trashedEvent = await f.event({
      title: "Trashed",
      status: PublishStatus.TRASHED,
      dates: [{ day: futureDay() }],
    });
    const location = await f.location({ title: "Published place" });
    const draftLocation = await f.location({
      title: "Draft place",
      status: PublishStatus.DRAFT,
    });
    const goneLocation = await f.location({ title: "Gone place" });
    const tour = await f.tour({ title: "Published tour" });
    const trashedTour = await f.tour({
      title: "Trashed tour",
      status: PublishStatus.TRASHED,
    });
    const goneTour = await f.tour({ title: "Gone tour" });
    await setHighlights([
      { type: "event", id: event.id },
      { type: "event", id: trashedEvent.id },
      { type: "location", id: location.id },
      { type: "location", id: draftLocation.id },
      { type: "location", id: goneLocation.id },
      { type: "tour", id: tour.id },
      { type: "tour", id: trashedTour.id },
      { type: "tour", id: goneTour.id },
    ]);
    await testDb().location.delete({ where: { id: goneLocation.id } });
    await testDb().tour.delete({ where: { id: goneTour.id } });

    await clearItems();

    expect((await highlightsRow()).value.json).toEqual([
      { type: "event", id: event.id },
      { type: "location", id: location.id },
      { type: "tour", id: tour.id },
    ]);
  });
});
