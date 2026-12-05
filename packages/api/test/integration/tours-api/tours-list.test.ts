/**
 * `tours` list: visibility per role, filters a caller cannot widen, paging and ordering, partial
 * selections, `tourStopCount` and the stops a list item carries.
 * The list includes stops without `orderBy`, so stops of `tours` are compared as sets.
 */
import type { ToursData } from "./types";
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories } from "../../support/db";
import { PublishStatus } from "../../support/factories";
import { TOURS_IDS_QUERY, TOURS_QUERY, TOUR_BY_SLUG_QUERY } from "./documents";
import { idsOf } from "../events/helpers";

const { DRAFT, FORREVIEW, PUBLISHED, TRASHED } = PublishStatus;

const TOURS_STOP_COUNT_ONLY = /* GraphQL */ `
  query tours($where: JSON) {
    tours(where: $where) { tours { id tourStopCount } }
  }
`;

const TOURS_WITH_STOPS = /* GraphQL */ `
  query tours($where: JSON) {
    tours(where: $where) { tours { id tourStopCount tourStops { id location { id } } } }
  }
`;

const countsById = (
  tours: { id: number; tourStopCount: number }[] | undefined
) => Object.fromEntries((tours ?? []).map((t) => [t.id, t.tourStopCount]));

/** A tour with three stops: two at published locations, one at a DRAFT location. */
async function tourWithMixedStops(slug: { de: string; en: string }) {
  const f = getFactories();
  const tour = await f.tour({ slug });
  const [pubA, hidden, pubB] = [
    await f.location({ title: "Ort A" }),
    await f.location({ title: "Ort versteckt", status: DRAFT }),
    await f.location({ title: "Ort B" }),
  ];
  const s1 = await f.tourStop({
    tourId: tour.id,
    locationId: pubA.id,
    ownerFromTour: true,
    number: 1,
  });
  const s2 = await f.tourStop({
    tourId: tour.id,
    locationId: hidden.id,
    ownerFromTour: true,
    number: 2,
  });
  const s3 = await f.tourStop({
    tourId: tour.id,
    locationId: pubB.id,
    ownerFromTour: true,
    number: 3,
  });
  return { tour, stops: { s1, s2, s3 }, locations: { pubA, hidden, pubB } };
}

describe("tours: visibility per role", () => {
  it("an anonymous caller lists only PUBLISHED tours and totalCount matches them (T-A1)", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const published = [await f.tour(), await f.tour()];
    for (const status of [DRAFT, FORREVIEW, TRASHED]) await f.tour({ status });

    const res = await api.gql<ToursData>(TOURS_QUERY, {});
    expect(res.errors).toBeUndefined();
    expect(idsOf(res.data?.tours?.tours)).toEqual(idsOf(published));
    expect(res.data?.tours?.totalCount).toBe(2);
    expect(
      res.data?.tours?.tours.every(
        (t: { status: number }) => t.status === PUBLISHED
      )
    ).toBe(true);
  });

  it("a contributor lists only own tours in any status incl. TRASHED; an editor lists the tours of all owners (T-A2)", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const base = getBaseline();
    const own = [];
    for (const status of [DRAFT, FORREVIEW, PUBLISHED, TRASHED])
      own.push(await f.tour({ ownerId: base.users.contributor.id, status }));
    const foreign = [
      await f.tour({ ownerId: base.users.editor.id }),
      await f.tour({ ownerId: base.users.administrator.id, status: DRAFT }),
    ];

    const contributor = await api.loginAs("contributor");
    const c = await api.gql<ToursData>(
      TOURS_IDS_QUERY,
      {},
      { as: contributor }
    );
    expect(c.errors).toBeUndefined();
    expect(idsOf(c.data?.tours?.tours)).toEqual(idsOf(own));
    expect(c.data?.tours?.totalCount).toBe(4);

    const editor = await api.loginAs("editor");
    const e = await api.gql<ToursData>(TOURS_IDS_QUERY, {}, { as: editor });
    expect(e.errors).toBeUndefined();
    expect(idsOf(e.data?.tours?.tours)).toEqual(idsOf([...own, ...foreign]));
    expect(e.data?.tours?.totalCount).toBe(6);
  });

  it("an anonymous where status DRAFT still lists only PUBLISHED tours; a contributor's where.owner of another user still lists only own tours (T-A3)", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const base = getBaseline();
    const pub = await f.tour();
    await f.tour({ status: DRAFT });
    const own = await f.tour({
      ownerId: base.users.contributor.id,
      status: DRAFT,
    });

    const anon = await api.gql<ToursData>(TOURS_IDS_QUERY, {
      where: { status: DRAFT },
    });
    expect(anon.errors).toBeUndefined();
    expect(idsOf(anon.data?.tours?.tours)).toEqual([pub.id]);
    expect(anon.data?.tours?.totalCount).toBe(1);

    const contributor = await api.loginAs("contributor");
    const c = await api.gql<ToursData>(
      TOURS_IDS_QUERY,
      { where: { owner: { id: base.users.editor.id } } },
      { as: contributor }
    );
    expect(c.errors).toBeUndefined();
    expect(idsOf(c.data?.tours?.tours)).toEqual([own.id]);
    expect(c.data?.tours?.totalCount).toBe(1);
  });
});

