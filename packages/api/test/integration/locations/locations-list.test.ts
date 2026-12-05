/**
 * `locations` list query: visibility per role, paging, sorting, the admin list's filter shapes
 * (Locations/Index.tsx through `adminTableCreateQueryVariables`), selected fields and relations.
 */
import type { LocationsData } from "./types";
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories } from "../../support/db";
import { PublishStatus } from "../../support/factories";
import {
  LOCATIONS_IDS_QUERY,
  LOCATIONS_INDEX_QUERY,
  LOCATIONS_WITH_RELATIONS_QUERY,
} from "./documents";
import { idsOf } from "../events/helpers";
import { expectFound } from "../../support/graphql-result";

const { DRAFT, FORREVIEW, PUBLISHED, TRASHED, SUGGESTION } = PublishStatus;

async function mixedStatuses() {
  const base = getBaseline();
  const f = getFactories();
  const editorId = base.users.editor.id;
  const contributorId = base.users.contributor.id;
  return {
    pubEditor: await f.location({ status: PUBLISHED, ownerId: editorId }),
    draftEditor: await f.location({ status: DRAFT, ownerId: editorId }),
    pubContrib: await f.location({ status: PUBLISHED, ownerId: contributorId }),
    draftContrib: await f.location({ status: DRAFT, ownerId: contributorId }),
    trashedContrib: await f.location({
      status: TRASHED,
      ownerId: contributorId,
    }),
    suggestionContrib: await f.location({
      status: SUGGESTION,
      ownerId: contributorId,
    }),
  };
}

describe("locations: visibility", () => {
  it("anonymous callers get only PUBLISHED locations and a matching totalCount (L-A1)", async () => {
    const api = await startTestApi();
    const l = await mixedStatuses();

    const res = await api.gql<LocationsData>(LOCATIONS_IDS_QUERY, {});
    expect(res.errors).toBeUndefined();
    expect(idsOf(res.data?.locations?.locations)).toEqual(
      [l.pubEditor.id, l.pubContrib.id].sort((a, b) => a - b)
    );
    expect(res.data?.locations?.totalCount).toBe(2);
  });

  it("a contributor gets only own locations, in any status (L-A2)", async () => {
    const api = await startTestApi();
    const l = await mixedStatuses();
    const contributor = await api.loginAs("contributor");

    const res = await api.gql<LocationsData>(
      LOCATIONS_IDS_QUERY,
      {},
      { as: contributor }
    );
    expect(res.errors).toBeUndefined();
    const own = [
      l.pubContrib.id,
      l.draftContrib.id,
      l.trashedContrib.id,
      l.suggestionContrib.id,
    ].sort((a, b) => a - b);
    expect(idsOf(res.data?.locations?.locations)).toEqual(own);
    expect(res.data?.locations?.totalCount).toBe(own.length);
  });

  it("an editor gets the locations of all owners (L-A3)", async () => {
    const api = await startTestApi();
    const l = await mixedStatuses();
    const editor = await api.loginAs("editor");

    const res = await api.gql<LocationsData>(
      LOCATIONS_IDS_QUERY,
      {},
      { as: editor }
    );
    expect(res.errors).toBeUndefined();
    const owners = new Set(
      (res.data?.locations?.locations ?? []).map(
        (x: { ownerId: number }) => x.ownerId
      )
    );
    expect(owners).toEqual(
      new Set([
        getBaseline().users.editor.id,
        getBaseline().users.contributor.id,
      ])
    );
    expect(idsOf(res.data?.locations?.locations)).toEqual(
      expect.arrayContaining([
        l.draftEditor.id,
        l.draftContrib.id,
        l.pubEditor.id,
      ])
    );
  });

  it("anonymous where: { status: DRAFT } still returns only PUBLISHED locations (L-A4)", async () => {
    const api = await startTestApi();
    const l = await mixedStatuses();

    const res = await api.gql<LocationsData>(LOCATIONS_IDS_QUERY, {
      where: { status: DRAFT },
    });
    expect(res.errors).toBeUndefined();
    const statuses = (res.data?.locations?.locations ?? []).map(
      (x: { status: number }) => x.status
    );
    expect(statuses.every((s: number) => s === PUBLISHED)).toBe(true);
    expect(idsOf(res.data?.locations?.locations)).not.toContain(
      l.draftEditor.id
    );
    expect(idsOf(res.data?.locations?.locations)).not.toContain(
      l.draftContrib.id
    );
    expect(idsOf(res.data?.locations?.locations)).toEqual(
      [l.pubEditor.id, l.pubContrib.id].sort((a, b) => a - b)
    );
  });

  it("a contributor filtering on another owner still gets only own locations (L-A5)", async () => {
    const api = await startTestApi();
    const l = await mixedStatuses();
    const contributor = await api.loginAs("contributor");

    const res = await api.gql<LocationsData>(
      LOCATIONS_IDS_QUERY,
      { where: { owner: { id: getBaseline().users.editor.id } } },
      { as: contributor }
    );
    expect(res.errors).toBeUndefined();
    const ids = idsOf(res.data?.locations?.locations);
    expect(ids).not.toContain(l.pubEditor.id);
    expect(ids).not.toContain(l.draftEditor.id);
    for (const x of res.data?.locations?.locations ?? [])
      expect(x.ownerId).toBe(getBaseline().users.contributor.id);
    expect(ids).toEqual(
      [
        l.pubContrib.id,
        l.draftContrib.id,
        l.trashedContrib.id,
        l.suggestionContrib.id,
      ].sort((a, b) => a - b)
    );
  });
});

