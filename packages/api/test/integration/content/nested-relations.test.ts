/**
 * Relation JSON inputs of content saves (`heroImage`, `terms`), the tour stop reorder
 * and the taxonomy `modules` input: nested Prisma operations sent by the client must
 * not write to users, other users' images, terms, other tours' stops or modules.
 */
import type { OneData } from "./types";
import { expectData } from "../../support/graphql-result";
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { PublishStatus } from "../../support/factories";
import {
  createPayload,
  eventCreateMutationGQL,
  eventUpdateMutationGQL,
  updatePayload,
} from "../events/documents";
import { formStateOf } from "../events/helpers";
import { contentTour, contentTourStop } from "./helpers";
import { expectFound } from "../../support/graphql-result";

const TAX_CREATE =
  "mutation ($data: TaxonomyUpsertInput!) { taxonomyCreate(data: $data) { id } }";
const codeOf = (res: { errors?: { extensions?: { code?: string } }[] }) =>
  res.errors?.[0]?.extensions?.code;
const LOCATION_UPDATE =
  "mutation ($id: Int!, $data: LocationUpsertInput!) { locationUpdate(id: $id, data: $data) { id } }";

type Target = "event" | "location";

/** A DRAFT event or location of the baseline contributor and a function that saves it with extra relation input. */
async function ownRecord(target: Target) {
  const api = await startTestApi();
  const contributor = await api.loginAs("contributor");
  const ownerId = contributor.user.id;
  const f = getFactories();
  if (target === "event") {
    const ev = await f.event({ ownerId, status: PublishStatus.DRAFT });
    const save = async (extra: Record<string, unknown>) =>
      api.gql(
        eventUpdateMutationGQL,
        {
          id: ev.id,
          data: { ...updatePayload(await formStateOf(ev.id)), ...extra },
        },
        { as: contributor }
      );
    return { api, contributor, save };
  }
  const loc = await f.location({ ownerId, status: PublishStatus.DRAFT });
  const row = expectFound(
    await testDb().location.findUnique({ where: { id: loc.id } }),
    "location"
  );
  const base = {
    title: { de: row.title_de, en: row.title_en },
    slug: { de: row.slug_de, en: row.slug_en },
    status: PublishStatus.DRAFT,
    owner: { connect: { id: ownerId } },
  };
  const save = async (extra: Record<string, unknown>) =>
    api.gql(
      LOCATION_UPDATE,
      { id: loc.id, data: { ...base, ...extra } },
      { as: contributor }
    );
  return { api, contributor, save };
}

async function heroImageEscalation(target: Target) {
  const { contributor, save } = await ownRecord(target);
  const img = await getFactories().image({ ownerId: contributor.user.id });

  await save({
    heroImage: {
      connect: { id: img.id },
      update: { owner: { update: { role: "administrator" } } },
    },
  });
  expect(
    (await testDb().user.findUnique({ where: { id: contributor.user.id } }))
      ?.role
  ).toBe("contributor");
}

async function foreignImageRewrite(target: Target) {
  const { save } = await ownRecord(target);
  const foreign = await getFactories().image({
    ownerId: getBaseline().users.editor.id,
  });
  const before = await testDb().image.findUnique({ where: { id: foreign.id } });

  await save({
    heroImage: {
      connect: { id: foreign.id },
      update: {
        status: 6,
        alt_de: "Gekapert",
        meta: { originalFilePath: "/tmp/elsewhere.jpg" },
      },
    },
  });
  const after = await testDb().image.findUnique({ where: { id: foreign.id } });
  expect({
    status: after?.status,
    alt_de: after?.alt_de,
    meta: after?.meta,
  }).toEqual({
    status: before?.status,
    alt_de: before?.alt_de,
    meta: before?.meta,
  });
}

async function termRename(target: Target) {
  const { save } = await ownRecord(target);
  const [konzert] = getBaseline().eventType.terms;

  await save({
    terms: {
      connect: [{ id: konzert.id }],
      update: [{ where: { id: konzert.id }, data: { name_de: "Umbenannt" } }],
    },
  });
  expect(
    (await testDb().term.findUnique({ where: { id: konzert.id } }))?.name_de
  ).toBe(konzert.name_de);
}

async function termDelete(target: Target) {
  const { save } = await ownRecord(target);
  const [konzert] = getBaseline().eventType.terms;
  // connect first so that the term is related to the record
  await save({ terms: { connect: [{ id: konzert.id }] } });

  await save({ terms: { delete: [{ id: konzert.id }] } });
  expect(
    await testDb().term.findUnique({ where: { id: konzert.id } })
  ).not.toBeNull();
}

