/**
 * utils/htmlHelpers.ts › isEmptyHtml in node. Node has no DOMParser, so the helper takes its
 * tag-stripping fallback (the same branch `fast` selects); the DOMParser branch the admin app runs
 * is covered in `browser/components/translation-helpers.browser.test.tsx`.
 * Imports the leaf file directly (the ~/utils barrel pulls ~/config and the UI stack).
 */
import { describe, expect, it } from "vitest";
import { isEmptyHtml } from "~/utils/htmlHelpers";

describe("isEmptyHtml without DOMParser", () => {
  it("treats '' and <p></p> as empty (AG-CM17)", () => {
    expect(typeof DOMParser).toBe("undefined");
    expect(isEmptyHtml("")).toBe(true);
    expect(isEmptyHtml("<p></p>")).toBe(true);
    expect(isEmptyHtml("<p> </p><p></p>")).toBe(true);
  });

  it("treats a value that is not a string as empty, and text in a paragraph as not empty (AG-CM17)", () => {
    expect(isEmptyHtml(undefined as unknown as string)).toBe(true);
    expect(isEmptyHtml(42 as unknown as string)).toBe(true);
    expect(isEmptyHtml("<p>Text</p>")).toBe(false);
    expect(isEmptyHtml("<p>Text</p>", true)).toBe(false);
  });
});
