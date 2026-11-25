/**
 * Pins the plain text `utils/htmlHelpers.ts` makes from HTML today (`htmlToString` parses
 * with jsdom and reads `body.textContent`; `htmlToText` adds newlines for one `<br>` and
 * one `</p>`). Used by the homepage `missionStatement`/`metaDesc` resolvers and the export
 * text cells, so a parser upgrade that changes the text shows here.
 * `unit/scripts/html-helpers.test.ts` already pins one `<br>` and one paragraph for
 * `htmlToText`; inputs here hold at most one `<br>` and one `</p>` for `htmlToText`
 * (more of them is a known bug with its own test).
 */
import { describe, expect, it } from "vitest";
import { htmlToString, htmlToText } from "../../../src/utils/htmlHelpers";

describe("htmlToString", () => {
  it("joins the text of nested and adjacent paragraphs without separators", () => {
    expect(htmlToString("<p>outer <p>inner</p> tail</p>")).toBe(
      "outer inner tail"
    );
    expect(htmlToString("<div><p>a <b>bold <i>it</i></b></p></div>")).toBe(
      "a bold it"
    );
    expect(htmlToString("<p>Mission &amp; vision</p><p>second</p>")).toBe(
      "Mission & visionsecond"
    );
  });

  it("drops a <br> without a space", () => {
    expect(htmlToString("a<br>b")).toBe("ab");
  });

  it("decodes named and numeric entities, &nbsp; as U+00A0", () => {
    expect(
      htmlToString(
        "x &amp; y&nbsp;z &uuml;ber &#228;&#x2013;&#8364; &lt;tag&gt;"
      )
    ).toBe("x & y z über ä–€ <tag>");
  });

  it("keeps the text of an inline <script> and of a <style>", () => {
    expect(
      htmlToString("before<script>var x = '<p>hidden</p>';</script>after")
    ).toBe("beforevar x = '<p>hidden</p>';after");
    expect(htmlToString("before<style>p { color: red; }</style>after")).toBe(
      "beforep { color: red; }after"
    );
  });

  it("drops a <script src> without loading it", () => {
    expect(htmlToString('before<script src="/x.js"></script>after')).toBe(
      "beforeafter"
    );
  });

  it("reads malformed HTML: unclosed and stray closing tags", () => {
    expect(htmlToString("<p>open <b>bold <i>both")).toBe("open bold both");
    expect(htmlToString("<p>open <b>bold <i>both</p>tail")).toBe(
      "open bold bothtail"
    );
    expect(htmlToString("<div>a</span>b</div></p>c")).toBe("abc");
  });

  it("returns an empty string for an empty string", () => {
    expect(htmlToString("")).toBe("");
  });
});

describe("htmlToText", () => {
  it("keeps nested inline text and turns one <br> inside a paragraph into a newline", () => {
    expect(htmlToText("<div><p>a <b>bold <i>it</i></b></p></div>")).toBe(
      "a bold it"
    );
    expect(htmlToText("<p>Intro <b>bold</b><br>line two</p>")).toBe(
      "Intro bold\nline two"
    );
  });

  it("decodes entities, &nbsp; as U+00A0", () => {
    expect(
      htmlToText("x &amp; y&nbsp;z &uuml;ber &#228;&#x2013;&#8364; &lt;tag&gt;")
    ).toBe("x & y z über ä–€ <tag>");
  });

  it("keeps the text of an inline <script> and of a <style>, drops a <script src>", () => {
    expect(htmlToText("before<script>var x = 1;</script>after")).toBe(
      "beforevar x = 1;after"
    );
    expect(htmlToText("before<style>p { color: red; }</style>after")).toBe(
      "beforep { color: red; }after"
    );
    expect(htmlToText('before<script src="/x.js"></script>after')).toBe(
      "beforeafter"
    );
  });

  it("reads malformed HTML: unclosed tags and a stray </p>", () => {
    expect(htmlToText("<p>open <b>bold <i>both")).toBe("open bold both");
    expect(htmlToText("<div>a</span>b</div></p>c")).toBe("ab\n\nc");
  });

  it("returns an empty string for an empty string", () => {
    expect(htmlToText("")).toBe("");
  });
});