describe("relation JSON inputs on an own event (contributor)", () => {
  it("a contributor saves an own event with the hero image shape the admin app sends", async () => {
    const { contributor, save } = await ownRecord("event");
    const img = await getFactories().image({ ownerId: contributor.user.id });

    const res = await save({
      heroImage: {
        connect: { id: img.id },
        update: {
          cropPosition: 1,
          alt_de: "Bühne",
          alt_en: "Stage",
          credits_de: "",
          credits_en: "",
        },
      },
    });
    expect(res.errors).toBeUndefined();
    expect(
      (await testDb().image.findUnique({ where: { id: img.id } }))?.alt_de
    ).toBe("Bühne");
  });

  it("a contributor cannot make themselves administrator through the hero image of an own event (role unchanged)", () =>
    heroImageEscalation("event"));
  it("a contributor cannot rewrite another user's image through the hero image input of an own event", () =>
    foreignImageRewrite("event"));
  it("a contributor cannot rename a taxonomy term through the terms input of an own event", () =>
    termRename("event"));
  it("a contributor cannot delete a taxonomy term through the terms input of an own event", () =>
    termDelete("event"));
});

describe("relation JSON inputs on an own event: variants of the nested operations and the link rule", () => {
  it("a contributor cannot rename a taxonomy term through the primaryTerms input of an own event", async () => {
    const { save } = await ownRecord("event");
    const [konzert] = getBaseline().eventType.terms;

    await save({
      primaryTerms: {
        connect: [{ id: konzert.id }],
        update: [{ where: { id: konzert.id }, data: { name_de: "Umbenannt" } }],
      },
    });
    expect(
      (await testDb().term.findUnique({ where: { id: konzert.id } }))?.name_de
    ).toBe(konzert.name_de);
  });

  it("a contributor cannot link a location that they may not read (a draft of an editor) to an own event: Access Denied, nothing written", async () => {
    const { save, contributor } = await ownRecord("event");
    const draft = await getFactories().location({
      ownerId: getBaseline().users.editor.id,
      status: PublishStatus.DRAFT,
    });

    const res = await save({ locations: { set: { id: draft.id } } });

    expect(codeOf(res)).toBe("FORBIDDEN");
    const event = await testDb().event.findFirst({
      where: { ownerId: contributor.user.id },
      include: { locations: true },
    });
    expect(event?.locations).toEqual([]);
  });

  it("a contributor cannot send nested operations in the locations input of an own event: invalid input, nothing written", async () => {
    const { save, contributor } = await ownRecord("event");
    const locationsBefore = await testDb().location.count();

    const res = await save({
      locations: { update: [{ where: { id: 1 }, data: { status: 4 } }] },
    });

    expect(codeOf(res)).toBe("BAD_USER_INPUT");
    expect(res.errors?.[0]?.message).toBe("Invalid locations input");
    expect(await testDb().location.count()).toBe(locationsBefore);
    expect(
      await testDb().event.count({ where: { ownerId: contributor.user.id } })
    ).toBe(1);
  });

  it("linking a term that does not exist is invalid input", async () => {
    const { save } = await ownRecord("event");

    const res = await save({ terms: { connect: [{ id: 999999 }] } });

    expect(codeOf(res)).toBe("BAD_USER_INPUT");
    expect(res.errors?.[0]?.message).toBe("Invalid terms input");
  });

  it("a contributor cannot take another user's image as the hero image of an own event: Access Denied, nothing written", async () => {
    const { save, contributor } = await ownRecord("event");
    const foreign = await getFactories().image({
      ownerId: getBaseline().users.editor.id,
    });

    const res = await save({ heroImage: { connect: { id: foreign.id } } });

    expect(codeOf(res)).toBe("FORBIDDEN");
    const event = await testDb().event.findFirst({
      where: { ownerId: contributor.user.id },
    });
    expect(event?.heroImageId).toBeNull();
  });

  it("a contributor saves an own event whose hero image an editor uploaded, with the image text unchanged", async () => {
    const { save, contributor } = await ownRecord("event");
    const image = await getFactories().image({
      ownerId: getBaseline().users.editor.id,
      alt: { de: "Original", en: "Original" },
    });
    const own = await testDb().event.findFirstOrThrow({
      where: { ownerId: contributor.user.id },
    });
    await testDb().event.update({
      where: { id: own.id },
      data: { heroImage: { connect: { id: image.id } } },
    });
    const stored = await testDb().image.findUniqueOrThrow({
      where: { id: image.id },
    });

    const res = await save({
      heroImage: {
        connect: { id: image.id },
        update: {
          cropPosition: stored.cropPosition,
          alt_de: stored.alt_de,
          alt_en: stored.alt_en,
          credits_de: stored.credits_de,
          credits_en: stored.credits_en,
        },
      },
    });

    expect(res.errors).toBeUndefined();
  });

  it("a contributor cannot change the text of the hero image that an editor uploaded: Access Denied, image unchanged", async () => {
    const { save, contributor } = await ownRecord("event");
    const image = await getFactories().image({
      ownerId: getBaseline().users.editor.id,
      alt: { de: "Original", en: "Original" },
    });
    const own = await testDb().event.findFirstOrThrow({
      where: { ownerId: contributor.user.id },
    });
    await testDb().event.update({
      where: { id: own.id },
      data: { heroImage: { connect: { id: image.id } } },
    });

    const res = await save({
      heroImage: {
        connect: { id: image.id },
        update: { cropPosition: 0, alt_de: "Geändert" },
      },
    });

    expect(codeOf(res)).toBe("FORBIDDEN");
    expect(
      (await testDb().image.findUniqueOrThrow({ where: { id: image.id } }))
        .alt_de
    ).toBe("Original");
  });
});

