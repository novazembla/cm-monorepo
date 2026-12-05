/**
 * Characterisation of the search, map and homepage API (`quickSearch`, `geocode`, `homepage`)
 * through GraphQL: every selected field of the answers with its value (the highlights of all
 * three kinds, the items of all four search modules, the geocoder answer from a loopback stub),
 * and that every caller (anonymous, refresh-only, logged in) gets the same public answer. Written
 * against the Nexus schema and kept unchanged across the move to Pothos: the answers must not
 * change.
 */
import { expectData } from "../../support/graphql-result";
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import {
  defaultGeocoderBody,
  geocoderConfig,
  startGeocoderStub,
} from "../../support/geocoder";
import { PublishStatus } from "../../support/factories";
import { berlin, freezeDate, useTimeZone } from "../../support/time";
import { connectLocationTerms, contentSetting } from "./helpers";
import { expectFound } from "../../support/graphql-result";

const QUICK_SEARCH = `query ($search: String!, $lang: String!, $modules: [String], $termIds: [Int]) {
  quickSearch(search: $search, lang: $lang, modules: $modules, termIds: $termIds) {
    module
    totalCount
    items {
      id type title slug excerpt countTourStops
      dates { id date }
      locations { id title slug lat lng }
      terms { id }
      primaryTerms { id }
      geopoint { lat lng }
      heroImage { id }
    }
  }
}`;
const GEOCODE = "query ($q: String!) { geocode(q: $q) { geojson count } }";
const HOMEPAGE =
  "query { homepage { highlights missionStatementPage missionStatement metaDesc } }";

// the first call of a file decides the site config: one geocoder stub for every test of this file
let stubPromise: ReturnType<typeof startGeocoderStub> | undefined;
const geocoderStub = () => (stubPromise ??= startGeocoderStub("nominatim"));
const startApi = async () =>
  startTestApi({ config: geocoderConfig(await geocoderStub()) });

const ITEM_NONE = {
  excerpt: null,
  countTourStops: null,
  dates: null,
  locations: null,
  terms: null,
  primaryTerms: null,
  geopoint: null,
  heroImage: null,
};

describe("quickSearch", () => {
  it("answers the items of every module with their fields, for every caller", async () => {
    const api = await startApi();
    const f = getFactories();
    const loc = await f.location({ title: "Zebrahaus", lat: 52.5, lng: 13.4 });
    const hidden = await f.location({
      title: "Zebra verborgen",
      status: PublishStatus.DRAFT,
    });
    const event = await f.event({
      title: "Zebranacht",
      description: { de: "<p>Eine lange <b>Nacht</b></p>", en: "A long night" },
      locationIds: [loc.id],
    });
    const page = await f.page({ title: "Zebraseite" });
    const tour = await f.tour({ title: "Zebratour" });
    const user = await api.loginAs("user");
    const vars = {
      search: "zebra",
      lang: "de",
      modules: ["location", "event", "page", "tour"],
    };

    const res = await api.gql(QUICK_SEARCH, vars);

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({
      quickSearch: [
        {
          module: "location",
          totalCount: 1,
          items: [
            {
              ...ITEM_NONE,
              id: loc.id,
              type: "location",
              title: { de: "Zebrahaus", en: "Zebrahaus" },
              slug: { de: loc.slug.de, en: loc.slug.en },
              geopoint: { lat: 52.5, lng: 13.4 },
            },
          ],
        },
        {
          module: "event",
          totalCount: 1,
          items: [
            {
              ...ITEM_NONE,
              id: event.id,
              type: "event",
              title: { de: "Zebranacht", en: "Zebranacht" },
              slug: { de: event.slug.de, en: event.slug.en },
              excerpt: { de: "Eine lange Nacht", en: "A long night" },
              locations: [
                {
                  id: loc.id,
                  title: { de: "Zebrahaus", en: "Zebrahaus" },
                  slug: { de: loc.slug.de, en: loc.slug.en },
                  lat: 52.5,
                  lng: 13.4,
                },
              ],
              geopoint: { lat: 52.5, lng: 13.4 },
            },
          ],
        },
        {
          module: "page",
          totalCount: 1,
          items: [
            {
              ...ITEM_NONE,
              id: page.id,
              type: "page",
              title: { de: "Zebraseite", en: "Zebraseite" },
              slug: { de: page.slug.de, en: page.slug.en },
            },
          ],
        },
        {
          module: "tour",
          totalCount: 1,
          items: [
            {
              ...ITEM_NONE,
              countTourStops: 0,
              id: tour.id,
              type: "tour",
              title: { de: "Zebratour", en: "Zebratour" },
              slug: { de: tour.slug.de, en: tour.slug.en },
            },
          ],
        },
      ],
    });
    expect(hidden.id).not.toBe(loc.id);

    for (const options of [{ cookie: user.refreshCookie }, { as: user }]) {
      const other = await api.gql(QUICK_SEARCH, vars, options);
      expect(other.errors).toBeUndefined();
      expect(other.data).toEqual(res.data);
    }
  });

  it("answers an empty list for modules without hits and for no modules", async () => {
    const api = await startApi();
    await getFactories().page({ title: "Zebraseite" });

    const none = await api.gql(QUICK_SEARCH, { search: "zebra", lang: "de" });
    expect(none.errors).toBeUndefined();
    expect(none.data).toEqual({ quickSearch: [] });

    const miss = await api.gql(QUICK_SEARCH, {
      search: "giraffe",
      lang: "de",
      modules: ["location", "event", "page", "tour"],
    });
    expect(miss.errors).toBeUndefined();
    expect(miss.data).toEqual({ quickSearch: [] });
  });
});

