/**
 * The translations module maps `{ title: { de, en } }` to the columns `title_de`, `title_en`.
 *
 * Targets:
 * - packages/api/src/translations/index.ts › mapJsonToTranslatedColumns
 * - packages/api/src/utils/tools.ts › isObject
 */
import { describe, expect, it } from "vitest";
import { mapJsonToTranslatedColumns } from "../../../src/translations";
import { isObject } from "../../../src/utils";

describe("mapJsonToTranslatedColumns", () => {
  it("copies every string a language carries, an empty string too", () => {
    expect(
      mapJsonToTranslatedColumns(
        { title: { de: "", en: "Title" }, isFree: true },
        ["title"]
      )
    ).toEqual({
      title_de: "",
      title_en: "Title",
      isFree: true,
    });
  });

  it("leaves out a language that is missing, null or not a string", () => {
    expect(
      mapJsonToTranslatedColumns({ title: { de: "Titel" } }, ["title"])
    ).toEqual({ title_de: "Titel" });
    expect(
      mapJsonToTranslatedColumns({ title: { de: null, en: 3 } }, ["title"])
    ).toEqual({});
  });

  it("works on objects without a prototype (inline GraphQL literals)", () => {
    const title = Object.assign(Object.create(null), { de: "Inline", en: "" });
    const data = Object.assign(Object.create(null), { title, isFree: false });

    expect(mapJsonToTranslatedColumns(data, ["title"])).toEqual({
      title_de: "Inline",
      title_en: "",
      isFree: false,
    });
  });

  it("never changes the caller's object", () => {
    const input = { title: { de: "", en: "Title" }, slug: null, isFree: true };
    const copy = structuredClone(input);

    const out = mapJsonToTranslatedColumns(input, ["title", "slug"]);

    expect(input).toEqual(copy);
    expect(out).not.toBe(input);
    expect("title" in out || "slug" in out).toBe(false);
  });

  it("drops a translated column that is not an object and leaves other columns alone", () => {
    expect(
      mapJsonToTranslatedColumns({ title: "plain", other: { de: "x" } }, [
        "title",
      ])
    ).toEqual({ other: { de: "x" } });
  });
});

describe("isObject", () => {
  it("accepts plain objects and objects without a prototype, nothing else", () => {
    expect(isObject({})).toBe(true);
    expect(isObject(Object.create(null))).toBe(true);
    expect(isObject([])).toBe(false);
    expect(isObject(null)).toBe(false);
    expect(isObject("x")).toBe(false);
    expect(isObject(new Date())).toBe(false);
  });
});
