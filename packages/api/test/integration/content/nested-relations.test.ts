/**
 * Relation JSON inputs of content saves (`heroImage`, `terms`), the tour stop reorder
 * and the taxonomy `modules` input: nested Prisma operations sent by the client must
 * not write to users, other users' images, terms, other tours' stops or modules.
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { PublishStatus } from "../../support/factories";
import { eventUpdateMutationGQL, updatePayload } from "../events/documents";
import { formStateOf } from "../events/helpers";
import { contentTour, contentTourStop } from "./helpers";

const LOCATION_UPDATE = "mutation ($id: Int!, $data: LocationUpsertInput!) { locationUpdate(id: $id, data: $data) { id } }";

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
      api.gql(eventUpdateMutationGQL, { id: ev.id, data: { ...updatePayload(await formStateOf(ev.id)), ...extra } }, { as: contributor });
    return { api, contributor, save };
  }
  const loc = await f.location({ ownerId, status: PublishStatus.DRAFT });
  const row = (await testDb().location.findUnique({ where: { id: loc.id } }))!;
  const base = {
    title: { de: row.title_de, en: row.title_en },
    slug: { de: row.slug_de, en: row.slug_en },
    status: PublishStatus.DRAFT,
    owner: { connect: { id: ownerId } },
  };
  const save = async (extra: Record<string, unknown>) => api.gql(LOCATION_UPDATE, { id: loc.id, data: { ...base, ...extra } }, { as: contributor });
  return { api, contributor, save };
}

async function heroImageEscalation(target: Target) {
  const { contributor, save } = await ownRecord(target);
  const img = await getFactories().image({ ownerId: contributor.user.id });

  await save({ heroImage: { connect: { id: img.id }, update: { owner: { update: { role: "administrator" } } } } });
  expect((await testDb().user.findUnique({ where: { id: contributor.user.id } }))?.role).toBe("contributor");
}

async function foreignImageRewrite(target: Target) {
  const { save } = await ownRecord(target);
  const foreign = await getFactories().image({ ownerId: getBaseline().users.editor.id });
  const before = await testDb().image.findUnique({ where: { id: foreign.id } });

  await save({ heroImage: { connect: { id: foreign.id }, update: { status: 6, alt_de: "Gekapert", meta: { originalFilePath: "/tmp/elsewhere.jpg" } } } });
  const after = await testDb().image.findUnique({ where: { id: foreign.id } });
  expect({ status: after?.status, alt_de: after?.alt_de, meta: after?.meta }).toEqual({ status: before?.status, alt_de: before?.alt_de, meta: before?.meta });
}

async function termRename(target: Target) {
  const { save } = await ownRecord(target);
  const [konzert] = getBaseline().eventType.terms;

  await save({ terms: { connect: [{ id: konzert.id }], update: [{ where: { id: konzert.id }, data: { name_de: "Umbenannt" } }] } });
  expect((await testDb().term.findUnique({ where: { id: konzert.id } }))?.name_de).toBe(konzert.name_de);
}

async function termDelete(target: Target) {
  const { save } = await ownRecord(target);
  const [konzert] = getBaseline().eventType.terms;
  // connect first so that the term is related to the record
  await save({ terms: { connect: [{ id: konzert.id }] } });

  await save({ terms: { delete: [{ id: konzert.id }] } });
  expect(await testDb().term.findUnique({ where: { id: konzert.id } })).not.toBeNull();
}

describe("relation JSON inputs on an own event (contributor)", () => {
  it("a contributor saves an own event with the hero image shape the admin app sends", async () => {
    const { contributor, save } = await ownRecord("event");
    const img = await getFactories().image({ ownerId: contributor.user.id });

    const res = await save({ heroImage: { connect: { id: img.id }, update: { cropPosition: 1, alt_de: "Bühne", alt_en: "Stage", credits_de: "", credits_en: "" } } });
    expect(res.errors).toBeUndefined();
    expect((await testDb().image.findUnique({ where: { id: img.id } }))?.alt_de).toBe("Bühne");
  });

  it("[BUG] KB-802 a contributor cannot make themselves administrator through the hero image of an own event (role unchanged)", () => heroImageEscalation("event"));
  it("[BUG] KB-802 a contributor cannot rewrite another user's image through the hero image input of an own event", () => foreignImageRewrite("event"));
  it("[BUG] KB-802 a contributor cannot rename a taxonomy term through the terms input of an own event", () => termRename("event"));
  it("[BUG] KB-802 a contributor cannot delete a taxonomy term through the terms input of an own event", () => termDelete("event"));
});

describe("relation JSON inputs on an own location (contributor)", () => {
  it("[BUG] KB-802 a contributor cannot make themselves administrator through the hero image of an own location (role unchanged)", () => heroImageEscalation("location"));
  it("[BUG] KB-802 a contributor cannot rewrite another user's image through the hero image input of an own location", () => foreignImageRewrite("location"));
  it("[BUG] KB-802 a contributor cannot rename a taxonomy term through the terms input of an own location", () => termRename("location"));
});

describe("tourReorderTourStops", () => {
  it("[BUG] KB-803 a contributor cannot renumber the stops of another user's tour through an own tour", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const loc = await getFactories().location();
    const own = await contentTour({ ownerId: base.users.contributor.id });
    await contentTourStop({ tourId: own.id, locationId: loc.id, ownerId: base.users.contributor.id, number: 1 });
    const foreign = await contentTour({ ownerId: base.users.editor.id });
    const a = await contentTourStop({ tourId: foreign.id, locationId: loc.id, number: 1 });
    const b = await contentTourStop({ tourId: foreign.id, locationId: loc.id, number: 2 });
    const contributor = await api.loginAs("contributor");

    await api.gql(
      "mutation ($id: Int!, $data: [TourStopOrderInput]!) { tourReorderTourStops(id: $id, data: $data) { id } }",
      { id: own.id, data: [{ id: a.id, number: 5 }, { id: b.id, number: 1 }] },
      { as: contributor }
    );
    const numbers = (await testDb().tourStop.findMany({ where: { tourId: foreign.id }, orderBy: { id: "asc" } })).map((s) => s.number);
    expect(numbers).toEqual([1, 2]);
  });
});

describe("taxonomy modules input (editor)", () => {
  const TAX_UPDATE = "mutation ($id: Int!, $data: TaxonomyUpsertInput!) { taxonomyUpdate(id: $id, data: $data) { id } }";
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

    const res = await api.gql(TAX_UPDATE, { id: base.eventType.taxonomyId, data: taxData({ connect: [{ id: base.modules.event.id }] }) }, { as: editor });
    expect(res.errors).toBeUndefined();
  });

  it("[BUG] KB-804 an editor cannot rename a module through the taxonomy modules input", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const before = await testDb().module.findUnique({ where: { id: base.modules.event.id } });
    const editor = await api.loginAs("editor");

    await api.gql(
      TAX_UPDATE,
      {
        id: base.eventType.taxonomyId,
        data: taxData({ connect: [{ id: base.modules.event.id }], update: [{ where: { id: base.modules.event.id }, data: { key: "x", withTaxonomies: false } }] }),
      },
      { as: editor }
    );
    const after = await testDb().module.findUnique({ where: { id: base.modules.event.id } });
    expect({ key: after?.key, withTaxonomies: after?.withTaxonomies }).toEqual({ key: before?.key, withTaxonomies: before?.withTaxonomies });
  });

  it("[BUG] KB-804 an editor cannot delete modules through the taxonomy modules input", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const before = await testDb().module.count();
    const editor = await api.loginAs("editor");

    await api.gql(TAX_UPDATE, { id: base.eventType.taxonomyId, data: taxData({ deleteMany: {} }) }, { as: editor });
    expect(await testDb().module.count()).toBe(before);
  });
});
