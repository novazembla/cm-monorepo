/**
 * Pins how `htmlToString` in `utils/htmlHelpers.ts` reads the parts of an HTML document
 * that are not plain body markup: `<noscript>` is parsed as markup (scripting off),
 * `<template>` content, comments, the doctype and `<head>` content give no text, text
 * before `<html>` and foster-parented table text land in the body, and a document
 * without a body (`<frameset>`) gives `null`. `html-to-text.test.ts` pins ordinary
 * body markup.
 */
import { describe, expect, it } from "vitest";
import { htmlToString } from "../../../src/utils/htmlHelpers";

describe("htmlToString outside plain body markup", () => {
  it("reads <noscript> content as markup, not as raw text", () => {
    expect(htmlToString("a<noscript><p>no <b>script</b></p></noscript>b")).toBe(
      "a no script b"
    );
    expect(htmlToString("<noscript>&lt;p&gt; &amp;</noscript>")).toBe("<p> &");
    expect(
      htmlToString(
        "<head><noscript><style>x{}</style></noscript></head><body>body</body>"
      )
    ).toBe("body");
  });

  it("gives no text for <template> content", () => {
    expect(htmlToString("a<template><p>tpl</p></template>b")).toBe("ab");
    expect(htmlToString("<head><template>in head</template></head>x")).toBe(
      "x"
    );
  });

  it("gives no text for comments and the doctype", () => {
    expect(htmlToString("a<!-- comment -->b")).toBe("ab");
    expect(htmlToString("<!DOCTYPE html><p>doc</p>")).toBe("doc");
  });

  it("gives no text for <head> content (<title>, <meta>)", () => {
    expect(
      htmlToString(
        '<html><head><title>Title</title><meta name="d" content="m"></head><body>Body text</body></html>'
      )
    ).toBe("Body text");
    expect(htmlToString("<title>T</title>after title")).toBe("after title");
  });

  it("puts text before <html> and stray table text into the body", () => {
    expect(htmlToString("text before <html><body>inside</body></html>")).toBe(
      "text before inside"
    );
    expect(htmlToString("<table>stray<tr><td>cell</td></tr>more</table>")).toBe(
      "straymore cell"
    );
  });

  it("returns null for a document without a body (<frameset>)", () => {
    expect(htmlToString("<frameset><frame src=x></frameset>")).toBeNull();
    expect(
      htmlToString("<head></head><frameset><noframes>nf</noframes></frameset>")
    ).toBeNull();
  });

  it("reads the text and CDATA inside <svg> and <math>", () => {
    expect(htmlToString("a<svg><![CDATA[x<y]]></svg>b")).toBe("ax<yb");
    expect(htmlToString("a<math><mi>x</mi></math>b")).toBe("axb");
  });

  it("reads deeply nested markup", () => {
    expect(
      htmlToString("<div>".repeat(5000) + "very deep" + "</div>".repeat(5000))
    ).toBe("very deep");
  });
});
