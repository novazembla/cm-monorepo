/**
 * The plain text the API makes from rich text for cards: the homepage highlights (location and
 * event description, tour teaser) and the `quickSearch` excerpt. Rule "Plain text from HTML keeps
 * its word breaks" (`docs/rules/contract.md`): each paragraph end, line break, list item, heading
 * and table cell becomes one space, so two sentences never run together.
 */
import { expectData } from "../../support/graphql-result";
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getFactories } from "../../support/db";
import { contentSetting } from "./helpers";

const HOMEPAGE = "query { homepage { highlights } }";
const QUICK_SEARCH = `query ($search: String!, $lang: String!, $modules: [String]) {
  quickSearch(search: $search, lang: $lang, modules: $modules) {
    module
    items { id excerpt }
  }
}`;

// one rich text per case and the card text it gives
const CASES = {
  paragraphs: {
    html: "<p>Seit vielen Jahren gehört Schloss Friedrichsfelde zu den festen Adressen der Lichtenberger Kulturlandschaft.</p><p>Das ist ein zweiter Paragraph der als Highlight nur mit einem Leerzeichen getrennt angezeigt werden sollte.</p>",
    text: "Seit vielen Jahren gehört Schloss Friedrichsfelde zu den festen Adressen der Lichtenberger Kulturlandschaft. Das ist ein zweiter Paragraph der als Highlight nur mit einem Leerzeichen getrennt angezeigt werden sollte.",
  },
  lineBreak: {
    html: "<p>Erster Satz.<br>Zweiter Satz.</p>",
    text: "Erster Satz. Zweiter Satz.",
  },
  list: {
    html: "<p>Angebote:</p><ul><li>Führungen</li><li>Konzerte &amp; Lesungen</li></ul>",
    text: "Angebote: Führungen Konzerte & Lesungen",
  },
};

interface HomepageData {
  homepage: {
    highlights: { type: string; teaser: unknown; description: unknown }[];
  };
}
interface QuickSearchData {
  quickSearch: { items: { id: number; excerpt: { de: string } }[] }[];
}

describe("plain text from HTML for cards", () => {
  it("homepage highlights keep a space between paragraphs, lines and list items", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const loc = await f.location({
      title: "Schloss",
      description: { de: CASES.paragraphs.html, en: CASES.list.html },
    });
    const event = await f.event({
      title: "Konzert",
      description: { de: CASES.lineBreak.html, en: CASES.paragraphs.html },
      dates: 2,
    });
    const tour = await f.tour({
      title: "Rundgang",
      teaser: { de: CASES.list.html, en: CASES.lineBreak.html },
    });
    await contentSetting("homepage", "highlights", [
      { type: "location", id: loc.id, item: { id: loc.id } },
      { type: "event", id: event.id, item: { id: event.id } },
      { type: "tour", id: tour.id, item: { id: tour.id } },
    ]);

    const res = await api.gql(HOMEPAGE);
    const resData = expectData<HomepageData>(res);

    expect(res.errors).toBeUndefined();
    const texts = resData.homepage.highlights.map(
      (h: { type: string; teaser: unknown; description: unknown }) => ({
        type: h.type,
        text: h.type === "tour" ? h.teaser : h.description,
      })
    );
    expect(texts).toEqual([
      {
        type: "location",
        text: { de: CASES.paragraphs.text, en: CASES.list.text },
      },
      {
        type: "event",
        text: { de: CASES.lineBreak.text, en: CASES.paragraphs.text },
      },
      {
        type: "tour",
        text: { de: CASES.list.text, en: CASES.lineBreak.text },
      },
    ]);
  });

  it("a long highlight description is cut after the word the limit falls in", async () => {
    const api = await startTestApi();
    const sentence = "Ein Satz mit Wörtern.";
    // 15 paragraphs of 21 characters: 329 characters with the spaces between them
    const html = Array.from({ length: 15 }, () => `<p>${sentence}</p>`).join(
      ""
    );
    const loc = await getFactories().location({
      title: "Lang",
      description: { de: html, en: html },
    });
    await contentSetting("homepage", "highlights", [
      { type: "location", id: loc.id, item: { id: loc.id } },
    ]);

    const res = await api.gql(HOMEPAGE);
    const resData = expectData<HomepageData>(res);

    expect(res.errors).toBeUndefined();
    const full = Array.from({ length: 15 }, () => sentence).join(" ");
    // the 300th character falls in a word; the cut keeps that word and drops the rest
    const cut = full.slice(0, 300 + full.slice(300).search(/\s/));
    expect(resData.homepage.highlights[0].description).toEqual({
      de: cut,
      en: cut,
    });
    expect(cut.length).toBeGreaterThan(300);
    expect(cut.endsWith(" ")).toBe(false);
  });

  it("search excerpts keep a space between paragraphs, lines and list items", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const events = [];
    for (const [i, c] of [
      CASES.paragraphs,
      CASES.lineBreak,
      CASES.list,
    ].entries())
      events.push(
        await f.event({
          title: `Zebrafest ${i}`,
          description: { de: c.html, en: c.html },
        })
      );

    const res = await api.gql(QUICK_SEARCH, {
      search: "zebrafest",
      lang: "de",
      modules: ["event"],
    });
    const resData = expectData<QuickSearchData>(res);

    expect(res.errors).toBeUndefined();
    const excerpts = Object.fromEntries(
      resData.quickSearch[0].items.map(
        (item: { id: number; excerpt: { de: string } }) => [
          item.id,
          item.excerpt.de,
        ]
      )
    );
    expect(events.map((e) => excerpts[e.id])).toEqual([
      CASES.paragraphs.text,
      CASES.lineBreak.text,
      CASES.list.text,
    ]);
  });
});
