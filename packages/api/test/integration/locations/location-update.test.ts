/**
 * `locationUpdate` with the Update.tsx payload (documents.ts › updatePayload, starting from the
 * form state the admin app loads, documents.ts › formStateOf): fields and relations, access per
 * role, status and owner rules, multilingual mapping, and the gallery `images` input.
 */
import type { LocationsData } from "./types";
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { ImageStatus, PublishStatus } from "../../support/factories";
import {
  formStateOf,
  locationUpdateMutationGQL,
  updatePayload,
} from "./documents";
import { idsOf } from "../events/helpers";
import { expectFound } from "../../support/graphql-result";

const { DRAFT, FORREVIEW, PUBLISHED, TRASHED } = PublishStatus;

describe("locationUpdate: fields and relations", () => {
  it("an editor saves another owner's location with the Update.tsx payload: terms set, primary terms, hero image connect/update, gallery images (L-A25)", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const f = getFactories();
    const tax = await f.taxonomy({
      name: "Sparte",
      modules: ["location"],
      terms: ["Kunst", "Musik", "Tanz"],
      collectPrimaryTerm: true,
    });
    const [kunst, musik, tanz] = tax.terms.map((t) => t.id);
    const loc = await f.location({
      ownerId: base.users.contributor.id,
      status: FORREVIEW,
      terms: [kunst],
      primaryTerms: [kunst],
      images: 1,
    });
    const hero = await f.image({ ownerId: base.users.contributor.id });
    const extra = await f.image({ ownerId: base.users.contributor.id });
    const editor = await api.loginAs("editor");

    const form = await formStateOf(loc.id);
    const data = updatePayload({
      ...form,
      title: { de: "Neuer Titel", en: "New title" },
      status: PUBLISHED,
      termIds: [musik],
      primaryTermIds: [tanz],
      address: {
        street1: "Neue Straße",
        houseNumber: "7",
        postCode: "10115",
        city: "Berlin",
      },
      heroImage: {
        id: hero.id,
        cropPosition: 3,
        alt: { de: "Bühne", en: "Stage" },
        credits: { de: "A", en: "A" },
      },
      // new image first, the existing one second
      images: [
        { id: extra.id, alt: { de: "Neu", en: "New" } },
        { id: loc.images[0].id, alt: { de: "Alt", en: "Old" } },
      ],
    });
    const res = await api.gql<LocationsData>(
      locationUpdateMutationGQL,
      { id: loc.id, data },
      { as: editor }
    );
    expect(res.errors).toBeUndefined();
    expect(res.data?.locationUpdate).toMatchObject({
      id: loc.id,
      ownerId: base.users.contributor.id,
      status: PUBLISHED,
      title: { de: "Neuer Titel", en: "New title" },
    });

    const row = await testDb().location.findUnique({
      where: { id: loc.id },
      include: {
        terms: true,
        primaryTerms: true,
        images: { orderBy: { orderNumber: "asc" } },
      },
    });
    expect(row).toMatchObject({
      title_de: "Neuer Titel",
      title_en: "New title",
      status: PUBLISHED,
      heroImageId: hero.id,
    });
    expect(row?.address).toMatchObject({
      street1: "Neue Straße",
      houseNumber: "7",
    });
    expect(idsOf(row?.terms)).toEqual([musik, tanz].sort((a, b) => a - b));
    expect(row?.primaryTerms.map((t) => t.id)).toEqual([tanz]);
    expect(row?.images.map((i) => [i.id, i.orderNumber, i.alt_de])).toEqual([
      [extra.id, 0, "Neu"],
      [loc.images[0].id, 1, "Alt"],
    ]);
    expect(
      await testDb().image.findUnique({ where: { id: hero.id } })
    ).toMatchObject({
      cropPosition: 3,
      alt_de: "Bühne",
      alt_en: "Stage",
      credits_de: "A",
      credits_en: "A",
    });
  });

  it("optional fields omitted from an update keep their stored values (L-A26)", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const tax = await f.taxonomy({
      name: "Sparte",
      modules: ["location"],
      terms: ["Kunst"],
    });
    const loc = await f.location({
      title: "Haus",
      address: { street1: "Seestraße", houseNumber: "5" },
      contactInfo: { email1: "a@haus.test" },
      socialMedia: { website: "https://haus.test" },
      terms: [tax.terms[0].id],
      heroImage: true,
      images: 1,
      lat: 52.4,
      lng: 13.3,
    });
    const before = expectFound(
      await testDb().location.findUnique({
        where: { id: loc.id },
        include: { terms: true, images: true },
      }),
      "location"
    );
    const editor = await api.loginAs("editor");

    const data = {
      title: { de: "Haus neu", en: "House new" },
      slug: { de: before.slug_de, en: before.slug_en },
      status: before.status,
      owner: { connect: { id: before.ownerId } },
    };
    const res = await api.gql<LocationsData>(
      locationUpdateMutationGQL,
      { id: loc.id, data },
      { as: editor }
    );
    expect(res.errors).toBeUndefined();

    const after = await testDb().location.findUnique({
      where: { id: loc.id },
      include: { terms: true, images: true },
    });
    expect(after?.title_de).toBe("Haus neu");
    expect({
      address: after?.address,
      contactInfo: after?.contactInfo,
      socialMedia: after?.socialMedia,
      lat: after?.lat,
      lng: after?.lng,
      heroImageId: after?.heroImageId,
      description_de: after?.description_de,
      terms: idsOf(after?.terms),
      images: idsOf(after?.images),
    }).toEqual({
      address: before?.address,
      contactInfo: before?.contactInfo,
      socialMedia: before?.socialMedia,
      lat: 52.4,
      lng: 13.3,
      heroImageId: expectFound(loc.heroImage, "hero image").id,
      description_de: before?.description_de,
      terms: [tax.terms[0].id],
      images: [loc.images[0].id],
    });
  });
});

