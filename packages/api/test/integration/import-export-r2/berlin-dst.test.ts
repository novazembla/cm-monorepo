/**
 * Round two – berlin.de import: termine at 02:30 on the two DST days keep the Berlin wall
 * time. On the autumn day 02:30 exists twice; either instant shows 02:30 in Berlin. On the
 * spring day 02:30 does not exist; it is stored as the instant the clocks show as 03:30
 * (01:30Z), the usual forward shift. Runs under Europe/Berlin and UTC, like the round-one
 * date suite, and reuses its helpers.
 */
import { beforeEach, describe, expect, it } from "vitest";
import {
  addEvent,
  seasonDays,
  setEvents,
  termin,
  variant,
} from "../../fixtures/berlin-de/variants";
import { useTimeZone } from "../../support/time";
import {
  DAY,
  base,
  eventFor,
  freezeAt,
  importOwner,
  sync,
} from "../berlin-de/sync-helpers";

const DAYS = seasonDays(DAY);
const EVENT_ID = 9000401;

const berlinWallTime = (d: Date) =>
  new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Berlin",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);

async function importOne(day: string, from: string, to: string) {
  await sync(
    variant(
      base(),
      setEvents({}),
      addEvent({ id: EVENT_ID, termine: [termin({ day, from, to, toUse: 1 })] })
    )
  );
  const e = await eventFor(EVENT_ID);
  if (!e || e.dates.length !== 1)
    throw new Error(
      `setup: expected one imported date, got ${e?.dates.length}`
    );
  return e.dates[0];
}

describe.each(["Europe/Berlin", "UTC"])(
  "berlin.de sync – 02:30 on DST days (process TZ %s)",
  (tz) => {
    useTimeZone(tz);

    beforeEach(async () => {
      freezeAt("08:00");
      await importOwner();
    });

    it(`autumn DST day: a termin 02:30–02:45 keeps the Berlin wall time 02:30–02:45`, async () => {
      const day = DAYS.fallBack;
      const d = await importOne(day, "02:30", "02:45");

      expect(berlinWallTime(d.begin)).toBe(`${day} 02:30`);
      expect(berlinWallTime(d.end)).toBe(`${day} 02:45`);
    });

    it(`spring DST day: a termin 02:30–02:45 (a wall time that does not exist) is stored as 03:30–03:45 Berlin`, async () => {
      const day = DAYS.springForward;
      const d = await importOne(day, "02:30", "02:45");

      expect(d.begin.toISOString()).toBe(`${day}T01:30:00.000Z`);
      expect(d.end.toISOString()).toBe(`${day}T01:45:00.000Z`);
      expect(berlinWallTime(d.begin)).toBe(`${day} 03:30`);
    });
  }
);
