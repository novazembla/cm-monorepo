/**
 * Public location `suggestion` (geocoded through HERE, `geoCodingProvider.import`) and the
 * public `geocode` query (Nominatim, `geoCodingProvider.autocomplete`).
 *
 * `packages/api/test/fixtures/site-config/culturemap.js` points the geocoders at the real providers, so the file's first
 * (and only) API instance points HERE and Nominatim at loopback stubs and names them in the
 * `geoCodingProvider` keys.
 *
 * Nested Prisma writes through the suggestion's JSON inputs: intended behaviour is that a
 * public suggestion can only connect existing terms by id and set the alt text, credits and
 * crop position of its own suggestion image; no user is created or changed.
 */
import type { LocationsData } from "./types";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { startTestApi, type TestApi } from "../../support/api";
import { getFactories, testDb } from "../../support/db";
import { ImageStatus, PublishStatus } from "../../support/factories";
import { suggestionClaimKey } from "../../support/suggestion-claim";
import {
  featureCollection,
  geocoderConfig,
  hereItems,
  startGeocoderStub,
  type GeocoderStub,
} from "../../support/geocoder";
import { hashPassword } from "../../support/passwords";
import { GEOCODE_QUERY, LOCATION_SUGGESTION } from "./documents";

let api: TestApi;
let here: GeocoderStub;
let nominatim: GeocoderStub;

beforeAll(async () => {
  here = await startGeocoderStub("here");
  nominatim = await startGeocoderStub("nominatim");
  api = await startTestApi({
    config: {
      ...geocoderConfig(here, nominatim),
      geoCodingProvider: { autocomplete: "nominatim", import: "here" },
    },
  });
});

beforeEach(() => {
  here.respondWith({
    body: hereItems([
      { lat: 52.5163, lng: 13.3777, title: "Pariser Platz 1, 10117 Berlin" },
    ]),
  });
  nominatim.respondWith({
    body: featureCollection([
      { lat: 52.5163, lng: 13.3777, title: "Pariser Platz" },
    ]),
  });
});

const suggestion = (extra: Record<string, unknown> = {}) => ({
  title: { de: "Hofgalerie", en: "Courtyard gallery" },
  slug: { de: "hofgalerie", en: "courtyard-gallery" },
  description: { de: "<p>Vorschlag</p>", en: "<p>Suggestion</p>" },
  meta: {
    suggestionSubmittersName: "Anna",
    suggestionSubmittersEmail: "anna@example.org",
  },
  address: {
    co: "",
    street1: "Pariser Platz",
    street2: "",
    houseNumber: "1",
    postCode: "10117",
    city: "Berlin",
  },
  ...extra,
});