/** Whether the Json column of a row holds SQL NULL (Prisma returns `null` for both SQL NULL and JSON null). */
const isSqlNull = async (column: string, id: number): Promise<boolean> => {
  const rows = (await testDb().$queryRawUnsafe(
    `SELECT ("${column}" IS NULL) AS is_sql_null FROM "Location" WHERE id = ${id}`
  )) as { is_sql_null: boolean }[];
  return rows[0].is_sql_null;
};

describe("locationUpdate: Json inputs set to null", () => {
  it("KB-12701 locationUpdate with geoCodingInfo: null saves the location and stores SQL NULL", async () => {
    const api = await startTestApi();
    const loc = await getFactories().location({ title: "Haus" });
    const editor = await api.loginAs("editor");

    const data = updatePayload({
      ...(await formStateOf(loc.id)),
      title: { de: "Haus neu", en: "House new" },
      geoCodingInfo: null,
    });
    const res = await api.gql<LocationsData>(
      locationUpdateMutationGQL,
      { id: loc.id, data },
      { as: editor }
    );

    expect(res.errors).toBeUndefined();
    expect(
      (await testDb().location.findUnique({ where: { id: loc.id } }))?.title_de
    ).toBe("Haus neu");
    expect(await isSqlNull("geoCodingInfo", loc.id)).toBe(true);
  });
});

