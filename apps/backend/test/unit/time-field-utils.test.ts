/**
 * WP6 unit: masked HH:MM input helpers used by the event dates table
 * (components/forms/time-field-utils.ts, TimeField).
 */
import { describe, expect, it } from "vitest";
import {
  formatTimeItem,
  validateTimeAndCursor,
} from "~/components/forms/time-field-utils";

describe("formatTimeItem", () => {
  it("pads or cuts a time part to two characters", () => {
    expect(formatTimeItem(undefined)).toBe("00");
    expect(formatTimeItem("1")).toBe("10");
    expect(formatTimeItem(7)).toBe("70");
    expect(formatTimeItem("123")).toBe("12");
  });
});

describe("validateTimeAndCursor", () => {
  it("accepts a valid time and keeps the cursor", () => {
    expect(validateTimeAndCursor(false, "09:45", "10:00", ":", 5)).toEqual([
      "09:45",
      5,
    ]);
  });

  it("caps an hour of 24–29 at 23 when the previous hour did not start with 2", () => {
    expect(validateTimeAndCursor(false, "25:00", "10:00", ":", 2)).toEqual([
      "23:00",
      2,
    ]);
  });

  it("keeps the previous hour when the first digit is above 2 and moves the cursor back", () => {
    expect(validateTimeAndCursor(false, "31:00", "10:00", ":", 1)).toEqual([
      "10:00",
      0,
    ]);
  });

  it("keeps the previous 2x hour when the second digit would make it above 23", () => {
    expect(validateTimeAndCursor(false, "24:00", "21:00", ":", 2)).toEqual([
      "21:00",
      0,
    ]);
  });

  it("keeps the previous minutes (and seconds) when their first digit is above 5", () => {
    expect(validateTimeAndCursor(false, "12:75", "12:30", ":", 4)).toEqual([
      "12:30",
      3,
    ]);
    expect(validateTimeAndCursor(true, "12:30:59", "12:30:15", ":", 7)).toEqual(
      ["12:30:59", 7]
    );
    expect(validateTimeAndCursor(true, "12:30:71", "12:30:15", ":", 7)).toEqual(
      ["12:30:15", 6]
    );
  });
});
