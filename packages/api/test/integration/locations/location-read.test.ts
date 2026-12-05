/**
 * `location` single query (the admin Update screen's query and the public slug lookup),
 * `Location.meta`, `Location.events`, and the public `GET /geojson` map pins.
 *
 * Events in `Location.events` are placed clearly before or after today (never on their last
 * day): whether an event is hidden on its last day is an open defect, not pinned here.
 * `/geojson` requests use the `s` filter so they neither read nor fill the route's cache of
 * the unfiltered map.
 */
import type { LocationsData } from "./types";
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { expectData, expectFound } from "../../support/graphql-result";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { PublishStatus } from "../../support/factories";
import {
  LOCATION_BY_SLUG_QUERY,
  LOCATION_EVENTS_QUERY,
  LOCATION_FIELDS_QUERY,
  LOCATION_UPDATE_SCREEN_QUERY,
  berlinDay,
} from "./documents";
import { idsOf } from "../events/helpers";

const { DRAFT, PUBLISHED, TRASHED, DELETED } = PublishStatus;

/** the fields of the Update screen query that the first test reads */
interface LocationScreenData {
  location: {
    terms: { id: number }[];
    primaryTerms: { id: number }[];
    images: { id: number; alt: { de: string } }[];
    heroImage: unknown;
    events: unknown;
  };
  adminUsers: { id: number }[];
  moduleTaxonomies: { id: number }[];
}

