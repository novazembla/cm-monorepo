/**
 * Dashboard form validation (modules/DashBoard/forms/validationSchema.ts): the mission statement per
 * language (required, at most 250 characters of text, in the default language) and the highlights list
 * (at least one entry).
 *
 * Every field is probed with "", null, " ", 0 and "untouched" (never set); see
 * test/support/schema-matrix.ts for the expected messages. The schema imports the `~/config` barrel
 * (UI stack); it is replaced by the leaf modules with the languages and the yup rules.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { JSDOM } from "jsdom";
import type { AnyObjectSchema, ValidationError } from "yup";
import {
  ROWS,
  expectField,
  outcomeAt,
  expectedOutcome,
} from "../../support/schema-matrix";

vi.mock("~/config", async () => ({
  ...(await vi.importActual<Record<string, unknown>>(
    "~/config/internationalization"
  )),
  ...(await vi.importActual<Record<string, unknown>>("~/config/validation")),
}));

let Dashboard: AnyObjectSchema;
let defaultLanguage: string;
let otherLanguage: string;

beforeAll(async () => {
  (globalThis as unknown as { DOMParser?: unknown }).DOMParser ??= new JSDOM(
    ""
  ).window.DOMParser;
  await import("~/config/translations");
  ({ defaultLanguage } = await import("~/config/internationalization"));
  otherLanguage = defaultLanguage === "de" ? "en" : "de";
  ({ ModuleDashboardSchema: Dashboard } = await import(
    "~/modules/DashBoard/forms/validationSchema"
  ));
});

const base = () => ({
  missionStatement_de: "<p>Mission</p>",
  missionStatement_en: "<p>Mission</p>",
  highlights: [{ type: "event", id: 12 }],
  missionStatementPage: { id: 8, label: "Imprint" },
});

describe("Dashboard validation schema", () => {
  it("has exactly these fields", () => {
    expect(Object.keys(Dashboard.fields).sort()).toEqual([
      "highlights",
      "missionStatementPage",
      "missionStatement_de",
      "missionStatement_en",
    ]);
  });

  it("the mission statement of the default language is required (visible text)", async () => {
    await expectField(
      Dashboard,
      `missionStatement_${defaultLanguage}`,
      base(),
      ROWS.requiredHtml
    );
  });

  it("the mission statement of the other language is optional", async () => {
    await expectField(
      Dashboard,
      `missionStatement_${otherLanguage}`,
      base(),
      ROWS.optionalString
    );
  });

  it("a mission statement may hold 250 characters of text but not 251, in both languages", async () => {
    for (const lang of [defaultLanguage, otherLanguage]) {
      const path = `missionStatement_${lang}`;
      expect(
        await outcomeAt(Dashboard, path, {
          ...base(),
          [path]: `<p>${"x".repeat(250)}</p>`,
        }),
        path
      ).toBe("valid");
      expect(
        await outcomeAt(Dashboard, path, {
          ...base(),
          [path]: `<p>${"x".repeat(251)}</p>`,
        }),
        path
      ).toEqual({
        path,
        message: {
          key: "validation.string.max",
          values: { path, max: 250 },
        },
      });
    }
  });

  it("highlights: an empty list is refused, one entry is valid, an untouched list is valid", async () => {
    expect(
      await outcomeAt(Dashboard, "highlights", { ...base(), highlights: [] })
    ).toEqual(expectedOutcome("arrayMin", "highlights"));
    expect(
      await outcomeAt(Dashboard, "highlights", {
        ...base(),
        highlights: [{ type: "event", id: 12 }],
      })
    ).toBe("valid");
    expect(
      await outcomeAt(Dashboard, "highlights", {
        ...base(),
        highlights: [
          { type: "event", id: 12 },
          { type: "location", id: 21 },
          { type: "tour", id: 31 },
        ],
      })
    ).toBe("valid");
    expect(
      await outcomeAt(Dashboard, "highlights", {
        ...base(),
        highlights: undefined,
      })
    ).toBe("valid");
  });

  it("highlights: a value that is no list is a type error", async () => {
    expect(
      await outcomeAt(Dashboard, "highlights", { ...base(), highlights: null }),
      "null"
    ).toMatchObject({ path: "highlights" });
    for (const value of ["", " ", 0])
      expect(
        await outcomeAt(Dashboard, "highlights", {
          ...base(),
          highlights: value,
        }),
        String(value)
      ).toEqual({
        path: "highlights",
        message: {
          key: "validation.mixed.notType",
          values: { path: "highlights", type: "array" },
        },
      });
  });

  it("highlights: a row without an item is refused with the required message at that row's item", async () => {
    const err: ValidationError = await Dashboard.validate(
      {
        ...base(),
        highlights: [{ type: "event", id: 12 }, { type: "event" }],
      },
      { abortEarly: false }
    ).catch((e) => e);
    expect(err.inner.map((e) => [e.path, e.message])).toEqual([
      ["highlights[1].item", "validation.mixed.required"],
    ]);
  });

  it("missionStatementPage: a chosen page is valid; an empty field, a cleared page and an untouched field are required", async () => {
    expect(await outcomeAt(Dashboard, "missionStatementPage", base())).toBe(
      "valid"
    );
    for (const value of [undefined, null, "", {}, { label: "x" }])
      expect(
        await outcomeAt(Dashboard, "missionStatementPage", {
          ...base(),
          missionStatementPage: value,
        }),
        JSON.stringify(value)
      ).toEqual({
        path: "missionStatementPage",
        message: "validation.mixed.required",
      });
  });

  it("an empty form reports the default language's statement and the mission statement page", async () => {
    const err: ValidationError = await Dashboard.validate(
      { highlights: [{ type: "event", id: 12 }] },
      { abortEarly: false }
    ).catch((e) => e);
    expect([...new Set(err.inner.map((e) => e.path))].sort()).toEqual(
      ["missionStatementPage", `missionStatement_${defaultLanguage}`].sort()
    );
  });
});
