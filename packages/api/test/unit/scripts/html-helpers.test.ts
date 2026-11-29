/**
 * HTML → plain text helpers in `src/utils/htmlHelpers.ts`. Rule "Plain text from HTML keeps its
 * word breaks" (`docs/rules/contract.md`): `htmlToString` / `htmlToTrimmedString` give one line
 * for cards and excerpts, `htmlToText` keeps line breaks for exports and the mission statement.
 */
import { describe, expect, it } from "vitest";
import {
  convertToHtml,
  htmlTextLength,
  htmlToString,
  htmlToText,
  htmlToTrimmedString,
} from "../../../src/utils/htmlHelpers";

describe("htmlToString (one line)", () => {
  it("every paragraph end, line break, list item, heading and table cell becomes one space", () => {
    expect(htmlToString("<p>Erster Satz.</p><p>Zweiter Satz.</p>")).toBe(
      "Erster Satz. Zweiter Satz."
    );
    expect(htmlToString("Eins.<br>Zwei.<br/>Drei.")).toBe("Eins. Zwei. Drei.");
    expect(
      htmlToString("<ul><li>a</li><li>b</li></ul><ol><li>c</li></ol>")
    ).toBe("a b c");
    expect(htmlToString("<h2>Titel</h2><p>Text</p><h3>Mehr</h3>")).toBe(
      "Titel Text Mehr"
    );
    expect(
      htmlToString(
        "<table><tr><td>a</td><td>b</td></tr><tr><th>c</th></tr></table>"
      )
    ).toBe("a b c");
    expect(
      htmlToString("<div>a</div><div>b</div><blockquote>c</blockquote>")
    ).toBe("a b c");
  });

  it("a block that starts right after text is a break too", () => {
    expect(htmlToString("<p>Angebote:<ul><li>Führungen</li></ul></p>")).toBe(
      "Angebote: Führungen"
    );
    expect(htmlToString("Text<p>Absatz</p>")).toBe("Text Absatz");
  });

  it("inline elements join without a space", () => {
    expect(htmlToString("<p>Kultur<b>karte</b> <i>Lichten</i>berg</p>")).toBe(
      "Kulturkarte Lichtenberg"
    );
  });

  it("collapses whitespace to one space, decodes entities, keeps &nbsp; and trims", () => {
    expect(htmlToString("  <p>\n  a \t  b\n</p>\n\n<p> c </p>  ")).toBe(
      "a b c"
    );
    expect(htmlToString("<p>x &amp; y&nbsp;z</p><p>&lt;tag&gt;</p>")).toBe(
      "x & y\u00a0z <tag>"
    );
  });
});

describe("htmlToTrimmedString", () => {
  it("gives the one-line text and cuts after the word the limit falls in", () => {
    expect(htmlToTrimmedString("<p>Ein Satz.</p><p>Noch einer.</p>", 300)).toBe(
      "Ein Satz. Noch einer."
    );
    expect(htmlToTrimmedString("<p>abc def</p><p>ghi</p>", 5)).toBe("abc def");
    expect(htmlToTrimmedString("<p>abc</p><p>def</p>", 3)).toBe("abc");
    expect(htmlToTrimmedString("<p>abcdef</p>", 3)).toBe("abcdef");
  });

  it("gives an empty string for anything that is not a non-empty string", () => {
    expect(htmlToTrimmedString("", 10)).toBe("");
    expect(htmlToTrimmedString(null, 10)).toBe("");
    expect(htmlToTrimmedString({ de: "x" }, 10)).toBe("");
  });
});

describe("htmlTextLength", () => {
  it("counts the characters of the text nodes, not the tags", () => {
    expect(htmlTextLength("<p>ab</p><p>c<br>d</p>")).toBe(4);
    expect(htmlTextLength("<p>x &amp; y</p>")).toBe(5);
  });
});

describe("htmlToText", () => {
  it("F40 every <br> becomes a newline", () => {
    expect(htmlToText("a<br>b<br>c<br/>d<br/>e")).toBe("a\nb\nc\nd\ne");
  });

  it("F40 every </p> becomes a blank line", () => {
    expect(htmlToText("<p>a</p><p>b</p><p>c</p>")).toBe("a\n\nb\n\nc");
  });

  it("list items, headings and other blocks start a new line", () => {
    expect(
      htmlToText("<p>Angebote:</p><ul><li>Führungen</li><li>Konzerte</li></ul>")
    ).toBe("Angebote:\n\nFührungen\nKonzerte");
    expect(htmlToText("<h2>Titel</h2><p>Text</p>")).toBe("Titel\n\nText");
    expect(htmlToText("<div>a</div><div>b</div>")).toBe("a\nb");
    expect(htmlToText("Text<ul><li>a</li></ul>")).toBe("Text\na");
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