describe("suggestion", () => {
  it("an anonymous suggestion is stored as SUGGESTION, owned by the suggestions owner, with the geocoded lat/lng and geoCodingInfo; meta is hidden from the anonymous caller (L-A40)", async () => {
    const owner = await getFactories().user({
      role: "editor",
      ownsSubmittedSuggestions: true,
    });
    const sent = here.requests.length;

    const res = await api.gql<LocationsData>(LOCATION_SUGGESTION, {
      data: suggestion(),
    });
    expect(res.errors).toBeUndefined();
    expect(res.data?.suggestion).toMatchObject({
      status: PublishStatus.SUGGESTION,
      ownerId: owner.id,
      lat: 52.5163,
      lng: 13.3777,
      meta: null,
    });

    expect(here.requests.length).toBe(sent + 1);
    expect(here.requests[sent].path).toContain("geocode?");
    const row = await testDb().location.findUnique({
      where: { id: res.data?.suggestion?.id },
    });
    expect(row).toMatchObject({
      status: PublishStatus.SUGGESTION,
      ownerId: owner.id,
      lat: 52.5163,
      lng: 13.3777,
      title_de: "Hofgalerie",
      meta: {
        suggestionSubmittersName: "Anna",
        suggestionSubmittersEmail: "anna@example.org",
      },
    });
    expect(row?.geoCodingInfo).toMatchObject({
      count: 1,
      geojson: {
        features: [{ geometry: { coordinates: [13.3777, 52.5163] } }],
      },
    });
  });

  it("without a suggestions owner the suggestion returns an error and writes nothing (L-A41)", async () => {
    const res = await api.gql<LocationsData>(LOCATION_SUGGESTION, {
      data: suggestion(),
    });
    expect(res.errors?.length ?? 0).toBeGreaterThan(0);
    expect(res.data ?? null).toBeNull();
    expect(await testDb().location.count()).toBe(0);
  });

  it("when the geocoder finds nothing the suggestion is stored with lat/lng null (L-A42)", async () => {
    await getFactories().user({
      role: "editor",
      ownsSubmittedSuggestions: true,
    });
    here.respondWith({ body: hereItems([]) });

    const res = await api.gql<LocationsData>(LOCATION_SUGGESTION, {
      data: suggestion(),
    });
    expect(res.errors).toBeUndefined();
    const row = await testDb().location.findUnique({
      where: { id: res.data?.suggestion?.id },
    });
    expect(row).toMatchObject({
      status: PublishStatus.SUGGESTION,
      lat: null,
      lng: null,
    });
  });

  it("an anonymous suggestion stores the contact info the website sends, phone number included (L-A50)", async () => {
    await getFactories().user({
      role: "editor",
      ownsSubmittedSuggestions: true,
    });
    const contactInfo = {
      email2: "",
      phone2: "",
      email1: "info@hofgalerie.test",
      phone1: "030 1234567",
    };

    const res = await api.gql<LocationsData>(LOCATION_SUGGESTION, {
      data: suggestion({ contactInfo }),
    });
    expect(res.errors).toBeUndefined();
    const id = res.data?.suggestion?.id;
    const row = await testDb().location.findUnique({ where: { id } });
    expect(row?.contactInfo).toEqual({
      email1: "info@hofgalerie.test",
      email2: "",
      phone1: "030 1234567",
      phone2: "",
    });

    const editor = await api.loginAs("editor");
    const read = await api.gql<LocationsData>(
      `query location($id: Int!) { location(id: $id) { id contactInfo } }`,
      { id },
      { as: editor }
    );
    expect(read.errors).toBeUndefined();
    expect(read.data?.location?.contactInfo).toEqual(contactInfo);
  });

  it("a suggestion without a phone number stores contact info without phone1 (L-A51)", async () => {
    await getFactories().user({
      role: "editor",
      ownsSubmittedSuggestions: true,
    });

    const res = await api.gql<LocationsData>(LOCATION_SUGGESTION, {
      data: suggestion({
        contactInfo: {
          email2: "",
          phone2: "",
          email1: "info@hofgalerie.test",
        },
      }),
    });
    expect(res.errors).toBeUndefined();
    const row = await testDb().location.findUnique({
      where: { id: res.data?.suggestion?.id },
    });
    expect(row?.contactInfo).toEqual({
      email1: "info@hofgalerie.test",
      email2: "",
      phone2: "",
    });
  });
});

