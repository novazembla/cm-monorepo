/**
 * The dev seed's date row: where an end that is not after the begin lands.
 *
 * Target: packages/api/src/db/seed/dev/lib.ts (dateRow)
 */
import { describe, expect, it } from "vitest";
import { dateRow } from "../../../src/db/seed/dev/lib";

const DAY = "2030-07-01";
const NEXT = "2030-07-02";

describe("dateRow end day", () => {
  it("an end equal to the begin stays on the same day", () => {
    const r = dateRow(DAY, "19:00", "19:00");
    expect(r.end.getTime()).toBe(r.begin.getTime());
  });

  it("22:00 - 01:30 ends on the next day", () => {
    const r = dateRow(DAY, "22:00", "01:30");
    expect(r.begin.getTime()).toBe(
      dateRow(DAY, "22:00", "23:00").begin.getTime()
    );
    expect(r.end.getTime()).toBe(
      dateRow(NEXT, "01:30", "02:00").begin.getTime()
    );
  });

  it("21:00 - 00:00 ends at midnight of the next day", () => {
    const r = dateRow(DAY, "21:00", "00:00");
    expect(r.end.getTime()).toBe(
      dateRow(NEXT, "00:00", "01:00").begin.getTime()
    );
  });

  it("16:00 - 13:30 is a mistake in the seed and throws", () => {
    expect(() => dateRow(DAY, "16:00", "13:30")).toThrow();
  });
});
