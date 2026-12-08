/**
 * The pure date helpers of the event form's date rows (modules/Events/forms/eventDateRows.ts).
 * All of them work on copies and in Europe/Berlin wall-clock time (the suite runs with TZ=Europe/Berlin), so a row
 * keeps its times across a clock change.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  atTime,
  cloneDateRowToNextDay,
  endIsBeforeBegin,
  endIsInNextNight,
  endOnItsDay,
  formatDayForNote,
  isValidDate,
  moveByDayDifference,
  newDateRow,
  nextDay,
  startOfDay,
  withEndOnItsDay,
  withEndsOnTheirDays,
} from "~/modules/Events/forms/eventDateRows";

/** The timestamp as Berlin wall time "YYYY-MM-DD HH:MM". */
const berlin = (d: Date) =>
  new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Berlin",
    dateStyle: "short",
    timeStyle: "short",
  }).format(d);

describe("event date row helpers", () => {
  afterEach(() => vi.useRealTimers());

  it("run in Europe/Berlin (the test run sets TZ)", () => {
    expect(new Date("2030-05-01T08:00:00Z").getHours()).toBe(10);
  });

  it("isValidDate accepts a real date only", () => {
    expect(isValidDate(new Date("2030-05-01T08:00:00Z"))).toBe(true);
    expect(isValidDate(new Date("nope"))).toBe(false);
    expect(isValidDate("2030-05-01")).toBe(false);
    expect(isValidDate(undefined)).toBe(false);
  });

  it("startOfDay is Berlin midnight of the day and leaves its argument alone", () => {
    const d = new Date("2030-05-01T13:45:10Z");
    const before = d.getTime();
    expect(berlin(startOfDay(d))).toBe("2030-05-01 00:00");
    expect(d.getTime()).toBe(before);
  });

  it("moveByDayDifference keeps the time of day and leaves its arguments alone", () => {
    const begin = new Date("2030-05-01T08:00:00Z"); // 10:00 CEST
    const from = new Date("2030-04-30T22:00:00Z"); // 2030-05-01 00:00 CEST
    const to = new Date("2030-05-03T22:00:00Z"); // 2030-05-04 00:00 CEST
    const stamps = [begin, from, to].map((d) => d.getTime());
    expect(berlin(moveByDayDifference(begin, from, to))).toBe(
      "2030-05-04 10:00"
    );
    expect([begin, from, to].map((d) => d.getTime())).toEqual(stamps);
  });

  it("moveByDayDifference moves begin and end of an overnight row by the same days: the end stays on the following day", () => {
    const from = new Date("2030-04-30T22:00:00Z"); // 2030-05-01 00:00 CEST
    const to = new Date("2030-05-04T22:00:00Z"); // 2030-05-05 00:00 CEST
    const begin = new Date("2030-05-01T20:00:00Z"); // 22:00 CEST
    const end = new Date("2030-05-02T00:00:00Z"); // 02:00 CEST next day
    expect([
      berlin(moveByDayDifference(begin, from, to)),
      berlin(moveByDayDifference(end, from, to)),
    ]).toEqual(["2030-05-05 22:00", "2030-05-06 02:00"]);
  });

  it("moveByDayDifference onto a clock-change day keeps the wall-clock times (spring and autumn)", () => {
    const from = new Date("2030-03-28T23:00:00Z"); // 2030-03-29 00:00 CET
    const springDay = new Date("2030-03-30T23:00:00Z"); // 2030-03-31 00:00 CET
    const begin = new Date("2030-03-29T21:00:00Z"); // Friday 22:00 CET
    const end = new Date("2030-03-29T23:30:00Z"); // 00:30 Saturday CET
    expect([
      berlin(moveByDayDifference(begin, from, springDay)),
      berlin(moveByDayDifference(end, from, springDay)),
    ]).toEqual(["2030-03-31 22:00", "2030-04-01 00:30"]);

    const autumnFrom = new Date("2030-10-25T22:00:00Z"); // 2030-10-26 00:00 CEST
    const autumnDay = new Date("2030-10-26T22:00:00Z"); // 2030-10-27 00:00 CEST
    const b2 = new Date("2030-10-26T08:00:00Z"); // 10:00 CEST
    expect(berlin(moveByDayDifference(b2, autumnFrom, autumnDay))).toBe(
      "2030-10-27 10:00"
    );
  });

  it("nextDay keeps the wall-clock time across the spring clock change (not +24 hours)", () => {
    const begin = new Date("2030-03-30T09:00:00Z"); // Saturday 10:00 CET
    expect(berlin(nextDay(begin))).toBe("2030-03-31 10:00");
  });

  it("nextDay keeps the wall-clock time across the autumn clock change (not +24 hours)", () => {
    const end = new Date("2030-10-26T16:00:00Z"); // Saturday 18:00 CEST
    expect(berlin(nextDay(end))).toBe("2030-10-27 18:00");
  });

  it("atTime sets hours and minutes on the day of its first argument, or on today", () => {
    expect(berlin(atTime(new Date("2030-05-01T22:00:00Z"), "07:05"))).toBe(
      "2030-05-02 07:05"
    );
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2030-06-15T09:00:00Z"));
    expect(berlin(atTime(undefined, "18:30"))).toBe("2030-06-15 18:30");
  });

  it("newDateRow is today, 10:00 to 18:00, with midnight as the date", () => {
    const row = newDateRow(new Date("2030-05-01T13:45:10Z"));
    expect([berlin(row.date), berlin(row.begin), berlin(row.end)]).toEqual([
      "2030-05-01 00:00",
      "2030-05-01 10:00",
      "2030-05-01 18:00",
    ]);
  });

  it("cloneDateRowToNextDay moves the date, begin and end by one calendar day and leaves the row alone", () => {
    const row = {
      date: new Date("2030-03-29T23:00:00Z"),
      begin: new Date("2030-03-30T09:00:00Z"),
      end: new Date("2030-03-30T17:00:00Z"),
    };
    const stamps = [row.date, row.begin, row.end].map((d) => d.getTime());
    const clone = cloneDateRowToNextDay(row);
    expect([clone.date, clone.begin, clone.end].map(berlin)).toEqual([
      "2030-03-31 00:00",
      "2030-03-31 10:00",
      "2030-03-31 18:00",
    ]);
    expect([row.date, row.begin, row.end].map((d) => d.getTime())).toEqual(
      stamps
    );
  });

  it("cloneDateRowToNextDay gives a missing or invalid value the new-row default", () => {
    const clone = cloneDateRowToNextDay({ date: "x", begin: undefined });
    expect(berlin(clone.begin).endsWith("10:00")).toBe(true);
    expect(berlin(clone.end).endsWith("18:00")).toBe(true);
    expect(berlin(clone.date).endsWith("00:00")).toBe(true);
  });

  describe("the End time decides the day of the end", () => {
    // 2030-05-01, begin 22:00 / 16:00 / 00:30, Berlin wall time
    const at = (time: string, day = 1) => {
      const [h, m] = time.split(":").map(Number);
      return new Date(2030, 4, day, h, m);
    };

    it.each([
      // begin, end, before begin, in the next night
      ["22:00", "01:30", false, true],
      ["22:00", "05:59", false, true],
      ["22:00", "06:00", true, false],
      ["16:00", "13:30", true, false],
      ["16:00", "16:00", false, false],
      ["16:00", "23:00", false, false],
      ["00:30", "00:10", false, true],
    ] as const)(
      "begin %s, end %s: before the begin %s, next night %s",
      (begin, end, before, night) => {
        expect(endIsBeforeBegin(at(begin), at(end))).toBe(before);
        expect(endIsInNextNight(at(begin), at(end))).toBe(night);
      }
    );

    it("endOnItsDay uses the time of the end only: the row's day, or the day after in the night", () => {
      const day = at("00:00");
      // a stored end on another day does not matter
      expect(berlin(endOnItsDay(day, at("22:00"), at("14:00", 9)))).toBe(
        "2030-05-01 14:00"
      );
      expect(berlin(endOnItsDay(day, at("22:00"), at("01:30", 1)))).toBe(
        "2030-05-02 01:30"
      );
      expect(berlin(endOnItsDay(day, at("10:00"), at("10:00", 2)))).toBe(
        "2030-05-01 10:00"
      );
      // a refused end stays on the row's day
      expect(berlin(endOnItsDay(day, at("16:00"), at("13:30", 2)))).toBe(
        "2030-05-01 13:30"
      );
    });

    it("endOnItsDay follows the wall-clock day across a clock change", () => {
      // Saturday 2030-03-30 23:00 to 01:30 on the day the clocks go forward at 02:00
      const day = new Date(2030, 2, 30);
      const end = endOnItsDay(
        day,
        new Date(2030, 2, 30, 23, 0),
        new Date(2030, 2, 30, 1, 30)
      );
      expect(berlin(end)).toBe("2030-03-31 01:30");
    });

    it("withEndOnItsDay changes only the end, and leaves a row without usable times alone", () => {
      const row = {
        id: 4,
        date: startOfDay(at("00:00")),
        begin: at("19:30"),
        end: at("00:00"),
      };
      const fixed = withEndOnItsDay(row);
      expect(berlin(fixed.end)).toBe("2030-05-02 00:00");
      expect(fixed.id).toBe(4);
      expect(berlin(row.end)).toBe("2030-05-01 00:00");
      const partial = { date: row.date, begin: undefined, end: row.end };
      expect(withEndOnItsDay(partial)).toBe(partial);
      expect(withEndsOnTheirDays(undefined)).toBeUndefined();
      expect(
        berlin((withEndsOnTheirDays([row]) as (typeof row)[])[0].end)
      ).toBe("2030-05-02 00:00");
    });

    it("formatDayForNote writes four-digit years in the order of the date field", () => {
      const d = new Date(2026, 11, 10);
      expect(formatDayForNote(d, "de")).toBe("10.12.2026");
      expect(formatDayForNote(d, "en")).toBe("10/12/2026");
    });
  });
});
