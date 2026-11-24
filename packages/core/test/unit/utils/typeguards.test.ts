/**
 * `isParsableNumeric`: true only for numbers and strings that parse to a number.
 */
import { describe, expect, it } from "vitest";
import { typeguards } from "@culturemap/core";

const NUMERIC = [0, 12, -3.5, "12", "-7", "3.14", " 42 "];
const NOT_NUMERIC = [
  "abc",
  "foo12",
  "12abc",
  "",
  "   ",
  null,
  undefined,
  Number.NaN,
  {},
];

const verdicts = (fn: (v: unknown) => boolean, values: unknown[]) =>
  values.map((v) => [v, fn(v)]);

describe("isParsableNumeric", () => {
  it("accepts numbers and numeric strings", () => {
    expect(verdicts(typeguards.isParsableNumeric, NUMERIC)).toEqual(
      NUMERIC.map((v) => [v, true])
    );
  });

  it("rejects non-numeric strings and other values", () => {
    expect(verdicts(typeguards.isParsableNumeric, NOT_NUMERIC)).toEqual(
      NOT_NUMERIC.map((v) => [v, false])
    );
  });
});