describe("relation JSON inputs on an own location (contributor)", () => {
  it("a contributor cannot make themselves administrator through the hero image of an own location (role unchanged)", () =>
    heroImageEscalation("location"));
  it("a contributor cannot rewrite another user's image through the hero image input of an own location", () =>
    foreignImageRewrite("location"));
  it("a contributor cannot rename a taxonomy term through the terms input of an own location", () =>
    termRename("location"));
});

describe("gallery input on an own event (contributor)", () => {
  it("a contributor cannot create images through the images input of an own event", async () => {
    const { save, contributor } = await ownRecord("event");
    const imagesBefore = await testDb().image.count();

    const res = await save({
      images: {
        create: [
          {
            alt_de: "neu",
            nanoid: "x",
            meta: {},
            owner: { connect: { id: contributor.user.id } },
          },
        ],
      },
    });

    expect(codeOf(res)).toBe("BAD_USER_INPUT");
    expect(await testDb().image.count()).toBe(imagesBefore);
  });

  it("a contributor cannot update an image through the images input that is not in the new gallery: invalid input, image unchanged", async () => {
    const { save, contributor } = await ownRecord("event");
    const f = getFactories();
    const inSet = await f.image({ ownerId: contributor.user.id });
    const outside = await f.image({
      ownerId: contributor.user.id,
      alt: { de: "Original", en: "Original" },
    });

    const res = await save({
      images: {
        set: [{ id: inSet.id }],
        update: [{ where: { id: outside.id }, data: { alt_de: "Geändert" } }],
      },
    });

    expect(codeOf(res)).toBe("BAD_USER_INPUT");
    expect(res.errors?.[0]?.message).toBe("Invalid images input");
    expect(
      (await testDb().image.findUniqueOrThrow({ where: { id: outside.id } }))
        .alt_de
    ).toBe("Original");
  });

  it("a contributor cannot rewrite another user's image through the images input of an own event", async () => {
    const { save } = await ownRecord("event");
    const foreign = await getFactories().image({
      ownerId: getBaseline().users.editor.id,
      alt: { de: "Original", en: "Original" },
    });
    const before = await testDb().image.findUniqueOrThrow({
      where: { id: foreign.id },
    });

    const res = await save({
      images: {
        set: [{ id: foreign.id }],
        update: [
          {
            where: { id: foreign.id },
            data: { alt_de: "Gekapert", status: 6 },
          },
        ],
      },
    });

    expect(res.errors?.length ?? 0).toBeGreaterThan(0);
    const after = await testDb().image.findUniqueOrThrow({
      where: { id: foreign.id },
    });
    expect({ status: after.status, alt_de: after.alt_de }).toEqual({
      status: before.status,
      alt_de: before.alt_de,
    });
  });

  it("a contributor cannot link an image of an editor to the gallery of an own event", async () => {
    const { save, contributor } = await ownRecord("event");
    const foreign = await getFactories().image({
      ownerId: getBaseline().users.editor.id,
    });

    const res = await save({ images: { connect: [{ id: foreign.id }] } });

    expect(codeOf(res)).toBe("FORBIDDEN");
    expect(
      await testDb().event.count({
        where: {
          ownerId: contributor.user.id,
          images: { some: { id: foreign.id } },
        },
      })
    ).toBe(0);
  });

  it("a contributor saves an own event whose gallery holds an image of an editor: the new order is written, the texts are unchanged", async () => {
    const { save, contributor } = await ownRecord("event");
    const foreign = await getFactories().image({
      ownerId: getBaseline().users.editor.id,
      alt: { de: "Original", en: "Original" },
    });
    const own = await testDb().event.findFirstOrThrow({
      where: { ownerId: contributor.user.id },
    });
    await testDb().event.update({
      where: { id: own.id },
      data: { images: { connect: { id: foreign.id } } },
    });
    const stored = await testDb().image.findUniqueOrThrow({
      where: { id: foreign.id },
    });

    const res = await save({
      images: {
        set: [{ id: foreign.id }],
        update: [
          {
            where: { id: foreign.id },
            data: {
              orderNumber: 3,
              alt_de: stored.alt_de,
              alt_en: stored.alt_en,
              credits_de: stored.credits_de,
              credits_en: stored.credits_en,
            },
          },
        ],
      },
    });

    expect(res.errors).toBeUndefined();
    expect(
      await testDb().image.findUniqueOrThrow({ where: { id: foreign.id } })
    ).toMatchObject({ orderNumber: 3, alt_de: "Original" });
  });
});