describe("locations: paging, sorting, filters", () => {
  it("pageIndex/pageSize return the right slice and totalCount stays the full count (L-A6)", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const ids: number[] = [];
    for (let i = 0; i < 7; i += 1) ids.push((await f.location()).id);
    const editor = await api.loginAs("editor");

    const page1 = await api.gql<LocationsData>(
      LOCATIONS_IDS_QUERY,
      { orderBy: { id: "asc" }, pageIndex: 1, pageSize: 3 },
      { as: editor }
    );
    expect(page1.errors).toBeUndefined();
    expect(
      page1.data?.locations?.locations.map((x: { id: number }) => x.id)
    ).toEqual(ids.slice(3, 6));
    expect(page1.data?.locations?.totalCount).toBe(7);

    const page2 = await api.gql<LocationsData>(
      LOCATIONS_IDS_QUERY,
      { orderBy: { id: "asc" }, pageIndex: 2, pageSize: 3 },
      { as: editor }
    );
    expect(
      page2.data?.locations?.locations.map((x: { id: number }) => x.id)
    ).toEqual(ids.slice(6));
    expect(page2.data?.locations?.totalCount).toBe(7);
  });

  it("orderBy title_de asc and the admin default updatedAt desc sort the list (L-A7)", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const c = await f.location({
      title: "Cäsar",
      updatedAt: new Date("2030-01-02T00:00:00Z"),
    });
    const a = await f.location({
      title: "Anton",
      updatedAt: new Date("2030-01-01T00:00:00Z"),
    });
    const b = await f.location({
      title: "Berta",
      updatedAt: new Date("2030-01-03T00:00:00Z"),
    });
    const editor = await api.loginAs("editor");

    const byTitle = await api.gql<LocationsData>(
      LOCATIONS_INDEX_QUERY,
      { orderBy: { title_de: "asc" }, pageIndex: 0, pageSize: 30 },
      { as: editor }
    );
    expect(byTitle.errors).toBeUndefined();
    expect(
      byTitle.data?.locations?.locations.map((x: { id: number }) => x.id)
    ).toEqual([a.id, b.id, c.id]);

    const byUpdated = await api.gql<LocationsData>(
      LOCATIONS_INDEX_QUERY,
      { orderBy: { updatedAt: "desc" }, pageIndex: 0, pageSize: 30 },
      { as: editor }
    );
    expect(byUpdated.errors).toBeUndefined();
    expect(
      byUpdated.data?.locations?.locations.map((x: { id: number }) => x.id)
    ).toEqual([b.id, c.id, a.id]);
  });

  it("the admin filter (AND of keyword, status in, terms some id in) returns matching rows only (L-A8)", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const tax = await f.taxonomy({
      name: "Sparte",
      modules: ["location"],
      terms: ["Kunst", "Musik", "Tanz"],
    });
    const [kunst, musik, tanz] = tax.terms.map((t) => t.id);
    const hit1 = await f.location({
      title: "Galerie Nord",
      status: DRAFT,
      terms: [kunst],
    });
    const hit2 = await f.location({
      title: "Galerie Süd",
      status: FORREVIEW,
      terms: [musik],
    });
    await f.location({
      title: "Galerie West",
      status: PUBLISHED,
      terms: [kunst],
    }); // wrong status
    await f.location({ title: "Galerie Ost", status: DRAFT, terms: [tanz] }); // wrong term
    await f.location({ title: "Halle Nord", status: DRAFT, terms: [kunst] }); // wrong keyword
    const editor = await api.loginAs("editor");

    const where = {
      AND: [
        { fullText: { contains: "galerie", mode: "insensitive" } },
        { status: { in: [DRAFT, FORREVIEW] } },
        { terms: { some: { id: { in: [kunst, musik] } } } },
      ],
    };
    const res = await api.gql<LocationsData>(
      LOCATIONS_INDEX_QUERY,
      { where, orderBy: { updatedAt: "desc" }, pageIndex: 0, pageSize: 30 },
      { as: editor }
    );
    expect(res.errors).toBeUndefined();
    expect(idsOf(res.data?.locations?.locations)).toEqual(
      [hit1.id, hit2.id].sort((a, b) => a - b)
    );
    expect(res.data?.locations?.totalCount).toBe(2);
  });

  it("terms AND mode (one `terms some id equals` per term) returns only locations with all terms (L-A9)", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const tax = await f.taxonomy({
      name: "Sparte",
      modules: ["location"],
      terms: ["Kunst", "Musik"],
    });
    const [kunst, musik] = tax.terms.map((t) => t.id);
    const both = await f.location({ terms: [kunst, musik] });
    await f.location({ terms: [kunst] });
    await f.location({ terms: [musik] });
    const editor = await api.loginAs("editor");

    const where = {
      AND: [
        { terms: { some: { id: { equals: kunst } } } },
        { terms: { some: { id: { equals: musik } } } },
      ],
    };
    const res = await api.gql<LocationsData>(
      LOCATIONS_IDS_QUERY,
      { where },
      { as: editor }
    );
    expect(res.errors).toBeUndefined();
    expect(idsOf(res.data?.locations?.locations)).toEqual([both.id]);
    expect(res.data?.locations?.totalCount).toBe(1);
  });
});

