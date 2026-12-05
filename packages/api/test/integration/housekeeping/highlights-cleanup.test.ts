/**
 * Homepage highlights clean-up. The daily clean-up (`cronDbClearItems`) and the script run by
 * hand (`settings.homepage.highlights.clear`) share one rule, so every case runs on both: one
 * row per way of running it.
 *
 * Rule (owner): a highlight stays while its item exists and is PUBLISHED; an event stays until
 * its last day is over in Berlin. The other highlights keep their order.
 */
import { describe, expect, it } from "vitest";
import { getFactories, testDb } from "../../support/db";
import { PublishStatus } from "../../support/factories";
import { apiModule } from "../../support/interleave";
import { runScript } from "../../support/scripts";
import { addDays, berlin, freezeDate, toBerlinDay } from "../../support/time";

const RUNS: { label: string; run: () => Promise<unknown> }[] = [
  {
    label: "daily clean-up",
    run: async () =>
      (
        await apiModule<
          typeof import("../../../src/cron-jobs/cronDbClearItems")
        >("cron-jobs/cronDbClearItems")
      ).cronDbClearItems(),
  },
  {
    label: "highlights script",
    run: () => runScript("settings.homepage.highlights.clear"),
  },
];

const futureDay = () => addDays(toBerlinDay(new Date()), 5);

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
  await getFactories().setting({
    scope: "homepage",
    key: "highlights",
    json,
  });
}

describe("highlights clean-up: events on their last day", () => {
  it.each(RUNS)(
    "$label: a highlighted event stays on the homepage on the morning of its last day",
    async ({ run }) => {
      const ev = await getFactories().event({
        title: "Last day",
        dates: [{ day: "2030-04-01", begin: "20:00", end: "23:00" }],
      });
      await setHighlights([{ type: "event", id: ev.id }]);
      freezeDate(berlin("2030-04-01 08:00"));

      await run();

      expect((await highlightsRow()).value.json).toEqual([
        { type: "event", id: ev.id },
      ]);
    }
  );

  it.each(RUNS)(
    "$label: a highlighted event is removed once its last day is over in Berlin",
    async ({ run }) => {
      const ev = await getFactories().event({
        title: "Over",
        dates: [{ day: "2030-04-01", begin: "20:00", end: "23:00" }],
      });
      await setHighlights([{ type: "event", id: ev.id }]);
      freezeDate(berlin("2030-04-02 00:30"));

      await run();

      expect((await highlightsRow()).value.json).toEqual([]);
    }
  );
});

describe("highlights clean-up: missing and unpublished items", () => {
  it.each(RUNS)(
    "$label: a highlight whose event was deleted outright is removed",
    async ({ run }) => {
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

      await run();

      expect((await highlightsRow()).value.json).toEqual([
        { type: "event", id: kept.id },
      ]);
    }
  );

  it.each(RUNS)(
    "$label: removes highlights of missing or unpublished events, locations and tours and keeps the others in their order",
    async ({ run }) => {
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
        { type: "tour", id: tour.id },
        { type: "event", id: draftEvent.id },
        { type: "event", id: event.id },
        { type: "location", id: draftLocation.id },
        { type: "location", id: location.id },
        { type: "event", id: trashedEvent.id },
        { type: "location", id: goneLocation.id },
        { type: "tour", id: trashedTour.id },
        { type: "tour", id: goneTour.id },
      ]);
      await testDb().location.delete({ where: { id: goneLocation.id } });
      await testDb().tour.delete({ where: { id: goneTour.id } });

      await run();

      expect((await highlightsRow()).value.json).toEqual([
        { type: "tour", id: tour.id },
        { type: "event", id: event.id },
        { type: "location", id: location.id },
      ]);
    }
  );
});
