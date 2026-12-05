/**
 * Public search paths: `quickSearch` and `GET /geojson?s=`.
 * Only published content, every active language per item, and no internal data in the output.
 * Every `/geojson` request here filters with `s=`, so none of them reads or fills the
 * route's cache of the unfiltered map.
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../../support/api";
import { getFactories, testDb } from "../../../support/db";
import { PublishStatus } from "../../../support/factories";
import { contentPage, contentTour } from "../../content/helpers";
import { expectData, expectFound } from "../../../support/graphql-result";

const QUICK_SEARCH = /* GraphQL */ `
  query quickSearch($search: String!, $lang: String!, $modules: [String]) {
    quickSearch(search: $search, lang: $lang, modules: $modules) {
      module
      totalCount
      items { id type title slug }
    }
  }
`;

const QUICK_SEARCH_ALL_FIELDS = /* GraphQL */ `
  query quickSearch($search: String!, $lang: String!, $modules: [String]) {
    quickSearch(search: $search, lang: $lang, modules: $modules) {
      module
      totalCount
      items {
        id type title slug excerpt countTourStops
        geopoint { lat lng }
        dates { id date begin end }
        locations { id title slug meta }
        terms { id name }
        primaryTerms { id name }
        heroImage { id meta }
      }
    }
  }
`;

const ALL_MODULES = ["location", "event", "page", "tour"];

type Item = { id: number; type: string; title: Record<string, string | null> };
type Result = { module: string; items: Item[] };
interface QuickSearchData {
  quickSearch: Result[];
}

const itemKeys = (data: { quickSearch?: Result[] } | null | undefined) =>
  (data?.quickSearch ?? [])
    .flatMap((r) => r.items.map((i) => `${i.type}_${i.id}`))
    .sort();

const geoIds = async (url: string) => {
  const res = await fetch(url);
  expect(res.status).toBe(200);
  const body = (await res.json()) as {
    features: { properties: { id: string } }[];
  };
  return body.features.map((f) => f.properties.id).sort();
};

const SUGGESTION_META = {
  isSuggestion: true,
  suggestionSubmittersEmail: "submitter@private.test.local",
};

describe("quickSearch and /geojson: published content only", () => {
  it("an unpublished location matching the search word appears in neither quickSearch nor /geojson?s=", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const published = await f.location({
      title: "Okapigalerie Eins",
      status: PublishStatus.PUBLISHED,
    });
    const hidden = [];
    for (const status of [
      PublishStatus.DRAFT,
      PublishStatus.FORREVIEW,
      PublishStatus.TRASHED,
      PublishStatus.SUGGESTION,
    ]) {
      hidden.push(
        await f.location({ title: `Okapigalerie ${status}`, status })
      );
    }
    expect(hidden).toHaveLength(4);

    const res = await api.gql<QuickSearchData>(QUICK_SEARCH, {
      search: "okapigalerie",
      lang: "de",
      modules: ["location"],
    });
    expect(res.errors).toBeUndefined();
    expect(itemKeys(res.data)).toEqual([`location_${published.id}`]);

    expect(await geoIds(`${api.url}/geojson?s=okapigalerie`)).toEqual([
      `loc-${published.id}`,
    ]);
  });

  it("unpublished events, pages and tours matching the search word are left out of quickSearch", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const ev = await f.event({ title: "Okapi Konzert" });
    await f.event({ title: "Okapi Entwurf", status: PublishStatus.DRAFT });
    const page = await contentPage({ title: "Okapi Seite" });
    await contentPage({
      title: "Okapi Seitenentwurf",
      status: PublishStatus.DRAFT,
    });
    const tour = await contentTour({ title: "Okapi Tour" });
    await contentTour({
      title: "Okapi Tourentwurf",
      status: PublishStatus.FORREVIEW,
    });

    const res = await api.gql<QuickSearchData>(QUICK_SEARCH, {
      search: "okapi",
      lang: "de",
      modules: ["event", "page", "tour"],
    });
    expect(res.errors).toBeUndefined();
    expect(itemKeys(res.data)).toEqual(
      [`event_${ev.id}`, `page_${page.id}`, `tour_${tour.id}`].sort()
    );
  });
});

