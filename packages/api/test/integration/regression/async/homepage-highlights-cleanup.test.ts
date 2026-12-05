/**
 * The daily clean-up `cronDbClearItems` (one run, called through its exported function,
 * no timer) rewrites the homepage highlights. It keeps the highlights of events that have
 * not ended and keeps their order.
 *
 * The clock is frozen at noon Berlin time of the real today: at noon Berlin and UTC are on
 * the same calendar day, so "tomorrow" is the same day in both, and the event's last day
 * is still ahead in either reading.
 * One highlighted event ended three days ago: dropping it makes the job rewrite the
 * setting, so the order of the kept highlights is really checked.
 */
import { describe, expect, it } from "vitest";
import { getFactories, testDb } from "../../../support/db";
import { apiModule } from "../../../support/interleave";
import {
  addDays,
  berlin,
  toBerlinDay,
  useClock,
  useTimeZone,
} from "../../../support/time";
import { contentSetting } from "../../content/helpers";

const clearItems = async () =>
  (
    await apiModule<
      typeof import("../../../../src/cron-jobs/cronDbClearItems")
    >("cron-jobs/cronDbClearItems")
  ).cronDbClearItems();

async function keepsTomorrowsEventsInOrder() {
  const today = toBerlinDay(new Date());
  useClock(berlin(`${today} 12:00`));
  const f = getFactories();
  const endsTomorrow = await f.event({
    title: "Morgen",
    dates: [{ day: addDays(today, 1) }],
  });
  const location = await f.location({ title: "Galerie" });
  const ended = await f.event({
    title: "Vorbei",
    dates: [{ day: addDays(today, -3) }],
  });
  const inThreeDays = await f.event({
    title: "Bald",
    dates: [{ day: addDays(today, 3) }],
  });

  const lastDate = (
    await testDb().event.findUnique({ where: { id: endsTomorrow.id } })
  )?.lastEventDate;
  if (lastDate?.getTime() !== berlin(`${addDays(today, 1)} 00:00`).getTime())
    throw new Error("setup: lastEventDate is not tomorrow");

  const highlights = [
    { type: "event", id: endsTomorrow.id, item: { id: endsTomorrow.id } },
    { type: "location", id: location.id, item: { id: location.id } },
    { type: "event", id: ended.id, item: { id: ended.id } },
    { type: "event", id: inThreeDays.id, item: { id: inThreeDays.id } },
  ];
  await contentSetting("homepage", "highlights", highlights);

  await clearItems();

  const row = await testDb().setting.findUnique({
    where: { key: "highlights" },
  });
  expect((row?.value as { json?: unknown } | undefined)?.json).toEqual([
    highlights[0],
    highlights[1],
    highlights[3],
  ]);
}

describe("cronDbClearItems: homepage highlights (process time zone Europe/Berlin)", () => {
  useTimeZone("Europe/Berlin");
  it(
    "keeps the highlights of events that end tomorrow or later, in their order",
    keepsTomorrowsEventsInOrder
  );
});

describe("cronDbClearItems: homepage highlights (process time zone UTC)", () => {
  useTimeZone("UTC");
  it(
    "keeps the highlights of events that end tomorrow or later, in their order",
    keepsTomorrowsEventsInOrder
  );
});
