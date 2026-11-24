/**
 * Homepage highlights clean-up script (`settings.homepage.highlights.clear.ts`, run by hand),
 * called through `runScript("settings.homepage.highlights.clear")`: one run against the test DB.
 * "run() rejects" stands for "the CLI exits non-zero" (the CLI exits 1 only when run() rejects).
 *
 * Cases that pass today use only published items whose events end clearly in the future or
 * ended at least 3 days ago; the last day itself is never pinned.
 */
import { describe, expect, it } from "vitest";
import { getFactories, sql, testDb } from "../../support/db";
import { PublishStatus } from "../../support/factories";
import { refusedUrl } from "../../support/fixture-server";
import { runScript } from "../../support/scripts";
import { addDays, ago, days, toBerlinDay } from "../../support/time";

const clearHighlights = (config?: Record<string, unknown>) =>
  runScript("settings.homepage.highlights.clear", [], config ? { config } : {});

const deadDbUrl = async () =>
  `postgresql://cm:cm@${new URL(await refusedUrl()).host}/cm_test_dead`;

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

describe("highlights clean-up script: exit status", () => {
  it("[BUG] KB-814 a run that cannot read the setting rejects, so the CLI exits non-zero (L-H19)", async () => {
    const outcome = await clearHighlights({
      db: { url: await deadDbUrl() },
    }).then(
      () => "resolved",
      () => "rejected"
    );
    expect(outcome).toBe("rejected");
  }, 30_000);
});

describe("highlights clean-up script: expired events", () => {
  it("removes the highlights of events that ended before today and keeps the others in their order (L-H20)", async () => {
    const f = getFactories();
    const ended = await f.event({
      title: "Ended",
      dates: [{ day: pastDay() }],
    });
    const running = await f.event({
      title: "Running",
      dates: [{ day: futureDay() }],
    });
    const endedToo = await f.event({
      title: "Ended too",
      dates: [{ day: addDays(today(), -10) }],
    });
    const later = await f.event({
      title: "Later",
      dates: [{ day: addDays(today(), 30) }],
    });
    const location = await f.location({ title: "Published place" });
    const tour = await f.tour({ title: "Published tour" });
    await setHighlights([
      { type: "tour", id: tour.id },
      { type: "event", id: ended.id },
      { type: "event", id: running.id },
      { type: "location", id: location.id },
      { type: "event", id: endedToo.id },
      { type: "event", id: later.id },
    ]);

    await clearHighlights();

    expect((await highlightsRow()).value.json).toEqual([
      { type: "tour", id: tour.id },
      { type: "event", id: running.id },
      { type: "location", id: location.id },
      { type: "event", id: later.id },
    ]);
  });

  it("a run with nothing to remove leaves the setting untouched (L-H21)", async () => {
    const f = getFactories();
    const running = await f.event({
      title: "Running",
      dates: [{ day: futureDay() }],
    });
    const location = await f.location({ title: "Published place" });
    const tour = await f.tour({ title: "Published tour" });
    const json = [
      { type: "event", id: running.id },
      { type: "location", id: location.id },
      { type: "tour", id: tour.id },
    ];
    const settingId = await setHighlights(json);
    await sql(`UPDATE "Setting" SET "updatedAt" = $1 WHERE id = $2`, [
      ago(days(2)),
      settingId,
    ]);
    const before = (await highlightsRow()).updatedAt;

    await clearHighlights();

    const row = await highlightsRow();
    expect(row.value.json).toEqual(json);
    expect(row.updatedAt).toEqual(before);
  });
});

describe("highlights clean-up script: missing and unpublished items", () => {
  it("[BUG] KB-9703 the highlights script removes highlights of missing or unpublished events, locations and tours (L-H23)", async () => {
    const f = getFactories();
    const event = await f.event({
      title: "Published",
      dates: [{ day: futureDay() }],
    });
    const draftEvent = await f.event({
      title: "Draft",
      status: PublishStatus.DRAFT,
      dates: [{ day: futureDay() }],
    });
    const goneEvent = await f.event({
      title: "Gone",
      dates: [{ day: futureDay() }],
    });
    const location = await f.location({ title: "Published place" });
    const trashedLocation = await f.location({
      title: "Trashed place",
      status: PublishStatus.TRASHED,
    });
    const goneLocation = await f.location({ title: "Gone place" });
    const tour = await f.tour({ title: "Published tour" });
    const draftTour = await f.tour({
      title: "Draft tour",
      status: PublishStatus.DRAFT,
    });
    const goneTour = await f.tour({ title: "Gone tour" });
    await setHighlights([
      { type: "event", id: event.id },
      { type: "event", id: draftEvent.id },
      { type: "event", id: goneEvent.id },
      { type: "location", id: location.id },
      { type: "location", id: trashedLocation.id },
      { type: "location", id: goneLocation.id },
      { type: "tour", id: tour.id },
      { type: "tour", id: draftTour.id },
      { type: "tour", id: goneTour.id },
    ]);
    await testDb().event.delete({ where: { id: goneEvent.id } });
    await testDb().location.delete({ where: { id: goneLocation.id } });
    await testDb().tour.delete({ where: { id: goneTour.id } });

    await clearHighlights();

    expect((await highlightsRow()).value.json).toEqual([
      { type: "event", id: event.id },
      { type: "location", id: location.id },
      { type: "tour", id: tour.id },
    ]);
  });
});