describe("locations: selected fields and relations", () => {
  it("only totalCount, only locations, and a zero count each return what was selected (L-A10)", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const a = await f.location();
    const b = await f.location();
    const editor = await api.loginAs("editor");

    const countOnly = await api.gql<LocationsData>(
      "query { locations { totalCount } }",
      {},
      { as: editor }
    );
    expect(countOnly.errors).toBeUndefined();
    expect(countOnly.data?.locations).toEqual({ totalCount: 2 });

    const itemsOnly = await api.gql<LocationsData>(
      "query { locations { locations { id } } }",
      {},
      { as: editor }
    );
    expect(itemsOnly.errors).toBeUndefined();
    expect(idsOf(itemsOnly.data?.locations?.locations)).toEqual([a.id, b.id]);

    const none = await api.gql<LocationsData>(
      LOCATIONS_IDS_QUERY,
      { where: { id: -1 } },
      { as: editor }
    );
    expect(none.errors).toBeUndefined();
    expect(none.data?.locations).toEqual({ totalCount: 0, locations: [] });
  });

  it("terms, primaryTerms and heroImage are populated in the list when selected (L-A11)", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const tax = await f.taxonomy({
      name: "Sparte",
      modules: ["location"],
      terms: ["Kunst", "Musik"],
    });
    const [kunst, musik] = tax.terms.map((t) => t.id);
    const loc = await f.location({
      terms: [kunst, musik],
      primaryTerms: [kunst],
      heroImage: { cropPosition: 2, alt: { de: "Fassade", en: "Facade" } },
    });
    const editor = await api.loginAs("editor");

    const res = await api.gql<LocationsData>(
      LOCATIONS_WITH_RELATIONS_QUERY,
      { where: { id: loc.id } },
      { as: editor }
    );
    expect(res.errors).toBeUndefined();
    const [row] = res.data?.locations?.locations ?? [];
    expect(idsOf(row?.terms)).toEqual([kunst, musik].sort((a, b) => a - b));
    expect(row?.primaryTerms).toEqual([
      { id: kunst, name: { de: "Kunst", en: "Kunst" } },
    ]);
    expect(row?.heroImage).toEqual({
      id: expectFound(loc.heroImage, "hero image").id,
      cropPosition: 2,
      alt: { de: "Fassade", en: "Facade" },
    });
  });
});
