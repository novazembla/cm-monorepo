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
import type { AnyObjectSchema } from "yup";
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
  (globalThis as any).DOMParser ??= new JSDOM("").window.DOMParser;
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
  highlights: [1],
});

describe("Dashboard validation schema", () => {
  it("has exactly these fields", () => {
    expect(Object.keys(Dashboard.fields).sort()).toEqual([
      "highlights",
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
        message: "validation.string.max",
      });
    }
  });

  it("highlights: an empty list is refused, one entry is valid, an untouched list is valid", async () => {
    expect(
      await outcomeAt(Dashboard, "highlights", { ...base(), highlights: [] })
    ).toEqual(expectedOutcome("arrayMin", "highlights"));
    expect(
      await outcomeAt(Dashboard, "highlights", { ...base(), highlights: [1] })
    ).toBe("valid");
    expect(
      await outcomeAt(Dashboard, "highlights", {
        ...base(),
        highlights: [1, 2, 3],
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

  it("an empty form reports the default language's statement only", async () => {
    const err: any = await Dashboard.validate(
      { highlights: [1] },
      { abortEarly: false }
    ).catch((e) => e);
    expect([...new Set<string>(err.inner.map((e: any) => e.path))]).toEqual([
      `missionStatement_${defaultLanguage}`,
    ]);
  });
});