describe("relation JSON inputs on an own location: variants and the shapes the admin app sends", () => {
  it("a contributor cannot create images through the images input of an own location", async () => {
    const { save, contributor } = await ownRecord("location");
    const imagesBefore = await testDb().image.count();

    const res = await save({
      images: {
        create: [
          {
            alt_de: "neu",
            nanoid: "x",
            meta: {},
            owner: { connect: { id: contributor.user.id } },
          },
        ],
      },
    });

    expect(codeOf(res)).toBe("BAD_USER_INPUT");
    expect(await testDb().image.count()).toBe(imagesBefore);
  });

  it("a contributor cannot update an image through the images input that is not in the new gallery: invalid input, image unchanged", async () => {
    const { save, contributor } = await ownRecord("location");
    const f = getFactories();
    const inSet = await f.image({ ownerId: contributor.user.id });
    const outside = await f.image({
      ownerId: contributor.user.id,
      alt: { de: "Original", en: "Original" },
    });

    const res = await save({
      images: {
        set: [{ id: inSet.id }],
        update: [{ where: { id: outside.id }, data: { alt_de: "Geändert" } }],
      },
    });

    expect(codeOf(res)).toBe("BAD_USER_INPUT");
    expect(res.errors?.[0]?.message).toBe("Invalid images input");
    expect(
      (await testDb().image.findUniqueOrThrow({ where: { id: outside.id } }))
        .alt_de
    ).toBe("Original");
  });

  it("a contributor saves an own location with terms, primary terms, hero image and gallery in the shapes the admin app sends", async () => {
    const { save, contributor } = await ownRecord("location");
    const f = getFactories();
    const [konzert] = getBaseline().eventType.terms;
    const hero = await f.image({ ownerId: contributor.user.id });
    const first = await f.image({ ownerId: contributor.user.id });
    const second = await f.image({ ownerId: contributor.user.id });
    const text = {
      alt_de: "Bild",
      alt_en: "Image",
      credits_de: "Foto",
      credits_en: "Photo",
    };

    const res = await save({
      terms: { set: [{ id: konzert.id }] },
      primaryTerms: { set: [{ id: konzert.id }] },
      heroImage: {
        connect: { id: hero.id },
        update: { cropPosition: 2, ...text },
      },
      images: {
        set: [{ id: second.id }, { id: first.id }],
        update: [
          { where: { id: second.id }, data: { orderNumber: 0, ...text } },
          { where: { id: first.id }, data: { orderNumber: 1, ...text } },
        ],
      },
    });

    expect(res.errors).toBeUndefined();
    const row = await testDb().location.findFirstOrThrow({
      where: { ownerId: contributor.user.id },
      include: {
        terms: true,
        primaryTerms: true,
        heroImage: true,
        images: { orderBy: { orderNumber: "asc" } },
      },
    });
    expect(row.terms.map((t) => t.id)).toEqual([konzert.id]);
    expect(row.primaryTerms.map((t) => t.id)).toEqual([konzert.id]);
    expect(row.heroImage).toMatchObject({
      id: hero.id,
      cropPosition: 2,
      alt_en: "Image",
    });
    expect(row.images.map((i) => i.id)).toEqual([second.id, first.id]);
  });

  it("a contributor saves an own location whose gallery holds an image of an editor: the new order of the gallery is written, the texts are unchanged", async () => {
    const { save, contributor } = await ownRecord("location");
    const foreign = await getFactories().image({
      ownerId: getBaseline().users.editor.id,
      alt: { de: "Original", en: "Original" },
    });
    const own = await testDb().location.findFirstOrThrow({
      where: { ownerId: contributor.user.id },
    });
    await testDb().location.update({
      where: { id: own.id },
      data: { images: { connect: { id: foreign.id } } },
    });
    const stored = await testDb().image.findUniqueOrThrow({
      where: { id: foreign.id },
    });

    const res = await save({
      images: {
        set: [{ id: foreign.id }],
        update: [
          {
            where: { id: foreign.id },
            data: {
              orderNumber: 3,
              alt_de: stored.alt_de,
              alt_en: stored.alt_en,
              credits_de: stored.credits_de,
              credits_en: stored.credits_en,
            },
          },
        ],
      },
    });

    expect(res.errors).toBeUndefined();
    expect(
      await testDb().image.findUniqueOrThrow({ where: { id: foreign.id } })
    ).toMatchObject({ orderNumber: 3, alt_de: "Original" });
  });

  it("a contributor saves a new location with terms and primary terms connected by id", async () => {
    const api = await startTestApi();
    const contributor = await api.loginAs("contributor");
    const [konzert] = getBaseline().eventType.terms;

    const res = await api.gql(
      "mutation ($data: LocationUpsertInput!) { locationCreate(data: $data) { id } }",
      {
        data: {
          title: { de: "Neuer Ort", en: "New place" },
          slug: { de: "neuer-ort", en: "new-place" },
          status: PublishStatus.DRAFT,
          owner: { connect: { id: contributor.user.id } },
          terms: { connect: [{ id: konzert.id }] },
          primaryTerms: { connect: [{ id: konzert.id }] },
        },
      },
      { as: contributor }
    );
    const resData = expectData<OneData<"locationCreate", { id: number }>>(res);

    expect(res.errors).toBeUndefined();
    const row = await testDb().location.findUniqueOrThrow({
      where: { id: resData.locationCreate.id },
      include: { terms: true, primaryTerms: true },
    });
    expect([row.terms.length, row.primaryTerms.length]).toEqual([1, 1]);
  });
});

