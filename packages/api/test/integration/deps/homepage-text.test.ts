/**
 * Pins the plain text the `homepage` query gives for `missionStatement` and `metaDesc`
 * (`schema/homepage.ts`: `htmlToText` per language over the stored HTML) for one fixture
 * with nested tags, one `<br>`, one `</p>`, entities, a `<script>` and a `<style>`.
 * `content/search-map-homepage-api.test.ts` pins two plain paragraphs; this file adds the
 * input a parser upgrade could read differently. Settings rows are stored as the admin
 * settings form stores them (`value: { json }`).
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { contentSetting } from "../content/helpers";

const HOMEPAGE = "query { homepage { missionStatement metaDesc } }";

describe("homepage text from HTML settings", () => {
  it("returns the mission statement and meta description as today's plain text", async () => {
    const api = await startTestApi();
    await contentSetting("homepage", "missionStatement", {
      de: "<p>Unser <b>Leitbild</b> &amp; Ziel:<br>Kunst f&uuml;r&nbsp;alle &#8211; jetzt</p>",
      en: "<div><p>Our <i>mission</i></p><script>track()</script></div>",
    });
    await contentSetting("homepage", "metaDesc", {
      de: "Kultur &lt;in&gt; Berlin &#x263A;",
      en: "<p>open <b>bold <style>b{}</style>end",
    });

    const res = await api.gql(HOMEPAGE);

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({
      homepage: {
        missionStatement: {
          de: "Unser Leitbild & Ziel:\nKunst für alle – jetzt",
          en: "Our mission\n\ntrack()",
        },
        metaDesc: {
          de: "Kultur <in> Berlin ☺",
          en: "open bold b{}end",
        },
      },
    });
  });
});