describe("quickSearch on the morning of the last day of an event (Europe/Berlin)", () => {
  useTimeZone("Europe/Berlin");

  it("quickSearch still finds an event on the last day of the event", async () => {
    const api = await startApi();
    const f = getFactories();
    const event = await f.event({
      title: "Quokkanacht",
      dates: [{ day: "2030-04-01", begin: "20:00", end: "23:00" }],
    });
    freezeDate(berlin("2030-04-01 08:00"));

    const res = await api.gql(QUICK_SEARCH, {
      search: "quokkanacht",
      lang: "de",
      modules: ["event"],
    });
    const resData = expectData<{ quickSearch: { items: { id: number }[] }[] }>(
      res
    );

    expect(res.errors).toBeUndefined();
    expect(
      resData.quickSearch.flatMap((r: { items: { id: number }[] }) =>
        r.items.map((i) => i.id)
      )
    ).toEqual([event.id]);
  });

  it("quickSearch does not find an event on the day after its last day", async () => {
    const api = await startApi();
    await getFactories().event({
      title: "Quokkanacht",
      dates: [{ day: "2030-04-01", begin: "20:00", end: "23:00" }],
    });
    freezeDate(berlin("2030-04-02 00:30"));

    const res = await api.gql(QUICK_SEARCH, {
      search: "quokkanacht",
      lang: "de",
      modules: ["event"],
    });
    const resData = expectData<{ quickSearch: { items: { id: number }[] }[] }>(
      res
    );

    expect(res.errors).toBeUndefined();
    expect(
      resData.quickSearch.flatMap((r: { items: { id: number }[] }) =>
        r.items.map((i) => i.id)
      )
    ).toEqual([]);
  });
});