describe("location(id) for the admin Update screen", () => {
  it("an editor gets address, contact, social media, geocoding info, meta, terms, primary terms, ordered images, hero image with crop position, events, admin users and taxonomies (L-A12)", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const f = getFactories();
    const tax = await f.taxonomy({
      name: "Sparte",
      modules: ["location"],
      terms: ["Kunst", "Musik"],
      collectPrimaryTerm: true,
    });
    const [kunst, musik] = tax.terms.map((t) => t.id);
    const loc = await f.location({
      title: "Haus am See",
      ownerId: base.users.contributor.id,
      address: {
        co: "c/o Verein",
        street1: "Seestraße",
        houseNumber: "5",
        postCode: "13353",
        city: "Berlin",
      },
      contactInfo: { email1: "info@haus.test", phone1: "030 123" },
      socialMedia: { website: "https://haus.test", instagram: "@haus" },
      geoCodingInfo: { count: 1, source: "stub" },
      terms: [kunst, musik],
      primaryTerms: [kunst],
      heroImage: { cropPosition: 2, alt: { de: "Fassade", en: "Facade" } },
      // created in this order, but the gallery order is the reverse
      images: [
        { orderNumber: 1, alt: { de: "Zweites", en: "Second" } },
        { orderNumber: 0, alt: { de: "Erstes", en: "First" } },
      ],
    });
    await testDb().location.update({
      where: { id: loc.id },
      data: { meta: { suggestionSubmittersName: "Anna" } },
    });
    const ev = await f.event({
      title: "Konzert am See",
      locationIds: [loc.id],
    });
    const editor = await api.loginAs("editor");

    const res = await api.gql(
      LOCATION_UPDATE_SCREEN_QUERY,
      { id: loc.id },
      { as: editor }
    );
    const data = expectData<LocationScreenData>(res);
    const l = data.location;
    expect(l).toMatchObject({
      id: loc.id,
      title: { de: "Haus am See", en: "Haus am See" },
      ownerId: base.users.contributor.id,
      status: PUBLISHED,
      address: {
        co: "c/o Verein",
        street1: "Seestraße",
        houseNumber: "5",
        postCode: "13353",
        city: "Berlin",
      },
      contactInfo: { email1: "info@haus.test", phone1: "030 123" },
      socialMedia: { website: "https://haus.test", instagram: "@haus" },
      geoCodingInfo: { count: 1, source: "stub" },
      meta: { suggestionSubmittersName: "Anna" },
      lat: 52.52,
      lng: 13.405,
    });
    expect(idsOf(l.terms)).toEqual([kunst, musik].sort((a, b) => a - b));
    expect(l.primaryTerms.map((t) => t.id)).toEqual([kunst]);
    expect(l.images.map((i) => i.id)).toEqual([
      loc.images[1].id,
      loc.images[0].id,
    ]);
    expect(l.images.map((i) => i.alt.de)).toEqual(["Erstes", "Zweites"]);
    expect(l.heroImage).toMatchObject({
      id: expectFound(loc.heroImage, "hero image").id,
      cropPosition: 2,
      alt: { de: "Fassade", en: "Facade" },
    });
    expect(l.events).toEqual([
      { id: ev.id, title: { de: "Konzert am See", en: "Konzert am See" } },
    ]);

    const adminIds = data.adminUsers.map((u) => u.id);
    expect(adminIds).toEqual(
      expect.arrayContaining([
        base.users.administrator.id,
        base.users.editor.id,
        base.users.contributor.id,
      ])
    );
    expect(adminIds).not.toContain(base.users.user.id);
    expect(data.moduleTaxonomies.map((t) => t.id)).toContain(tax.id);
  });

  it("an anonymous caller finds a published location by slug_de and by slug_en; an unpublished one answers Not found with data null (L-A13)", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const pub = await f.location({
      slug: { de: "haus-am-see", en: "lake-house" },
    });
    await f.location({
      status: DRAFT,
      slug: { de: "entwurf", en: "draft-house" },
    });

    const byDe = await api.gql<LocationsData>(LOCATION_BY_SLUG_QUERY, {
      slug: "haus-am-see",
    });
    expect(expectData<{ location: { id: number } }>(byDe).location.id).toBe(
      pub.id
    );

    const byEn = await api.gql<LocationsData>(LOCATION_BY_SLUG_QUERY, {
      slug: "lake-house",
    });
    expect(expectData<{ location: { id: number } }>(byEn).location.id).toBe(
      pub.id
    );

    const draft = await api.gql<LocationsData>(LOCATION_BY_SLUG_QUERY, {
      slug: "entwurf",
    });
    expect(draft.errors?.[0]?.message).toBe("Not found");
    expect(draft.data ?? null).toBeNull();
  });

  it("a contributor asking for another owner's location by id gets Not found (L-A14)", async () => {
    const api = await startTestApi();
    const foreign = await getFactories().location({
      ownerId: getBaseline().users.editor.id,
      status: DRAFT,
    });
    const contributor = await api.loginAs("contributor");

    const res = await api.gql<LocationsData>(
      LOCATION_FIELDS_QUERY,
      { id: foreign.id },
      { as: contributor }
    );
    expect(res.errors?.[0]?.message).toBe("Not found");
    expect(res.data ?? null).toBeNull();
  });

  it("multilingual fields come back as { de, en } with null for a missing language (L-A15)", async () => {
    const api = await startTestApi();
    const loc = await getFactories().location({ title: "Haus" });
    await testDb().location.update({
      where: { id: loc.id },
      data: {
        title_en: "House",
        offers_de: "Führungen",
        offers_en: null,
        accessibilityInformation_de: null,
        accessibilityInformation_en: "Step-free",
      },
    });

    const res = await api.gql<LocationsData>(LOCATION_FIELDS_QUERY, {
      id: loc.id,
    });
    expect(res.errors).toBeUndefined();
    expect(res.data?.location).toMatchObject({
      title: { de: "Haus", en: "House" },
      offers: { de: "Führungen", en: null },
      accessibilityInformation: { de: null, en: "Step-free" },
    });
  });

  it("Location.meta is null for anonymous callers and present for the contributor on an own location (L-A16)", async () => {
    const api = await startTestApi();
    const loc = await getFactories().location({
      ownerId: getBaseline().users.contributor.id,
    });
    await testDb().location.update({
      where: { id: loc.id },
      data: { meta: { suggestionSubmittersEmail: "anna@example.org" } },
    });
    const contributor = await api.loginAs("contributor");

    const anon = await api.gql<LocationsData>(LOCATION_FIELDS_QUERY, {
      id: loc.id,
    });
    expect(anon.errors).toBeUndefined();
    expect(anon.data?.location?.meta).toBeNull();

    const own = await api.gql<LocationsData>(
      LOCATION_FIELDS_QUERY,
      { id: loc.id },
      { as: contributor }
    );
    expect(own.errors).toBeUndefined();
    expect(own.data?.location?.meta).toEqual({
      suggestionSubmittersEmail: "anna@example.org",
    });
  });
});