describe("event create in the shape of the admin app", () => {
  it("an editor creates an event with owner, location, dates, terms and a hero image connected by id", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const f = getFactories();
    const loc = await f.location();
    const image = await f.image({ ownerId: editor.user.id });
    const [konzert] = getBaseline().eventType.terms;

    const res = await api.gql(
      eventCreateMutationGQL,
      {
        data: {
          ...createPayload({
            ownerId: editor.user.id,
            locationId: loc.id,
            termIds: [konzert.id],
            dates: [
              {
                date: "2030-05-01T00:00:00.000Z",
                begin: "2030-05-01T08:00:00.000Z",
                end: "2030-05-01T16:00:00.000Z",
              },
            ],
            slugDe: "neu-shape",
          }),
          heroImage: { connect: { id: image.id } },
        },
      },
      { as: editor }
    );
    const resData = expectData<OneData<"eventCreate", { id: number }>>(res);

    expect(res.errors).toBeUndefined();
    const row = await testDb().event.findUniqueOrThrow({
      where: { id: resData.eventCreate.id },
      include: { dates: true, terms: true, locations: true },
    });
    expect([
      row.dates.length,
      row.terms.length,
      row.locations.length,
      row.heroImageId,
    ]).toEqual([1, 1, 1, image.id]);
  });
});

describe("tourReorderTourStops", () => {
  it("a contributor cannot renumber the stops of another user's tour through an own tour", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const loc = await getFactories().location();
    const own = await contentTour({ ownerId: base.users.contributor.id });
    await contentTourStop({
      tourId: own.id,
      locationId: loc.id,
      ownerId: base.users.contributor.id,
      number: 1,
    });
    const foreign = await contentTour({ ownerId: base.users.editor.id });
    const a = await contentTourStop({
      tourId: foreign.id,
      locationId: loc.id,
      number: 1,
    });
    const b = await contentTourStop({
      tourId: foreign.id,
      locationId: loc.id,
      number: 2,
    });
    const contributor = await api.loginAs("contributor");

    await api.gql(
      "mutation ($id: Int!, $data: [TourStopOrderInput]!) { tourReorderTourStops(id: $id, data: $data) { id } }",
      {
        id: own.id,
        data: [
          { id: a.id, number: 5 },
          { id: b.id, number: 1 },
        ],
      },
      { as: contributor }
    );
    const numbers = (
      await testDb().tourStop.findMany({
        where: { tourId: foreign.id },
        orderBy: { id: "asc" },
      })
    ).map((s) => s.number);
    expect(numbers).toEqual([1, 2]);
  });
});

