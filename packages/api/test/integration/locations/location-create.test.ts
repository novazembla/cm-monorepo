/**
 * `locationCreate` with the Create.tsx payload (documents.ts › createPayload): stored fields,
 * owner and status rules per role, slug checks.
 */
import type { LocationsData } from "./types";
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { PublishStatus } from "../../support/factories";
import {
  LOCATIONS_IDS_QUERY,
  createPayload,
  locationCreateMutationGQL,
  locationUpdateMutationGQL,
  formStateOf,
  updatePayload,
} from "./documents";
import { idsOf } from "../events/helpers";

const { DRAFT, PUBLISHED } = PublishStatus;

describe("locationCreate", () => {
  it("an editor creates with the Create.tsx payload: DRAFT, owner, terms, primary terms, address, contact, social media, lat/lng; a word only in offers finds it (L-A19)", async () => {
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
    const editor = await api.loginAs("editor");

    const data = createPayload({
      ownerId: base.users.editor.id,
      title: { de: "Kulturhaus", en: "Culture house" },
      slug: { de: "kulturhaus", en: "culture-house" },
      description: { de: "<p>Haus</p>", en: "<p>House</p>" },
      offers: { de: "Druckwerkstattkurse", en: "Print workshop" },
      lat: 52.51,
      lng: 13.39,
      termIds: [musik],
      primaryTermIds: [kunst],
      address: {
        street1: "Hauptstraße",
        houseNumber: "5",
        postCode: "10827",
        city: "Berlin",
      },
      contactInfo: { email1: "info@kulturhaus.test", phone1: "030 1" },
      socialMedia: { website: "https://kulturhaus.test" },
    });
    const res = await api.gql<LocationsData>(
      locationCreateMutationGQL,
      { data },
      { as: editor }
    );
    expect(res.errors).toBeUndefined();
    const id = res.data?.locationCreate?.id;
    expect(res.data?.locationCreate).toMatchObject({
      ownerId: base.users.editor.id,
      status: DRAFT,
      title: { de: "Kulturhaus", en: "Culture house" },
      slug: { de: "kulturhaus", en: "culture-house" },
    });

    const row = await testDb().location.findUnique({
      where: { id },
      include: { terms: true, primaryTerms: true },
    });
    expect(row).toMatchObject({
      status: DRAFT,
      ownerId: base.users.editor.id,
      offers_de: "Druckwerkstattkurse",
      lat: 52.51,
      lng: 13.39,
      address: {
        street1: "Hauptstraße",
        houseNumber: "5",
        postCode: "10827",
        city: "Berlin",
        co: "",
        street2: "",
      },
      contactInfo: {
        email1: "info@kulturhaus.test",
        phone1: "030 1",
        email2: "",
        phone2: "",
      },
      socialMedia: {
        website: "https://kulturhaus.test",
        facebook: "",
        instagram: "",
        bluesky: "",
        youtube: "",
      },
    });
    expect(idsOf(row?.terms)).toEqual([kunst, musik].sort((a, b) => a - b));
    expect(row?.primaryTerms.map((t) => t.id)).toEqual([kunst]);

    const search = await api.gql<LocationsData>(
      LOCATIONS_IDS_QUERY,
      {
        where: {
          fullText: { contains: "druckwerkstatt", mode: "insensitive" },
        },
      },
      { as: editor }
    );
    expect(idsOf(search.data?.locations?.locations)).toEqual([id]);
  });

  it("a contributor creates a location owned by themselves (L-A20)", async () => {
    const api = await startTestApi();
    const contributor = await api.loginAs("contributor");

    const data = createPayload({
      ownerId: contributor.user.id,
      title: { de: "Atelier", en: "Studio" },
      slug: { de: "atelier", en: "studio" },
    });
    const res = await api.gql<LocationsData>(
      locationCreateMutationGQL,
      { data },
      { as: contributor }
    );
    expect(res.errors).toBeUndefined();
    const row = await testDb().location.findUnique({
      where: { id: res.data?.locationCreate?.id },
    });
    expect(row).toMatchObject({
      ownerId: contributor.user.id,
      status: DRAFT,
      title_de: "Atelier",
    });
  });

  it.each(["user", "anonymous"] as const)(
    "locationCreate as %s is rejected and nothing is written (L-A21)",
    async (who) => {
      const api = await startTestApi();
      const session = who === "user" ? await api.loginAs("user") : undefined;

      const data = createPayload({
        ownerId: getBaseline().users.user.id,
        title: { de: "Verboten", en: "Forbidden" },
        slug: { de: "verboten", en: "forbidden" },
      });
      const res = await api.gql<LocationsData>(
        locationCreateMutationGQL,
        { data },
        { as: session }
      );
      expect(res.errors?.length ?? 0).toBeGreaterThan(0);
      expect(res.data ?? null).toBeNull();
      expect(await testDb().location.count()).toBe(0);
    }
  );

  it("a slug colliding with another location's slug in the same language is rejected with `Slug is not unique in [de,en]` (L-A22)", async () => {
    const api = await startTestApi();
    await getFactories().location({ slug: { de: "galerie", en: "gallery" } });
    const editor = await api.loginAs("editor");

    const data = createPayload({
      ownerId: editor.user.id,
      title: { de: "Galerie", en: "Gallery" },
      slug: { de: "galerie", en: "gallery" },
    });
    const res = await api.gql<LocationsData>(
      locationCreateMutationGQL,
      { data },
      { as: editor }
    );
    expect(res.data ?? null).toBeNull();
    expect(res.errors?.[0]?.message).toContain("Slug is not unique");
    expect(res.errors?.[0]?.message).toContain("[de,en]");
    expect(await testDb().location.count()).toBe(1);
  });

  it("slug.de equal to slug.en is rejected and nothing is written (L-A23)", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");

    const data = createPayload({
      ownerId: editor.user.id,
      title: { de: "Gleich", en: "Same" },
      slug: { de: "gleich", en: "gleich" },
    });
    const res = await api.gql<LocationsData>(
      locationCreateMutationGQL,
      { data },
      { as: editor }
    );
    expect(res.errors?.[0]?.message).toContain("Slug is not unique");
    expect(res.data ?? null).toBeNull();
    expect(await testDb().location.count()).toBe(0);
  });

  it("a new location whose German slug is another location's English slug is rejected (L-A24)", async () => {
    const api = await startTestApi();
    await getFactories().location({ slug: { de: "galerie", en: "gallery" } });
    const editor = await api.loginAs("editor");

    const data = createPayload({
      ownerId: editor.user.id,
      title: { de: "Andere", en: "Other" },
      slug: { de: "gallery", en: "other-gallery" },
    });
    const res = await api.gql<LocationsData>(
      locationCreateMutationGQL,
      { data },
      { as: editor }
    );
    expect(res.errors?.[0]?.message ?? "").toContain("Slug is not unique");
    expect(await testDb().location.count()).toBe(1);
  });

  it("a location update that sets the English slug to another location's German slug is rejected (L-A24)", async () => {
    const api = await startTestApi();
    const f = getFactories();
    await f.location({ slug: { de: "galerie", en: "gallery" } });
    const own = await f.location({ slug: { de: "atelier", en: "studio" } });
    const editor = await api.loginAs("editor");

    const data = updatePayload({
      ...(await formStateOf(own.id)),
      slug: { de: "atelier", en: "galerie" },
    });
    const res = await api.gql<LocationsData>(
      locationUpdateMutationGQL,
      { id: own.id, data },
      { as: editor }
    );
    expect(res.errors?.[0]?.message ?? "").toContain("Slug is not unique");
    expect(
      (await testDb().location.findUnique({ where: { id: own.id } }))?.slug_en
    ).toBe("studio");
  });
});

