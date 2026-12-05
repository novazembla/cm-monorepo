/**
 * Homepage highlights clean-up script (`settings.homepage.highlights.clear.ts`, run by hand),
 * called through `runScript("settings.homepage.highlights.clear")`: one run against the test DB.
 * The rules shared with the daily clean-up (missing or unpublished items, the last day of an
 * event) are in `highlights-cleanup.test.ts`; a failed run is in `jobs/job-run.test.ts`.
 *
 * Cases here use only published items whose events end clearly in the future or ended at
 * least 3 days ago; the last day itself is never pinned.
 */
import { describe, expect, it } from "vitest";
import { getFactories, sql, testDb } from "../../support/db";
import { runScript } from "../../support/scripts";
import { addDays, ago, days, toBerlinDay } from "../../support/time";

const clearHighlights = () => runScript("settings.homepage.highlights.clear");

const today = () => toBerlinDay(new Date());
const pastDay = () => addDays(today(), -3);
const futureDay = () => addDays(today(), 5);

const highlightsRow = async (): Promise<{
  value: { json: unknown };
  updatedAt: Date;
}> => {
  const row = await testDb().setting.findUniqueOrThrow({
    where: { key: "highlights" },
  });
  return { value: row.value as { json: unknown }, updatedAt: row.updatedAt };
};

async function setHighlights(json: { type: string; id: number }[]) {
  const { id } = await getFactories().setting({
    scope: "homepage",
    key: "highlights",
    json,
  });
  return id;
}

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