describe("geocode", () => {
  it("answers the geojson of the geocoder and the number of its features, for every caller", async () => {
    const stub = await geocoderStub();
    const api = await startApi();
    const user = await api.loginAs("user");

    const res = await api.gql(GEOCODE, { q: "Unter den Linden 1" });
    const resData = expectData<{
      geocode: { count: number; geojson: unknown };
    }>(res);

    expect(res.errors).toBeUndefined();
    expect(resData.geocode.count).toBe(1);
    // the geocoder's features, each with a `title` taken from its name
    const body = defaultGeocoderBody("nominatim") as {
      features: { properties: Record<string, unknown> }[];
    };
    expect(resData.geocode.geojson).toEqual({
      ...body,
      features: body.features.map((f) => ({
        ...f,
        properties: { ...f.properties, title: "Stub Berlin" },
      })),
    });
    expect(stub.requests).toHaveLength(1);
    expect(stub.requests[0].path).toBe(
      "/search?q=Unter+den+Linden+1+berlin+germany&format=geojson&limit=10"
    );

    for (const options of [{ cookie: user.refreshCookie }, { as: user }]) {
      const other = await api.gql(
        GEOCODE,
        { q: "Unter den Linden 1" },
        options
      );
      expect(other.errors).toBeUndefined();
      expect(other.data).toEqual(res.data);
    }
  });

  it("answers count 0 when the geocoder finds nothing", async () => {
    const stub = await geocoderStub();
    stub.respondWith({ body: { type: "FeatureCollection", features: [] } });
    const api = await startApi();

    const res = await api.gql(GEOCODE, { q: "Nirgendwo" });

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({
      geocode: {
        geojson: { type: "FeatureCollection", features: [] },
        count: 0,
      },
    });
  });
});

