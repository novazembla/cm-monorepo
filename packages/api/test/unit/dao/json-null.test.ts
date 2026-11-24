/**
 * The shared Json null step of the data layer: a `null` for a declared nullable Json column becomes
 * `Prisma.DbNull` (SQL NULL), everything else stays.
 *
 * Targets:
 * - packages/api/src/dao/model.ts › jsonNullToDbNull
 */
import { describe, expect, it } from "vitest";
import { Prisma } from "../../../src/generated/prisma/client";
import { jsonNullToDbNull } from "../../../src/dao/model";

describe("jsonNullToDbNull", () => {
  it("turns a null in a declared column into Prisma.DbNull", () => {
    const out = jsonNullToDbNull(
      { meta: null, socialMedia: null, title: "x" },
      ["meta", "socialMedia"]
    );

    expect(out.meta).toBe(Prisma.DbNull);
    expect(out.socialMedia).toBe(Prisma.DbNull);
    expect(out.title).toBe("x");
  });

  it("keeps objects, arrays and undefined", () => {
    const meta = { a: 1 };
    const out = jsonNullToDbNull({ meta, socialMedia: undefined, list: [1] }, [
      "meta",
      "socialMedia",
      "list",
    ]);

    expect(out.meta).toBe(meta);
    expect("socialMedia" in out && out.socialMedia === undefined).toBe(true);
    expect(out.list).toEqual([1]);
  });

  it("does not add a column that is not in the input", () => {
    expect("meta" in jsonNullToDbNull({ title: "x" }, ["meta"])).toBe(false);
  });

  it("does not change the input", () => {
    const input = { meta: null, title: "x" };
    jsonNullToDbNull(input, ["meta"]);

    expect(input).toEqual({ meta: null, title: "x" });
  });

  it("leaves undeclared keys and nested nulls alone", () => {
    const out = jsonNullToDbNull({ heroImage: null, meta: { inner: null } }, [
      "meta",
    ]);

    expect(out.heroImage).toBeNull();
    expect(out.meta).toEqual({ inner: null });
  });

  it("does nothing without declared columns", () => {
    expect(jsonNullToDbNull({ meta: null })).toEqual({ meta: null });
  });
});