describe("tours: paging, ordering and partial selections", () => {
  it("pageIndex/pageSize with orderBy orderNumber and updatedAt desc return the right slice in order; totalCount stays the full count (T-A4)", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const day = 86_400_000;
    const now = Date.now();
    // orderNumber 5, 4, 3, 2, 1 (ascending = reverse creation order); ages in days 2, 4, 1, 5, 3
    const ages = [2, 4, 1, 5, 3];
    const tours = [];
    for (let k = 0; k < 5; k++)
      tours.push(
        await f.tour({
          orderNumber: 5 - k,
          updatedAt: new Date(now - ages[k] * day),
        })
      );
    const byOrderNumber = [...tours].reverse().map((t) => t.id);
    const byUpdatedDesc = [
      tours[2],
      tours[0],
      tours[4],
      tours[1],
      tours[3],
    ].map((t) => t.id);

    const page1 = await api.gql<ToursData>(TOURS_IDS_QUERY, {
      orderBy: { orderNumber: "asc" },
      pageIndex: 1,
      pageSize: 2,
    });
    expect(page1.errors).toBeUndefined();
    expect(page1.data?.tours?.tours.map((t: { id: number }) => t.id)).toEqual(
      byOrderNumber.slice(2, 4)
    );
    expect(page1.data?.tours?.totalCount).toBe(5);

    const last = await api.gql<ToursData>(TOURS_IDS_QUERY, {
      orderBy: { orderNumber: "asc" },
      pageIndex: 2,
      pageSize: 2,
    });
    expect(last.data?.tours?.tours.map((t: { id: number }) => t.id)).toEqual(
      byOrderNumber.slice(4)
    );
    expect(last.data?.tours?.totalCount).toBe(5);

    const updated = await api.gql<ToursData>(TOURS_IDS_QUERY, {
      orderBy: { updatedAt: "desc" },
      pageIndex: 1,
      pageSize: 3,
    });
    expect(updated.errors).toBeUndefined();
    expect(updated.data?.tours?.tours.map((t: { id: number }) => t.id)).toEqual(
      byUpdatedDesc.slice(3)
    );
    expect(updated.data?.tours?.totalCount).toBe(5);
  });

  it("only totalCount, only tours, and zero matches: count without list, list without count, count 0 with an empty list (T-A5)", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const a = await f.tour();
    const b = await f.tour();

    const countOnly = await api.gql<ToursData>(
      "query { tours { totalCount } }"
    );
    expect(countOnly.errors).toBeUndefined();
    expect(countOnly.data?.tours).toEqual({ totalCount: 2 });

    const listOnly = await api.gql<ToursData>(
      "query { tours { tours { id } } }"
    );
    expect(listOnly.errors).toBeUndefined();
    expect(idsOf(listOnly.data?.tours?.tours)).toEqual(idsOf([a, b]));

    const none = await api.gql<ToursData>(TOURS_IDS_QUERY, {
      where: { id: -1 },
    });
    expect(none.errors).toBeUndefined();
    expect(none.data?.tours).toEqual({ totalCount: 0, tours: [] });

    const noneListOnly = await api.gql<ToursData>(
      "query ($where: JSON) { tours(where: $where) { tours { id } } }",
      { where: { id: -1 } }
    );
    expect(noneListOnly.errors).toBeUndefined();
    expect(noneListOnly.data?.tours?.tours).toEqual([]);
  });
});

