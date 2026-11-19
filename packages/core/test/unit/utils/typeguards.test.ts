/**
 * `isParsableNumeric`: true only for numbers and strings that parse to a number.
 * The API package keeps its own copy of the type guards; both are checked.
 */
import { describe, expect, it } from "vitest";
import { typeguards } from "@culturemap/core";
import * as apiTypeguards from "../../../../api/src/utils/typeguards";

const NUMERIC = [0, 12, -3.5, "12", "-7", "3.14", " 42 "];
const NOT_NUMERIC = ["abc", "foo12", "", "   ", null, undefined, Number.NaN, {}];

const verdicts = (fn: (v: unknown) => boolean, values: unknown[]) => values.map((v) => [v, fn(v)]);

describe("isParsableNumeric", () => {
  it("accepts numbers and numeric strings (core)", () => {
    expect(verdicts(typeguards.isParsableNumeric, NUMERIC)).toEqual(NUMERIC.map((v) => [v, true]));
  });

  it("[BUG] F41 isParsableNumeric rejects non-numeric strings (core)", () => {
    expect(verdicts(typeguards.isParsableNumeric, NOT_NUMERIC)).toEqual(NOT_NUMERIC.map((v) => [v, false]));
  });

  it("[BUG] F41 isParsableNumeric rejects non-numeric strings (api copy)", () => {
    expect(verdicts(apiTypeguards.isParsableNumeric, NOT_NUMERIC)).toEqual(NOT_NUMERIC.map((v) => [v, false]));
  });
});
