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
  type FeedMod,
  addEvent,
  patchEvent,
  setLastMod,
  seasonDays,
  setEvents,
  termin,
  variant,
} from "../../fixtures/berlin-de/variants";
import { DataImportStatus } from "../../support/factories";
import { berlin, useTimeZone } from "../../support/time";
import {
  DAY,
  asStrings,
  at,
  base,
  eventFor,
  freezeAt,
  importOwner,
  importRows,
  sync,
  syncSettled,
  type FeedEvent,
  type FeedTermin,
} from "./sync-helpers";
import { expectFound } from "../../support/graphql-result";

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
  const e = expectFound(await eventFor(EVENT_ID), "e");
  expect(e).toBeDefined();
  expect(e.dates).toHaveLength(1);
  return e.dates[0];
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

      it(`BD-c32 ${label} (${day}) 11:00 Berlin is stored as ${expectedBeginUtc}`, async () => {
        const d = await importOne(day, "11:00", "12:00");
        const expected = berlin(`${day} 11:00`);
        expect(`${expected.toISOString().slice(11, 16)}Z`).toBe(
          expectedBeginUtc
        ); // sanity of the expectation itself
        expect(d.begin.toISOString()).toBe(expected.toISOString());
        expect(d.end.toISOString()).toBe(berlin(`${day} 12:00`).toISOString());
      });

      it(`BD-c32 ${label} (${day}): date is Berlin midnight of that day`, async () => {
        const d = await importOne(day, "11:00", "12:00");
        expect(d.date.toISOString()).toBe(berlin(day).toISOString());
      });
    }
  }
);

describe("berlin.de sync – a termin without a time (Europe/Berlin)", () => {
  useTimeZone("Europe/Berlin");

  beforeEach(async () => {
    freezeAt("08:00");
    await importOwner();
  });

  it.each(["uhrzeit_von", "uhrzeit_bis"])(
    "a termin without %s is rejected with an error, not stored at midnight; the run ends PROCESSED",
    async (field) => {
      const day = DAYS.winter;
      const r = await syncSettled(
        variant(
          base(),
          setEvents({}),
          addEvent({
            id: EVENT_ID,
            termine: [termin({ day, from: "11:00", to: "12:00" })],
          }),
          patchEvent(EVENT_ID, (ev) => {
            for (const t of Object.values((ev as FeedEvent).termine))
              delete t[field];
          })
        )
      );

      expect(r.outcome).toBe("resolved");
      expect(await eventFor(EVENT_ID)).toBeUndefined();
      const row = (await importRows())[0];
      expect(row.status).toBe(DataImportStatus.PROCESSED);
      expect(asStrings(row.errors)).toHaveLength(1);
    }
  );
});

describe("berlin.de sync – a re-synced event whose termin lost its time (Europe/Berlin)", () => {
  useTimeZone("Europe/Berlin");

  beforeEach(async () => {
    freezeAt("08:00");
    await importOwner();
  });

  it("keeps its dates; the run records one error that names the day and the field, without a server path", async () => {
    const day1 = DAYS.winter;
    const day2 = DAYS.summer;
    const feed = (mods: FeedMod[]) =>
      variant(
        base(),
        setEvents({}),
        addEvent({
          id: EVENT_ID,
          termine: [
            termin({ day: day1, from: "11:00", to: "12:00" }),
            termin({ day: day2, from: "11:00", to: "12:00" }),
          ],
        }),
        setLastMod("all", at("07:00")),
        ...mods
      );
    await sync(feed([]));
    const before = (await eventFor(EVENT_ID))?.dates.map((d) =>
      d.begin.toISOString()
    );
    if (before?.length !== 2) throw new Error("setup: two dates expected");

    freezeAt("09:00");
    await sync(
      feed([
        setLastMod("all", at("08:30")),
        patchEvent(EVENT_ID, (ev) => {
          delete (
            Object.values((ev as FeedEvent).termine)[1] as Partial<FeedTermin>
          ).uhrzeit_von;
          ev.event_titel_de = "Geändert";
        }),
      ])
    );

    const e = await eventFor(EVENT_ID);
    expect(e?.title_de).not.toBe("Geändert");
    expect(e?.dates.map((d) => d.begin.toISOString())).toEqual(before);
    const errors = asStrings((await importRows())[1].errors);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain(day2);
    expect(errors[0]).toContain("uhrzeit_von");
    expect(errors[0]).not.toMatch(/\/[\w.@-]+\/[\w.@-]+/);
  });
});

describe("berlin.de sync – end time (Europe/Berlin)", () => {
  useTimeZone("Europe/Berlin");

  beforeEach(async () => {
    freezeAt("08:00");
    await importOwner();
  });

  it.each(["00:00:00", "20:00:00"])(
    "uhrzeit_bis_nutzen 0 with uhrzeit_bis %s: end = begin + 2.5 hours",
    async (to) => {
      const day = DAYS.winter;
      const d = await importOne(day, "11:00", to, 0);
      expect(d.begin.toISOString()).toBe(berlin(`${day} 11:00`).toISOString());
      expect(d.end.toISOString()).toBe(berlin(`${day} 13:30`).toISOString());
    }
  );

  it("uhrzeit_bis_nutzen 0 with begin 22:00: end is 00:30 on the next day (Berlin)", async () => {
    const day = DAYS.winter;
    const next = new Date(`${day}T12:00:00Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    const nextDay = next.toISOString().slice(0, 10);
    const d = await importOne(day, "22:00", "00:00:00", 0);
    expect(d.begin.toISOString()).toBe(berlin(`${day} 22:00`).toISOString());
    expect(d.end.toISOString()).toBe(berlin(`${nextDay} 00:30`).toISOString());
  });

  it.each([
    ["springForward", "01:00"],
    ["fallBack", "01:00"],
  ] as const)(
    "uhrzeit_bis_nutzen 0 on a clock-change night (%s, begin %s): end is exactly 150 minutes after begin",
    async (season, from) => {
      const day = DAYS[season];
      const d = await importOne(day, from, "00:00:00", 0);
      expect(d.begin.toISOString()).toBe(
        berlin(`${day} ${from}`).toISOString()
      );
      expect(d.end.getTime() - d.begin.getTime()).toBe(150 * 60_000);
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

  it.each([
    ["18:00", "00:00:00", "next", "00:00"],
    ["22:00", "01:30:00", "next", "01:30"],
    ["16:00", "13:30:00", "same", "13:30"],
  ] as const)(
    "uhrzeit_bis_nutzen 1 with begin %s and end %s: end is on the %s day at its time",
    async (from, to, which, wall) => {
      const day = DAYS.winter;
      const endDay =
        which === "next"
          ? new Date(Date.parse(`${day}T12:00:00Z`) + 86_400_000)
              .toISOString()
              .slice(0, 10)
          : day;
      const d = await importOne(day, from, to, 1);
      expect(d.begin.toISOString()).toBe(
        berlin(`${day} ${from}`).toISOString()
      );
      expect(d.end.toISOString()).toBe(
        berlin(`${endDay} ${wall}`).toISOString()
      );
    }
  );
});
