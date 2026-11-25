/**
 * utils/htmlHelpers.ts › htmlToText in node (no `window`, so the tags are stripped with a
 * regular expression). Line breaks and paragraph ends become newlines.
 */
import { describe, expect, it } from "vitest";
import { htmlToText } from "~/utils/htmlHelpers";

describe("htmlToText", () => {
  it("every <br> becomes a newline", () => {
    expect(htmlToText("a<br>b<br>c<br/>d<br/>e")).toBe("a\nb\nc\nd\ne");
  });

  it("every </p> becomes a blank line", () => {
    expect(htmlToText("<p>a</p><p>b</p><p>c</p>")).toBe("a\n\nb\n\nc");
  });

  it("a single <br> and a single paragraph are converted", () => {
    expect(htmlToText("a<br>b")).toBe("a\nb");
    expect(htmlToText("<p>a</p>")).toBe("a");
  });
});