describe("locationUpdate: access and errors", () => {
  it("a contributor saves an own location but not a foreign one (rejected, unchanged) (L-A27)", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const f = getFactories();
    const own = await f.location({
      ownerId: base.users.contributor.id,
      status: DRAFT,
      title: "Eigen",
    });
    const foreign = await f.location({
      ownerId: base.users.editor.id,
      status: DRAFT,
      title: "Fremd",
    });
    const contributor = await api.loginAs("contributor");

    const ok = await api.gql<LocationsData>(
      locationUpdateMutationGQL,
      {
        id: own.id,
        data: updatePayload({
          ...(await formStateOf(own.id)),
          title: { de: "Eigen neu", en: "Own new" },
        }),
      },
      { as: contributor }
    );
    expect(ok.errors).toBeUndefined();
    expect(
      (await testDb().location.findUnique({ where: { id: own.id } }))?.title_de
    ).toBe("Eigen neu");

    const before = await testDb().location.findUnique({
      where: { id: foreign.id },
    });
    const denied = await api.gql<LocationsData>(
      locationUpdateMutationGQL,
      {
        id: foreign.id,
        data: updatePayload({
          ...(await formStateOf(foreign.id)),
          ownerId: base.users.editor.id,
          title: { de: "Gekapert", en: "Hijacked" },
        }),
      },
      { as: contributor }
    );
    expect(denied.errors?.length ?? 0).toBeGreaterThan(0);
    expect(denied.data ?? null).toBeNull();
    const after = await testDb().location.findUnique({
      where: { id: foreign.id },
    });
    expect(after?.title_de).toBe("Fremd");
    expect(after?.updatedAt.toISOString()).toBe(
      before?.updatedAt.toISOString()
    );
  });

  it("locationUpdate with an unknown id (editor) returns a GraphQL error and no data (L-A28)", async () => {
    const api = await startTestApi();
    const loc = await getFactories().location();
    const editor = await api.loginAs("editor");

    const data = updatePayload({
      ...(await formStateOf(loc.id)),
      slug: { de: "unbekannt", en: "unknown" },
    });
    const res = await api.gql<LocationsData>(
      locationUpdateMutationGQL,
      { id: 999_999, data },
      { as: editor }
    );
    expect(res.errors?.length ?? 0).toBeGreaterThan(0);
    expect(res.data ?? null).toBeNull();
    expect(await testDb().location.count()).toBe(1);
  });
});

describe("locationUpdate: multilingual input", () => {
  it("updating title.en and offers.en of a location to empty strings stores empty title_en and offers_en (L-A29)", async () => {
    const api = await startTestApi();
    const loc = await getFactories().location({ title: "Haus" });
    await testDb().location.update({
      where: { id: loc.id },
      data: { title_en: "House", offers_de: "Führungen", offers_en: "Tours" },
    });
    const editor = await api.loginAs("editor");

    // sent directly (the admin form leaves an empty language out of the payload altogether)
    const data = {
      ...updatePayload(await formStateOf(loc.id)),
      title: { de: "Haus", en: "" },
      offers: { de: "Führungen", en: "" },
    };
    const res = await api.gql<LocationsData>(
      locationUpdateMutationGQL,
      { id: loc.id, data },
      { as: editor }
    );
    expect(res.errors).toBeUndefined();
    const row = await testDb().location.findUnique({ where: { id: loc.id } });
    expect({
      title_de: row?.title_de,
      title_en: row?.title_en,
      offers_en: row?.offers_en,
    }).toEqual({ title_de: "Haus", title_en: "", offers_en: "" });
  });

  it("a location title sent as an inline JSON literal is saved like one sent as a variable (L-A30)", async () => {
    const api = await startTestApi();
    const loc = await getFactories().location({ title: "Alt" });
    const row = await testDb().location.findUniqueOrThrow({
      where: { id: loc.id },
    });
    const editor = await api.loginAs("editor");

    const doc = /* GraphQL */ `
      mutation ($id: Int!, $slug: JSON!, $owner: JSON!, $status: Int!) {
        locationUpdate(id: $id, data: { title: { de: "Inline Titel", en: "Inline title" }, slug: $slug, owner: $owner, status: $status }) {
          id
        }
      }
    `;
    const res = await api.gql<LocationsData>(
      doc,
      {
        id: loc.id,
        slug: { de: row.slug_de, en: row.slug_en },
        owner: { connect: { id: row.ownerId } },
        status: row.status,
      },
      { as: editor }
    );
    expect(res.errors).toBeUndefined();
    const after = await testDb().location.findUnique({ where: { id: loc.id } });
    expect({ de: after?.title_de, en: after?.title_en }).toEqual({
      de: "Inline Titel",
      en: "Inline title",
    });
  });
});