describe("locationCreate: Json inputs set to null", () => {
  it("KB-12701 locationCreate with address, geoCodingInfo, contactInfo and socialMedia set to null creates the location with SQL NULL in those columns", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const editor = await api.loginAs("editor");

    const data = {
      ...createPayload({
        ownerId: base.users.editor.id,
        title: { de: "Nullhaus", en: "Null house" },
        slug: { de: "nullhaus", en: "null-house" },
      }),
      address: null,
      geoCodingInfo: null,
      contactInfo: null,
      socialMedia: null,
    };
    const res = await api.gql<LocationsData>(
      locationCreateMutationGQL,
      { data },
      { as: editor }
    );

    expect(res.errors).toBeUndefined();
    const id = res.data?.locationCreate?.id;
    expect(id).toBeGreaterThan(0);
    const rows = (await testDb().$queryRawUnsafe(
      `SELECT ("address" IS NULL) AS address, ("geoCodingInfo" IS NULL) AS geo, ("contactInfo" IS NULL) AS contact, ("socialMedia" IS NULL) AS social FROM "Location" WHERE id = ${id}`
    )) as Record<string, boolean>[];
    expect(rows[0]).toEqual({
      address: true,
      geo: true,
      contact: true,
      social: true,
    });
  });
});

describe("locationCreate: owner and status for contributors", () => {
  it("KB-307 a contributor's locationCreate with owner.connect of another user creates no location owned by that user (L-A31)", async () => {
    const api = await startTestApi();
    const other = getBaseline().users.editor.id;
    const contributor = await api.loginAs("contributor");

    const data = createPayload({
      ownerId: other,
      title: { de: "Geschenk", en: "Gift" },
      slug: { de: "geschenk", en: "gift" },
    });
    await api.gql<LocationsData>(
      locationCreateMutationGQL,
      { data },
      { as: contributor }
    );
    expect(await testDb().location.count({ where: { ownerId: other } })).toBe(
      0
    );
  });

  it("KB-308 a contributor's locationCreate with status PUBLISHED creates no PUBLISHED location (L-A32)", async () => {
    const api = await startTestApi();
    const contributor = await api.loginAs("contributor");

    const data = createPayload({
      ownerId: contributor.user.id,
      status: PUBLISHED,
      title: { de: "Sofort", en: "Instant" },
      slug: { de: "sofort", en: "instant" },
    });
    await api.gql<LocationsData>(
      locationCreateMutationGQL,
      { data },
      { as: contributor }
    );
    expect(
      await testDb().location.count({ where: { status: PUBLISHED } })
    ).toBe(0);
  });
});