describe("tours: tourStopCount and stops", () => {
  it("for an editor tourStopCount is the number of stops of each tour, also 0 (T-A6)", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const loc = await f.location();
    const hidden = await f.location({ status: DRAFT });
    const three = await f.tour();
    for (const locationId of [loc.id, hidden.id, loc.id])
      await f.tourStop({
        tourId: three.id,
        locationId,
        ownerFromTour: true,
        numberByCount: true,
      });
    const empty = await f.tour({ status: DRAFT });
    const editor = await api.loginAs("editor");

    const res = await api.gql<ToursData>(TOURS_QUERY, {}, { as: editor });
    expect(res.errors).toBeUndefined();
    expect(countsById(res.data?.tours?.tours)).toEqual({
      [three.id]: 3,
      [empty.id]: 0,
    });
  });

  it("an anonymous tours query selecting tourStopCount without tourStops returns the number of stops at published locations (T-A7)", async () => {
    const api = await startTestApi();
    const { tour } = await tourWithMixedStops({ de: "rundgang", en: "walk" });

    const res = await api.gql<ToursData>(TOURS_STOP_COUNT_ONLY, {});
    expect(res.errors).toBeUndefined();
    expect(countsById(res.data?.tours?.tours)).toEqual({ [tour.id]: 2 });
  });

  it("anonymous tours and tour(slug) leave out stops at unpublished locations (tour(slug) ordered and numbered 1..n after filtering); an editor sees every stop (T-A8)", async () => {
    const api = await startTestApi();
    const { tour, stops, locations } = await tourWithMixedStops({
      de: "rundgang",
      en: "walk",
    });

    const list = await api.gql<ToursData>(TOURS_WITH_STOPS, {});
    expect(list.errors).toBeUndefined();
    const item = list.data?.tours?.tours.find(
      (t: { id: number }) => t.id === tour.id
    );
    expect(idsOf(item?.tourStops)).toEqual(idsOf([stops.s1, stops.s3]));
    expect(item?.tourStopCount).toBe(2);

    const single = await api.gql<ToursData>(TOUR_BY_SLUG_QUERY, {
      slug: "rundgang",
    });
    expect(single.errors).toBeUndefined();
    expect(single.data?.tour?.tourStops).toEqual([
      { id: stops.s1.id, number: 1, location: { id: locations.pubA.id } },
      { id: stops.s3.id, number: 2, location: { id: locations.pubB.id } },
    ]);

    const editor = await api.loginAs("editor");
    const editorList = await api.gql<ToursData>(
      TOURS_WITH_STOPS,
      {},
      { as: editor }
    );
    expect(editorList.errors).toBeUndefined();
    const editorItem = editorList.data?.tours?.tours.find(
      (t: { id: number }) => t.id === tour.id
    );
    expect(idsOf(editorItem?.tourStops)).toEqual(
      idsOf([stops.s1, stops.s2, stops.s3])
    );

    const editorSingle = await api.gql<ToursData>(
      TOUR_BY_SLUG_QUERY,
      { slug: "rundgang" },
      { as: editor }
    );
    expect(editorSingle.errors).toBeUndefined();
    expect(
      editorSingle.data?.tour?.tourStops.map(
        (s: { id: number; number: number }) => [s.id, s.number]
      )
    ).toEqual([
      [stops.s1.id, 1],
      [stops.s2.id, 2],
      [stops.s3.id, 3],
    ]);
  });
});