describe("taxonomy modules input (editor)", () => {
  const TAX_UPDATE =
    "mutation ($id: Int!, $data: TaxonomyUpsertInput!) { taxonomyUpdate(id: $id, data: $data) { id } }";
  const taxData = (modules: unknown) => ({
    name: { de: "Veranstaltungsart", en: "Event type" },
    slug: { de: "veranstaltungsart", en: "event-type" },
    hasIcons: false,
    hasReducedVisibility: false,
    hasColor: false,
    isRequired: false,
    collectPrimaryTerm: false,
    modules,
  });

  it("an editor connects the taxonomy to a module with connect", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const editor = await api.loginAs("editor");

    const res = await api.gql(
      TAX_UPDATE,
      {
        id: base.eventType.taxonomyId,
        data: taxData({ connect: [{ id: base.modules.event.id }] }),
      },
      { as: editor }
    );
    expect(res.errors).toBeUndefined();
  });

  it("an editor cannot rename a module through the taxonomy modules input", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const before = await testDb().module.findUnique({
      where: { id: base.modules.event.id },
    });
    const editor = await api.loginAs("editor");

    await api.gql(
      TAX_UPDATE,
      {
        id: base.eventType.taxonomyId,
        data: taxData({
          connect: [{ id: base.modules.event.id }],
          update: [
            {
              where: { id: base.modules.event.id },
              data: { key: "x", withTaxonomies: false },
            },
          ],
        }),
      },
      { as: editor }
    );
    const after = await testDb().module.findUnique({
      where: { id: base.modules.event.id },
    });
    expect({ key: after?.key, withTaxonomies: after?.withTaxonomies }).toEqual({
      key: before?.key,
      withTaxonomies: before?.withTaxonomies,
    });
  });

  it("an editor sets the modules of a taxonomy with set", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const editor = await api.loginAs("editor");

    const res = await api.gql(
      TAX_UPDATE,
      {
        id: base.eventType.taxonomyId,
        data: taxData({ set: [{ id: base.modules.event.id }] }),
      },
      { as: editor }
    );

    expect(res.errors).toBeUndefined();
  });

  it("an editor cannot create or connect-or-create modules through the taxonomy modules input of a new taxonomy", async () => {
    const api = await startTestApi();
    const before = await testDb().module.count();
    const editor = await api.loginAs("editor");

    const created = await api.gql(
      TAX_CREATE,
      { data: taxData({ create: [{ key: "x", withTaxonomies: true }] }) },
      { as: editor }
    );
    const connectOrCreate = await api.gql(
      TAX_CREATE,
      {
        data: {
          ...taxData({
            connectOrCreate: [
              {
                where: { id: 999999 },
                create: { key: "y", withTaxonomies: true },
              },
            ],
          }),
          slug: { de: "zwei", en: "two" },
        },
      },
      { as: editor }
    );

    expect([codeOf(created), codeOf(connectOrCreate)]).toEqual([
      "BAD_USER_INPUT",
      "BAD_USER_INPUT",
    ]);
    expect(await testDb().module.count()).toBe(before);
  });

  it("an editor creates a taxonomy with modules connected by id", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const editor = await api.loginAs("editor");

    const res = await api.gql(
      TAX_CREATE,
      {
        data: {
          ...taxData({ connect: [{ id: base.modules.event.id }] }),
          slug: { de: "neu-tax", en: "new-tax" },
        },
      },
      { as: editor }
    );

    expect(res.errors).toBeUndefined();
  });

  it("an editor cannot delete modules through the taxonomy modules input", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const before = await testDb().module.count();
    const editor = await api.loginAs("editor");

    await api.gql(
      TAX_UPDATE,
      { id: base.eventType.taxonomyId, data: taxData({ deleteMany: {} }) },
      { as: editor }
    );
    expect(await testDb().module.count()).toBe(before);
  });
});
