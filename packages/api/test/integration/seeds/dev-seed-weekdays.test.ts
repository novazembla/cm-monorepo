/**
 * Dev seed `src/db/seed/dev/index.ts` on each weekday: the data set must not depend on the day of
 * the run. The seed runs seven times, once under each weekday (only `Date` is faked, the database
 * driver keeps its real timers), and the events (ID, slugs), the event dates (ID, event,
 * day offset from the run day, Berlin times of day) and the IDs of the events the CSV import creates
 * must be the same on every day. The slugs of the CSV-imported events are random per run and are not compared.
 *
 * Kind: integration (own container database, in-process seed, no network).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { testDb } from "../../support/db";
import { runScript } from "../../support/scripts";

// 2026-11-23 is a Monday; noon UTC is the same calendar day in Berlin all year
const WEEK = [
  "2026-11-23",
  "2026-11-24",
  "2026-11-25",
  "2026-11-26",
  "2026-11-27",
  "2026-11-28",
  "2026-11-29",
];

const CSV_TITLES = [
  "Hofkonzert im Weitlingkiez",
  "Lesung: Geschichten aus Rummelsburg",
  "Ausstellung: Lichtenberg in Bildern",
];

const WEEKEND_TITLE = "Event: this weekend (DE)";

type Snapshot = {
  events: number;
  eventDates: number;
  /** every event except the CSV-imported ones: their slugs are random per run */
  eventRecords: {
    id: number;
    slug_de: string | null;
    slug_en: string | null;
  }[];
  /** every event date: owner, day offset from the run day, Berlin times of day */
  dateRecords: {
    id: number;
    eventId: number | null;
    /** null for the dates of the weekend event: they follow the next Saturday, see `weekday` */
    dayOffset: number | null;
    /** only for the dates of the weekend event: always Saturday and Sunday */
    weekday: string | null;
    begin: string;
    end: string;
  }[];
  csvImported: number[];
};

const berlinDay = (d: Date) =>
  d.toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
const berlinTime = (d: Date) =>
  d.toLocaleTimeString("sv-SE", {
    timeZone: "Europe/Berlin",
    hour: "2-digit",
    minute: "2-digit",
  });
const dayNumber = (day: string) =>
  Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10)) /
  86400000;

async function seedOnDay(day: string): Promise<Snapshot> {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(`${day}T12:00:00Z`));
  try {
    await runScript("dev-seed", ["--reset", "--skip-image-conversion"]);
  } finally {
    vi.useRealTimers();
  }
  const db = testDb();
  const events = await db.event.findMany({
    orderBy: { id: "asc" },
    select: { id: true, title_de: true, slug_de: true, slug_en: true },
  });
  const dates = await db.eventDate.findMany({
    orderBy: { id: "asc" },
    select: { id: true, eventId: true, date: true, begin: true, end: true },
  });
  const csv = events.filter((e) => CSV_TITLES.includes(e.title_de ?? ""));
  const csvIds = new Set(csv.map((e) => e.id));
  // "this weekend" is the one feature event whose dates follow the next Saturday by design
  const weekendIds = new Set(
    events.filter((e) => e.title_de === WEEKEND_TITLE).map((e) => e.id)
  );
  return {
    events: events.length,
    eventDates: dates.length,
    eventRecords: events
      .filter((e) => !csvIds.has(e.id))
      .map((e) => ({ id: e.id, slug_de: e.slug_de, slug_en: e.slug_en })),
    dateRecords: dates.map((d) => {
      const weekend = d.eventId !== null && weekendIds.has(d.eventId);
      return {
        id: d.id,
        eventId: d.eventId,
        dayOffset: weekend
          ? null
          : dayNumber(berlinDay(d.date)) - dayNumber(day),
        weekday: weekend
          ? d.date.toLocaleDateString("en-US", {
              timeZone: "Europe/Berlin",
              weekday: "long",
            })
          : null,
        begin: berlinTime(d.begin),
        end: berlinTime(d.end),
      };
    }),
    csvImported: csv.map((e) => e.id),
  };
}

describe("dev seed on every weekday", () => {
  afterEach(() => vi.useRealTimers());

  it("gives the same event and event-date IDs, slugs and counts on each of the seven weekdays", async () => {
    const snaps: Snapshot[] = [];
    for (const day of WEEK) snaps.push(await seedOnDay(day));
    const [first] = snaps;
    expect(first.csvImported).toHaveLength(CSV_TITLES.length);
    expect(first.events).toBeGreaterThan(60);
    expect(first.eventRecords.length).toBe(first.events - CSV_TITLES.length);
    expect(first.dateRecords.length).toBe(first.eventDates);
    expect(first.eventDates).toBeGreaterThan(0);
    expect(
      first.dateRecords.filter((d) => d.weekday !== null).map((d) => d.weekday)
    ).toEqual(["Saturday", "Sunday"]);
    for (const [i, snap] of snaps.entries()) {
      expect.soft(snap, `weekday ${WEEK[i]}`).toEqual(first);
    }
  }, 600_000);
});
