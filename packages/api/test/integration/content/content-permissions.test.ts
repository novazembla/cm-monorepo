/**
 * Contributors updating their own locations, tours and pages: the `owner` JSON input
 * must not write to the owner's user record, must not hand the record to another user,
 * and must not publish it (the same rules the event mutations should follow).
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { PublishStatus } from "../../support/factories";
import { contentPage, contentTour } from "./helpers";

const ml = (s: string) => ({ de: s, en: s });

type Kind = "location" | "tour" | "page";

const MUTATION: Record<Kind, string> = {
  location: "mutation ($id: Int!, $data: LocationUpsertInput!) { locationUpdate(id: $id, data: $data) { id } }",
  tour: "mutation ($id: Int!, $data: TourUpsertInput!) { tourUpdate(id: $id, data: $data) { id } }",
  page: "mutation ($id: Int!, $data: PageUpsertInput!) { pageUpdate(id: $id, data: $data) { id } }",
};

/** A DRAFT record of the given kind owned by the baseline contributor, and its update payload base. */
async function ownDraft(kind: Kind) {
  const ownerId = getBaseline().users.contributor.id;
  if (kind === "location") {
    const { id } = await getFactories().location({ ownerId, status: PublishStatus.DRAFT });
    const row = (await testDb().location.findUnique({ where: { id } }))!;
    return { id, data: { title: ml(row.title_de), slug: { de: row.slug_de, en: row.slug_en }, status: PublishStatus.DRAFT } };
  }
  if (kind === "tour") {
    const t = await contentTour({ ownerId, status: PublishStatus.DRAFT });
    return {
      id: t.id,
      data: {
        title: ml("Tour"),
        slug: t.slug,
        duration: ml(""),
        distance: ml(""),
        teaser: ml(""),
        description: ml(""),
        path: {},
        status: PublishStatus.DRAFT,
        orderNumber: 1,
      },
    };
  }
  const p = await contentPage({ ownerId, status: PublishStatus.DRAFT });
  return { id: p.id, data: { title: ml("Seite"), slug: p.slug, intro: ml(""), content: ml(""), status: PublishStatus.DRAFT } };
}

const ownerOf = async (kind: Kind, id: number) =>
  kind === "location"
    ? (await testDb().location.findUnique({ where: { id } }))?.ownerId
    : kind === "tour"
      ? (await testDb().tour.findUnique({ where: { id } }))?.ownerId
      : (await testDb().page.findUnique({ where: { id } }))?.ownerId;

const statusOf = async (kind: Kind, id: number) =>
  kind === "location"
    ? (await testDb().location.findUnique({ where: { id } }))?.status
    : kind === "tour"
      ? (await testDb().tour.findUnique({ where: { id } }))?.status
      : (await testDb().page.findUnique({ where: { id } }))?.status;

async function ownConnectSaves(kind: Kind) {
  const api = await startTestApi();
  const own = await ownDraft(kind);
  const contributor = await api.loginAs("contributor");

  const res = await api.gql(MUTATION[kind], { id: own.id, data: { ...own.data, owner: { connect: { id: contributor.user.id } } } }, { as: contributor });
  expect(res.errors).toBeUndefined();
  expect(await ownerOf(kind, own.id)).toBe(contributor.user.id);
}

async function nestedOwnerUpdateKeepsRole(kind: Kind) {
  const api = await startTestApi();
  const own = await ownDraft(kind);
  const contributor = await api.loginAs("contributor");

  await api.gql(MUTATION[kind], { id: own.id, data: { ...own.data, owner: { update: { role: "administrator" } } } }, { as: contributor });
  expect((await testDb().user.findUnique({ where: { id: contributor.user.id } }))?.role).toBe("contributor");
}

async function ownerConnectKeepsOwner(kind: Kind) {
  const api = await startTestApi();
  const own = await ownDraft(kind);
  const contributor = await api.loginAs("contributor");

  await api.gql(MUTATION[kind], { id: own.id, data: { ...own.data, owner: { connect: { id: getBaseline().users.editor.id } } } }, { as: contributor });
  expect(await ownerOf(kind, own.id)).toBe(contributor.user.id);
}

async function publishKeepsDraft(kind: Kind) {
  const api = await startTestApi();
  const own = await ownDraft(kind);
  const contributor = await api.loginAs("contributor");

  await api.gql(
    MUTATION[kind],
    { id: own.id, data: { ...own.data, status: PublishStatus.PUBLISHED, owner: { connect: { id: contributor.user.id } } } },
    { as: contributor }
  );
  expect(await statusOf(kind, own.id)).toBe(PublishStatus.DRAFT);
}

describe("contributor updates an own location", () => {
  it("a contributor saves an own location with owner.connect to themselves", () => ownConnectSaves("location"));
  it("[BUG] KB-306 a contributor cannot make themselves administrator via locationUpdate owner.update (role unchanged)", () => nestedOwnerUpdateKeepsRole("location"));
  it("[BUG] KB-307 a contributor cannot hand an own location to another user via owner.connect", () => ownerConnectKeepsOwner("location"));
  it("[BUG] KB-308 a contributor cannot publish an own DRAFT location (status stays DRAFT)", () => publishKeepsDraft("location"));
});

describe("contributor updates an own tour", () => {
  it("a contributor saves an own tour with owner.connect to themselves", () => ownConnectSaves("tour"));
  it("[BUG] KB-309 a contributor cannot make themselves administrator via tourUpdate owner.update (role unchanged)", () => nestedOwnerUpdateKeepsRole("tour"));
  it("[BUG] KB-310 a contributor cannot hand an own tour to another user via owner.connect", () => ownerConnectKeepsOwner("tour"));
  it("[BUG] KB-311 a contributor cannot publish an own DRAFT tour (status stays DRAFT)", () => publishKeepsDraft("tour"));
});

describe("contributor updates an own page", () => {
  it("a contributor saves an own page with owner.connect to themselves", () => ownConnectSaves("page"));
  it("[BUG] KB-312 a contributor cannot make themselves administrator via pageUpdate owner.update (role unchanged)", () => nestedOwnerUpdateKeepsRole("page"));
  it("[BUG] KB-313 a contributor cannot hand an own page to another user via owner.connect", () => ownerConnectKeepsOwner("page"));
  it("[BUG] KB-314 a contributor cannot publish an own DRAFT page (status stays DRAFT)", () => publishKeepsDraft("page"));
});
