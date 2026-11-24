/**
 * Pure helpers that need the browser project:
 * - utils/translationHelper.ts imports the `~/config` barrel (Leaflet, React), which does not load
 *   in node;
 * - utils/htmlHelpers.ts › isEmptyHtml parses with DOMParser whenever it exists, which is always
 *   the case in the admin app (node takes a tag-stripping fallback, see
 *   `unit/components/html-helpers.test.ts`).
 *
 * The default language comes from the test env; the tests switch i18n to the other active language
 * to see the fallback. Nothing here uses an empty string as the current language's value.
 */
import { afterEach, describe, expect, it } from "vitest";
import i18n from "i18next";
import { present } from "../../support/narrow";
import { activeLanguages, defaultLanguage } from "~/config";
import {
  getMultilangSortedList,
  getMultilangValue,
} from "~/utils/translationHelper";
import { isEmptyHtml } from "~/utils/htmlHelpers";

const otherLanguage = present(
  activeLanguages.find((l) => l !== defaultLanguage),
  "an active language other than the default"
);

describe("translationHelper", () => {
  afterEach(async () => {
    await i18n.changeLanguage("en");
  });

  it("getMultilangValue falls back from the current language to the default language, then to 'Trans. not found' (AG-CM16)", async () => {
    await i18n.changeLanguage(otherLanguage);

    expect(
      getMultilangValue({
        [otherLanguage]: "current",
        [defaultLanguage]: "default",
      })
    ).toBe("current");
    expect(getMultilangValue({ [defaultLanguage]: "default" })).toBe("default");
    expect(getMultilangValue({ xx: "other" })).toBe(
      i18n.t("translationnotfound")
    );

    await i18n.changeLanguage("en");
    expect(getMultilangValue({ xx: "other" })).toBe("Trans. not found");
  });

  it("getMultilangSortedList sorts case-insensitively by the current language's value (AG-CM16)", async () => {
    const rows = [
      { id: 1, title: { de: "beta", en: "Zulu" } },
      { id: 2, title: { de: "Alpha", en: "yankee" } },
      { id: 3, title: { de: "Charlie", en: "X-ray" } },
    ];

    await i18n.changeLanguage("de");
    expect(getMultilangSortedList(rows, "title").map((r) => r.id)).toEqual([
      2, 1, 3,
    ]);

    await i18n.changeLanguage("en");
    expect(getMultilangSortedList(rows, "title").map((r) => r.id)).toEqual([
      3, 2, 1,
    ]);
    // the input is not reordered
    expect(rows.map((r) => r.id)).toEqual([1, 2, 3]);
  });
});

describe("isEmptyHtml in the browser", () => {
  it("treats '', <p></p> and <p>&nbsp;</p> as empty, and a paragraph with text as not empty (AG-CM17)", () => {
    expect(isEmptyHtml("")).toBe(true);
    expect(isEmptyHtml("<p></p>")).toBe(true);
    expect(isEmptyHtml("<p>&nbsp;</p>")).toBe(true);
    expect(isEmptyHtml("<p> <br></p>")).toBe(true);
    expect(isEmptyHtml("<p>Text</p>")).toBe(false);
  });
});
