/**
 * HTML → plain text helpers in `src/utils/htmlHelpers.ts` (used for text cells of the
 * exports). Line breaks and paragraph ends become newlines.
 */
import { describe, expect, it } from "vitest";
import { convertToHtml, htmlToText } from "../../../src/utils/htmlHelpers";

describe("htmlToText", () => {
  it("[BUG] F40 every <br> becomes a newline", () => {
    expect(htmlToText("a<br>b<br>c<br/>d<br/>e")).toBe("a\nb\nc\nd\ne");
  });

  it("[BUG] F40 every </p> becomes a blank line", () => {
    expect(htmlToText("<p>a</p><p>b</p><p>c</p>")).toBe("a\n\nb\n\nc");
  });

  it("a single <br> and a single paragraph are converted", () => {
    expect(htmlToText("a<br>b")).toBe("a\nb");
    expect(htmlToText("<p>a</p>")).toBe("a");
  });
});

describe("convertToHtml", () => {
  it("converts every newline and every blank line", () => {
    expect(convertToHtml("a\nb\nc\n\nd\n\ne")).toBe(
      "<p>a<br>b<br>c</p><p>d</p><p>e</p>"
    );
  });
});