describe("quickSearch languages", () => {
  it('quickSearch(lang: "en") returns title.de and title.en for each item', async () => {
    const api = await startTestApi();
    const f = getFactories();
    const loc = await f.location({ title: "Zebra Galerie" });
    await testDb().location.update({
      where: { id: loc.id },
      data: { title_en: "Zebra Gallery" },
    });
    const ev = await f.event({
      title: { de: "Zebra Konzert", en: "Zebra Concert" },
    });
    const page = await contentPage({ title: "Zebra Seite" });
    await testDb().page.update({
      where: { id: page.id },
      data: { title_en: "Zebra Page" },
    });
    const tour = await contentTour({ title: "Zebra Rundgang" });
    await testDb().tour.update({
      where: { id: tour.id },
      data: { title_en: "Zebra Walk" },
    });

    const res = await api.gql<QuickSearchData>(QUICK_SEARCH, {
      search: "zebra",
      lang: "en",
      modules: ALL_MODULES,
    });
    expect(res.errors).toBeUndefined();
    const titles = Object.fromEntries(
      expectData<QuickSearchData>(res).quickSearch.flatMap((r) =>
        r.items.map((i) => [`${i.type}_${i.id}`, i.title])
      )
    );
    expect(titles).toEqual({
      [`location_${loc.id}`]: { de: "Zebra Galerie", en: "Zebra Gallery" },
      [`event_${ev.id}`]: { de: "Zebra Konzert", en: "Zebra Concert" },
      [`page_${page.id}`]: { de: "Zebra Seite", en: "Zebra Page" },
      [`tour_${tour.id}`]: { de: "Zebra Rundgang", en: "Zebra Walk" },
    });
  });
});

describe("quickSearch and /geojson output", () => {
  it("anonymous quickSearch items contain no meta (no location meta, no image meta)", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const loc = await f.location({ title: "Gnu Halle" });
    await testDb().location.update({
      where: { id: loc.id },
      data: { meta: SUGGESTION_META },
    });
    const ev = await f.event({
      title: "Gnu Abend",
      locationIds: [loc.id],
      heroImage: true,
    });
    const evRow = expectFound(
      await testDb().event.findUnique({ where: { id: ev.id } }),
      "evRow"
    );
    await testDb().image.update({
      where: { id: expectFound(evRow.heroImageId, "evRow.heroImageId") },
      data: {
        meta: {
          mimeType: "image/jpeg",
          originalFilePath: "/srv/private/gnu.jpg",
          uploadFolder: "/img/2030/1",
        },
      },
    });
    await contentPage({ title: "Gnu Seite" });
    await contentTour({ title: "Gnu Tour" });

    const res = await api.gql<QuickSearchData>(QUICK_SEARCH_ALL_FIELDS, {
      search: "gnu",
      lang: "de",
      modules: ALL_MODULES,
    });
    expect(res.errors).toBeUndefined();
    const results = res.data?.quickSearch as (Result & {
      items: Record<string, unknown>[];
    })[];
    expect(results.map((r) => r.module).sort()).toEqual(
      [...ALL_MODULES].sort()
    );
    const evItem = expectFound(
      results.find((r) => r.module === "event"),
      "evItem"
    ).items[0] as Item & {
      locations: { id: number; meta: unknown }[];
    };
    expect(evItem.locations.map((l) => l.id)).toEqual([loc.id]);

    const out = JSON.stringify(res.data);
    for (const secret of [
      "submitter@private.test.local",
      "isSuggestion",
      "/srv/private/gnu.jpg",
      "originalFilePath",
      "uploadFolder",
    ]) {
      expect(out).not.toContain(secret);
    }
  });

  it("/geojson location features have exactly the properties id, type, color, primaryTermId, slug and title", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const tax = await f.taxonomy({
      name: "Sparte",
      modules: ["location"],
      terms: ["Kunst"],
    });
    const withTerm = await f.location({ title: "Ibisgalerie" });
    await testDb().location.update({
      where: { id: withTerm.id },
      data: {
        terms: { connect: [{ id: tax.terms[0].id }] },
        meta: SUGGESTION_META,
      },
    });
    await f.location({ title: "Ibishaus" });

    const res = await fetch(`${api.url}/geojson?s=ibis`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      type: string;
      features: { properties: Record<string, unknown> }[];
    };
    expect(body.type).toBe("FeatureCollection");
    expect(body.features).toHaveLength(2);
    for (const feature of body.features) {
      expect(Object.keys(feature).sort()).toEqual([
        "geometry",
        "properties",
        "type",
      ]);
      expect(Object.keys(feature.properties).sort()).toEqual([
        "color",
        "id",
        "primaryTermId",
        "slug",
        "title",
        "type",
      ]);
      expect(feature.properties.type).toBe("location");
    }
    expect(JSON.stringify(body)).not.toContain("submitter@private.test.local");
  });
});