describe("Location.events", () => {
  it("lists an event that ends in 5 days but not one that ended two days ago; anonymous callers get only PUBLISHED events; at most 3 dates per event (L-A17)", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const loc = await f.location();
    const upcoming = await f.event({
      locationIds: [loc.id],
      dates: [1, 2, 3, 4, 5].map((d) => ({ day: berlinDay(d) })),
    });
    await f.event({
      locationIds: [loc.id],
      dates: [{ day: berlinDay(-3) }, { day: berlinDay(-2) }],
    });
    const draft = await f.event({
      locationIds: [loc.id],
      status: DRAFT,
      dates: [{ day: berlinDay(5) }],
    });
    const editor = await api.loginAs("editor");

    const anon = await api.gql<LocationsData>(LOCATION_EVENTS_QUERY, {
      id: loc.id,
    });
    expect(anon.errors).toBeUndefined();
    expect(idsOf(anon.data?.location?.events)).toEqual([upcoming.id]);
    expect(anon.data?.location?.events[0].dates).toHaveLength(3);
    const firstDates = expectData<LocationsData>(
      anon
    ).location.events[0].dates.map((d: { date: string }) =>
      new Date(d.date).getTime()
    );
    expect(firstDates).toEqual(
      [...firstDates].sort((a: number, b: number) => a - b)
    );

    const asEditor = await api.gql<LocationsData>(
      LOCATION_EVENTS_QUERY,
      { id: loc.id },
      { as: editor }
    );
    expect(asEditor.errors).toBeUndefined();
    expect(idsOf(asEditor.data?.location?.events)).toEqual(
      [upcoming.id, draft.id].sort((a, b) => a - b)
    );
  });

  it("a venue's events answer hasOwnPlace: true for an event with an own place and false for one without (L-A17c)", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const loc = await f.location();
    const withPlace = await f.event({
      locationIds: [loc.id],
      dates: [{ day: berlinDay(3) }],
    });
    const without = await f.event({
      locationIds: [loc.id],
      dates: [{ day: berlinDay(4) }],
    });
    await testDb().event.update({
      where: { id: withPlace.id },
      data: { hasOwnPlace: true },
    });

    const res = await api.gql<LocationsData>(
      /* GraphQL */ `
        query location($id: Int!) {
          location(id: $id) { id events { id hasOwnPlace } }
        }
      `,
      { id: loc.id }
    );
    expect(res.errors).toBeUndefined();
    const byId = new Map(
      res.data?.location?.events.map(
        (e: { id: number; hasOwnPlace: boolean | null }) => [
          e.id,
          e.hasOwnPlace,
        ]
      )
    );
    expect(byId.get(withPlace.id)).toBe(true);
    expect(byId.get(without.id)).toBe(false);
  });

  it("KB-9103 Location.events never returns TRASHED or DELETED events, also not to an editor (L-A17b)", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const loc = await f.location();
    const published = await f.event({
      locationIds: [loc.id],
      dates: [{ day: berlinDay(5) }],
    });
    await f.event({
      locationIds: [loc.id],
      status: TRASHED,
      dates: [{ day: berlinDay(5) }],
    });
    await f.event({
      locationIds: [loc.id],
      status: DELETED,
      dates: [{ day: berlinDay(5) }],
    });
    const editor = await api.loginAs("editor");

    const res = await api.gql<LocationsData>(
      LOCATION_EVENTS_QUERY,
      { id: loc.id },
      { as: editor }
    );
    expect(res.errors).toBeUndefined();
    expect(idsOf(res.data?.location?.events)).toEqual([published.id]);
  });
});

describe("GET /geojson", () => {
  const featuresFor = async (url: string, s: string) => {
    const res = await fetch(`${url}/geojson?s=${encodeURIComponent(s)}`);
    expect(res.status).toBe(200);
    return (await res.json()).features as {
      geometry: { coordinates: number[] };
      properties: { id: string };
    }[];
  };

  it("a published location with coordinates is listed with its coordinates (L-A48)", async () => {
    const api = await startTestApi();
    const loc = await getFactories().location({
      title: "Kartenpunkthaus",
      lat: 52.5,
      lng: 13.4,
    });

    const features = await featuresFor(api.url, "kartenpunkthaus");
    expect(features.map((x) => x.properties.id)).toEqual([`loc-${loc.id}`]);
    expect(features[0].geometry.coordinates).toEqual([13.4, 52.5]);
  });
});