describe("homepage", () => {
  it("without homepage settings answers empty highlights", async () => {
    const api = await startApi();

    const res = await api.gql(HOMEPAGE);

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({
      homepage: {
        highlights: [],
        missionStatementPage: null,
        missionStatement: null,
        metaDesc: null,
      },
    });
  });

  it("answers the mission statement, the meta description and the highlights of all three kinds, for every caller", async () => {
    const api = await startApi();
    const f = getFactories();
    const tax = await f.taxonomy({
      name: "Art",
      modules: ["location"],
      terms: [{ name: "Museum", nameEn: "Museum en" }],
    });
    await f.setting({
      key: "taxMapping",
      json: {
        eventType: String(getBaseline().eventType.taxonomyId),
        typeOfInstitution: String(tax.id),
      },
    });
    const loc = await f.location({
      title: "Stadtmuseum",
      description: { de: "<p>Alt und <i>schön</i></p>", en: "Old" },
      lat: 52.5,
      lng: 13.4,
    });
    await connectLocationTerms(loc.id, [tax.terms[0].id]);
    const event = await f.event({
      title: "Konzert",
      description: { de: "<p>Laut</p>", en: "Loud" },
      locationIds: [loc.id],
      dates: 2,
    });
    const tour = await f.tour({
      title: "Rundgang",
      teaser: { de: "<p>Kurz</p>", en: "Short" },
    });
    await f.tourStop({
      tourId: tour.id,
      locationId: loc.id,
      number: 1,
      title: "Start",
    });
    const page = await f.page({
      title: "Leitbild",
      slug: { de: "leitbild", en: "mission" },
    });
    await contentSetting("homepage", "highlights", [
      { type: "event", id: event.id, item: { id: event.id } },
      { type: "location", id: loc.id, item: { id: loc.id } },
      { type: "tour", id: tour.id, item: { id: tour.id } },
    ]);
    await contentSetting("homepage", "missionStatementPage", { id: page.id });
    await contentSetting("homepage", "missionStatement", {
      de: "<p>Unser <b>Leitbild</b></p>",
      en: "<p>Our mission</p>",
    });
    await contentSetting("homepage", "metaDesc", {
      de: "<p>Meta</p>",
      en: "Meta en",
    });
    const user = await api.loginAs("user");
    const dates = await testDb().eventDate.findMany({
      where: { eventId: event.id },
      orderBy: { date: "asc" },
    });
    const eventRow = await testDb().event.findUniqueOrThrow({
      where: { id: event.id },
    });
    const locTitle = { de: "Stadtmuseum", en: "Stadtmuseum" };
    const locSlug = { de: loc.slug.de, en: loc.slug.en };
    const term = {
      id: tax.terms[0].id,
      name: { de: "Museum", en: "Museum en" },
      slug: { de: "museum", en: "museum-en" },
    };

    const res = await api.gql(HOMEPAGE);

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({
      homepage: {
        highlights: [
          {
            id: event.id,
            type: "event",
            hasOwnPlace: false,
            lat: 52.5,
            lng: 13.4,
            title: { de: "Konzert", en: "Konzert" },
            slug: { de: event.slug.de, en: event.slug.en },
            description: { de: "Laut", en: "Loud" },
            dates: dates.map((d) => ({
              id: d.id,
              date: d.date.toISOString(),
              begin: d.begin.toISOString(),
              end: d.end.toISOString(),
            })),
            location: {
              id: loc.id,
              lng: 13.4,
              lat: 52.5,
              title: locTitle,
              slug: locSlug,
              primaryTerms: null,
              terms: [
                {
                  id: term.id,
                  color: "",
                  colorDark: "",
                  name: term.name,
                  slug: term.slug,
                },
              ],
            },
            firstEventDate: expectFound(
              eventRow.firstEventDate,
              "eventRow.firstEventDate"
            ).toISOString(),
            lastEventDate: expectFound(
              eventRow.lastEventDate,
              "eventRow.lastEventDate"
            ).toISOString(),
          },
          {
            id: loc.id,
            lng: 13.4,
            lat: 52.5,
            type: "location",
            title: locTitle,
            slug: locSlug,
            description: { de: "Alt und schön", en: "Old" },
            primaryTerms: [],
            terms: [{ id: term.id, name: term.name, slug: term.slug }],
          },
          {
            id: tour.id,
            type: "tour",
            title: { de: "Rundgang", en: "Rundgang" },
            slug: { de: tour.slug.de, en: tour.slug.en },
            teaser: { de: "Kurz", en: "Short" },
            tourStops: [
              {
                id: expect.any(Number),
                number: 1,
                title: { de: "Start", en: "Start" },
                location: {
                  id: loc.id,
                  lng: 13.4,
                  lat: 52.5,
                  title: locTitle,
                  slug: locSlug,
                  primaryTerms: null,
                  terms: [
                    {
                      id: term.id,
                      color: "",
                      colorDark: "",
                      name: term.name,
                      slug: term.slug,
                    },
                  ],
                },
              },
            ],
          },
        ],
        missionStatementPage: {
          id: page.id,
          title: { de: "Leitbild", en: "Leitbild" },
          slug: { de: "leitbild", en: "mission" },
        },
        missionStatement: { de: "Unser Leitbild", en: "Our mission" },
        metaDesc: { de: "Meta", en: "Meta en" },
      },
    });

    for (const options of [{ cookie: user.refreshCookie }, { as: user }]) {
      const other = await api.gql(HOMEPAGE, {}, options);
      expect(other.errors).toBeUndefined();
      expect(other.data).toEqual(res.data);
    }
  });

  it("a highlight with a ready hero image answers the public image data", async () => {
    const api = await startApi();
    const f = getFactories();
    const loc = await f.location({ title: "Bildhaus", heroImage: true });
    await contentSetting("homepage", "highlights", [
      { type: "location", id: loc.id, item: { id: loc.id } },
    ]);
    const image = await testDb().image.findUniqueOrThrow({
      where: { id: expectFound(loc.heroImage, "loc.heroImage").id },
    });

    const res = await api.gql(HOMEPAGE);
    const resData = expectData<{
      homepage: { highlights: { heroImage: { meta: unknown } }[] };
    }>(res);

    expect(res.errors).toBeUndefined();
    const [highlight] = resData.homepage.highlights;
    expect(highlight.heroImage).toMatchObject({
      id: image.id,
      status: image.status,
      cropPosition: image.cropPosition,
      alt: { de: expect.anything(), en: expect.anything() },
      credits: { de: expect.anything(), en: expect.anything() },
    });
    expect(highlight.heroImage.meta).toEqual(expect.any(Object));
  });
});