describe("locationUpdate: status and owner", () => {
  it.each([
    ["DRAFT", DRAFT],
    ["FORREVIEW", FORREVIEW],
    ["TRASHED", TRASHED],
  ] as const)(
    "a contributor sets %s on an own location (L-A33)",
    async (_name, status) => {
      const api = await startTestApi();
      const own = await getFactories().location({
        ownerId: getBaseline().users.contributor.id,
        status: DRAFT,
      });
      const contributor = await api.loginAs("contributor");

      const res = await api.gql<LocationsData>(
        locationUpdateMutationGQL,
        {
          id: own.id,
          data: updatePayload({ ...(await formStateOf(own.id)), status }),
        },
        { as: contributor }
      );
      expect(res.errors).toBeUndefined();
      expect(
        (await testDb().location.findUnique({ where: { id: own.id } }))?.status
      ).toBe(status);
    }
  );

  it("a contributor re-saving an own location that an editor published, status unchanged, sends it back to review (FORREVIEW) (L-A34)", async () => {
    const api = await startTestApi();
    const own = await getFactories().location({
      ownerId: getBaseline().users.contributor.id,
      status: PUBLISHED,
      title: "Veröffentlicht",
    });
    const contributor = await api.loginAs("contributor");

    const res = await api.gql<LocationsData>(
      locationUpdateMutationGQL,
      {
        id: own.id,
        data: updatePayload({
          ...(await formStateOf(own.id)),
          title: { de: "Veröffentlicht neu", en: "Published new" },
        }),
      },
      { as: contributor }
    );
    expect(res.errors).toBeUndefined();
    expect(
      await testDb().location.findUnique({ where: { id: own.id } })
    ).toMatchObject({ status: FORREVIEW, title_de: "Veröffentlicht neu" });
  });

  it("an editor publishes a location and changes its owner (L-A35)", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const loc = await getFactories().location({
      ownerId: base.users.contributor.id,
      status: FORREVIEW,
    });
    const editor = await api.loginAs("editor");

    const res = await api.gql<LocationsData>(
      locationUpdateMutationGQL,
      {
        id: loc.id,
        data: updatePayload({
          ...(await formStateOf(loc.id)),
          status: PUBLISHED,
          ownerId: base.users.administrator.id,
        }),
      },
      { as: editor }
    );
    expect(res.errors).toBeUndefined();
    expect(
      await testDb().location.findUnique({ where: { id: loc.id } })
    ).toMatchObject({
      status: PUBLISHED,
      ownerId: base.users.administrator.id,
    });
  });
});

describe("locationUpdate: gallery images input", () => {
  it("a contributor cannot rewrite another user's image through the images input of an own location (L-A36)", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const f = getFactories();
    const own = await f.location({
      ownerId: base.users.contributor.id,
      status: DRAFT,
    });
    const foreign = await f.image({
      ownerId: base.users.editor.id,
      alt: { de: "Original", en: "Original" },
    });
    const before = await testDb().image.findUnique({
      where: { id: foreign.id },
    });
    const contributor = await api.loginAs("contributor");

    const data = {
      ...updatePayload(await formStateOf(own.id)),
      images: {
        set: [{ id: foreign.id }],
        update: [
          {
            where: { id: foreign.id },
            data: {
              alt_de: "Gekapert",
              status: ImageStatus.DELETED,
              meta: { originalFilePath: "/tmp/elsewhere.jpg" },
            },
          },
        ],
      },
    };
    await api.gql<LocationsData>(
      locationUpdateMutationGQL,
      { id: own.id, data },
      { as: contributor }
    );

    const after = await testDb().image.findUnique({
      where: { id: foreign.id },
    });
    expect({
      status: after?.status,
      alt_de: after?.alt_de,
      meta: after?.meta,
    }).toEqual({
      status: before?.status,
      alt_de: before?.alt_de,
      meta: before?.meta,
    });
  });
});
