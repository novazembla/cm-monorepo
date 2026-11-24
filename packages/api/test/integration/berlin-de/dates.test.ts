/**
 * WP3 – berlin.de sync: termin → EventDate conversion (plan Appendix C: BD-c32, c33, c36; §6 "Time zones").
 *
 * BD-c32 runs under Europe/Berlin and UTC (useTimeZone). Days are derived from recordedAt
 * (variants.seasonDays): next 15 January (winter), next 15 July (summer), next last Sunday of
 * March (spring forward) and of October (fall back). Expected values are Berlin wall time
 * converted independently of the process TZ (support/time.berlin).
 */
import { beforeEach, describe, expect, it } from "vitest";
import {
  addEvent,
  seasonDays,
  setEvents,
  termin,
  variant,
} from "../../fixtures/berlin-de/variants";
import { berlin, useTimeZone } from "../../support/time";
import {
  DAY,
  base,
  eventFor,
  freezeAt,
  importOwner,
  sync,
} from "./sync-helpers";

const DAYS = seasonDays(DAY);
const EVENT_ID = 9000301;

type Season = keyof typeof DAYS;
const SEASONS: { season: Season; label: string; expectedBeginUtc: string }[] = [
  { season: "winter", label: "winter day", expectedBeginUtc: "10:00Z" },
  { season: "summer", label: "summer day", expectedBeginUtc: "09:00Z" },
  {
    season: "springForward",
    label: "spring DST day",
    expectedBeginUtc: "09:00Z",
  },
  { season: "fallBack", label: "autumn DST day", expectedBeginUtc: "10:00Z" },
];

/**
 * Known defects per time zone and assertion (round one's findings, tag round/one):
 * BD-3 – under UTC the summer offset is never applied; BD-13 – on the fall-back day `date` is
 * computed with the winter offset although Berlin midnight is still summer time.
 */
const BUGS: Record<string, string | undefined> = {
  "UTC/summer/begin": "BD-3",
  "UTC/summer/date": "BD-3",
  "UTC/springForward/begin": "BD-3",
  "Europe/Berlin/fallBack/date": "BD-13",
  "UTC/fallBack/date": "BD-13",
};
const title = (
  tz: string,
  season: Season,
  what: "begin" | "date",
  text: string
) => {
  const bug = BUGS[`${tz}/${season}/${what}`];
  return bug ? `[BUG] ${bug} ${text}` : text;
};

/** One synthetic event with a single termin; returns its only EventDate. */
async function importOne(
  day: string,
  from: string,
  to: string,
  toUse: 0 | 1 = 1
) {
  await sync(
    variant(
      base(),
      setEvents({}),
      addEvent({ id: EVENT_ID, termine: [termin({ day, from, to, toUse })] })
    )
  );
  const e = await eventFor(EVENT_ID);
  expect(e).toBeDefined();
  expect(e!.dates).toHaveLength(1);
  return e!.dates[0];
}

describe.each(["Europe/Berlin", "UTC"])(
  "berlin.de sync – date conversion (process TZ %s)",
  (tz) => {
    useTimeZone(tz);

    beforeEach(async () => {
      freezeAt("08:00");
      await importOwner();
    });

    it("the suite really runs in the requested time zone", () => {
      expect(process.env.TZ).toBe(tz);
      expect(new Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(
        tz === "UTC" ? "UTC" : "Europe/Berlin"
      );
    });

    for (const { season, label, expectedBeginUtc } of SEASONS) {
      const day = DAYS[season];

      it(
        title(
          tz,
          season,
          "begin",
          `BD-c32 ${label} (${day}) 11:00 Berlin is stored as ${expectedBeginUtc}`
        ),
        async () => {
          const d = await importOne(day, "11:00", "12:00");
          const expected = berlin(`${day} 11:00`);
          expect(expected.toISOString().slice(11, 16) + "Z").toBe(
            expectedBeginUtc
          ); // sanity of the expectation itself
          expect(d.begin.toISOString()).toBe(expected.toISOString());
          expect(d.end.toISOString()).toBe(
            berlin(`${day} 12:00`).toISOString()
          );
        }
      );

      it(
        title(
          tz,
          season,
          "date",
          `BD-c32 ${label} (${day}): date is Berlin midnight of that day`
        ),
        async () => {
          const d = await importOne(day, "11:00", "12:00");
          expect(d.date.toISOString()).toBe(berlin(day).toISOString());
        }
      );
    }
  }
);

describe("berlin.de sync – end time (Europe/Berlin)", () => {
  useTimeZone("Europe/Berlin");

  beforeEach(async () => {
    freezeAt("08:00");
    await importOwner();
  });

  it.each(["00:00:00", "20:00:00"])(
    "[BUG] BD-2 uhrzeit_bis_nutzen 0 with uhrzeit_bis %s: end = begin (Q4)",
    async (to) => {
      const day = DAYS.winter;
      const d = await importOne(day, "11:00", to, 0);
      expect(d.begin.toISOString()).toBe(berlin(`${day} 11:00`).toISOString());
      expect(d.end.toISOString()).toBe(d.begin.toISOString());
    }
  );

  it.each([
    ["winter", DAYS.winter],
    ["summer", DAYS.summer],
  ])(
    "BD-c36 uhrzeit_bis_nutzen 1 with uhrzeit_bis 20:00:00 (%s day %s): end is that day 20:00 Berlin",
    async (_season, day) => {
      const d = await importOne(day, "11:00", "20:00", 1);
      expect(d.begin.toISOString()).toBe(berlin(`${day} 11:00`).toISOString());
      expect(d.end.toISOString()).toBe(berlin(`${day} 20:00`).toISOString());
    }
  );
});