describe("suggestion nested writes to users", () => {
  it("an anonymous location suggestion cannot create an administrator through terms.create[].primaryTermsLocations.create[].owner.create (L-A44)", async () => {
    const f = getFactories();
    const owner = await f.user({
      role: "editor",
      ownsSubmittedSuggestions: true,
    });
    const tax = await f.taxonomy({
      name: "Sparte",
      modules: ["location"],
      terms: ["Kunst"],
    });
    const email = "suggested-admin@test.local";
    const usersBefore = await testDb().user.count();

    await api.gql<LocationsData>(LOCATION_SUGGESTION, {
      data: suggestion({
        terms: {
          create: [
            {
              name_de: "x",
              slug_de: "x",
              taxonomy: { connect: { id: tax.id } },
              // `locations` is not offered when the term is created from a location; the other location relation is
              primaryTermsLocations: {
                create: [
                  {
                    status: 0,
                    owner: {
                      create: {
                        email,
                        firstName: "a",
                        lastName: "a",
                        password: await hashPassword("pw-suggested-admin"),
                        role: "administrator",
                        emailVerified: true,
                      },
                    },
                  },
                ],
              },
            },
          ],
        },
      }),
    });

    expect(await testDb().user.findFirst({ where: { email } })).toBeNull();
    expect(await testDb().user.count()).toBe(usersBefore);
    expect(
      (await testDb().user.findUnique({ where: { id: owner.id } }))?.role
    ).toBe("editor");
  });

  it("an anonymous location suggestion cannot change password and role of the suggestions owner through heroImage.update.owner.update (L-A45)", async () => {
    const f = getFactories();
    const owner = await f.user({
      role: "editor",
      ownsSubmittedSuggestions: true,
    });
    const image = await f.image({
      ownerId: owner.id,
      type: "suggestion",
      status: ImageStatus.UPLOADED,
    });
    const { id: imageId } = image;
    const before = await testDb().user.findUnique({ where: { id: owner.id } });

    await api.gql<LocationsData>(LOCATION_SUGGESTION, {
      data: suggestion({
        heroImage: {
          connect: { id: imageId, claimKey: await suggestionClaimKey(image) },
          update: {
            owner: {
              update: {
                password: await hashPassword("pw-taken-over"),
                role: "administrator",
              },
            },
          },
        },
      }),
    });

    const after = await testDb().user.findUnique({ where: { id: owner.id } });
    expect({ role: after?.role, password: after?.password }).toEqual({
      role: before?.role,
      password: before?.password,
    });
  });
});

describe("suggestion nested writes through the other relations of the hero image", () => {
  it("an anonymous location suggestion cannot change password and role of a staff account through heroImage.update.profileImageUsers.update: rejected, nothing created", async () => {
    const f = getFactories();
    const owner = await f.user({
      role: "editor",
      ownsSubmittedSuggestions: true,
    });
    const staff = await f.user({ role: "editor" });
    const image = await f.image({
      ownerId: owner.id,
      type: "suggestion",
      status: ImageStatus.UPLOADED,
    });
    const { id: imageId } = image;
    await testDb().user.update({
      where: { id: staff.id },
      data: { profileImageId: imageId },
    });
    const before = await testDb().user.findUnique({ where: { id: staff.id } });

    const res = await api.gql<LocationsData>(LOCATION_SUGGESTION, {
      data: suggestion({
        heroImage: {
          connect: { id: imageId, claimKey: await suggestionClaimKey(image) },
          update: {
            profileImageUsers: {
              update: {
                where: { id: staff.id },
                data: {
                  password: await hashPassword("pw-taken-over"),
                  role: "administrator",
                },
              },
            },
          },
        },
      }),
    });

    expect(res.errors?.[0]?.extensions?.code).toBe("BAD_USER_INPUT");
    const after = await testDb().user.findUnique({ where: { id: staff.id } });
    expect({ role: after?.role, password: after?.password }).toEqual({
      role: before?.role,
      password: before?.password,
    });
    expect(await testDb().location.count()).toBe(0);
  });
});

describe("geocode", () => {
  it("anonymous geocode(q) answers { geojson, count } from Nominatim, which received the query text (L-A46)", async () => {
    nominatim.respondWith({
      body: featureCollection([
        { lat: 52.52, lng: 13.41, title: "Alexanderplatz" },
        { lat: 52.51, lng: 13.38, title: "Gendarmenmarkt" },
      ]),
    });
    const sent = nominatim.requests.length;
    const hereSent = here.requests.length;

    const res = await api.gql<LocationsData>(GEOCODE_QUERY, {
      q: "Alexanderplatz",
    });
    expect(res.errors).toBeUndefined();
    expect(res.data?.geocode?.count).toBe(2);
    expect(res.data?.geocode?.geojson).toMatchObject({
      type: "FeatureCollection",
      features: [
        { geometry: { coordinates: [13.41, 52.52] } },
        { geometry: { coordinates: [13.38, 52.51] } },
      ],
    });
    expect(nominatim.requests.length).toBe(sent + 1);
    expect(nominatim.requests[sent].query.get("q")).toBe(
      "Alexanderplatz berlin germany"
    );
    expect(here.requests.length).toBe(hereSent);
  });
});
