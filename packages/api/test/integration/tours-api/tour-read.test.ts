/**
 * `tour` (single): the Update.tsx screen query, lookup by slug, owner and status rules, the
 * multilingual fields and the stored path.
 */
import { expectData } from "../../support/graphql-result";
import type { ToursData } from "./types";
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { expectFound } from "../../support/graphql-result";
import { PublishStatus, TOUR_PATH } from "../../support/factories";
import {
  TOUR_BY_SLUG_QUERY,
  TOUR_FIELDS_QUERY,
  TOUR_UPDATE,
  TOUR_UPDATE_SCREEN_QUERY,
  formStateOf,
  updatePayload,
} from "./documents";

const { DRAFT, TRASHED } = PublishStatus;

describe("tour: single record", () => {
  it("an editor's Update.tsx query returns the path JSON, the hero image with cropPosition, the stops ordered by number and adminUsers (T-A9)", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const base = getBaseline();
    const tour = await f.tour({
      ownerId: base.users.contributor.id,
      status: DRAFT,
      path: TOUR_PATH,
      heroImage: {
        cropPosition: 3,
        alt: { de: "Alt", en: "Alt en" },
        credits: { de: "Foto", en: "Photo" },
      },
    });
    const [l1, l2, l3] = [
      await f.location({ title: "Ort 1" }),
      await f.location({ title: "Ort 2" }),
      await f.location({ title: "Ort 3", status: DRAFT }),
    ];
    // created out of number order, so the order of the answer comes from `number`
    const s2 = await f.tourStop({
      tourId: tour.id,
      locationId: l2.id,
      ownerFromTour: true,
      number: 2,
      title: "Halt 2",
    });
    const s3 = await f.tourStop({
      tourId: tour.id,
      locationId: l3.id,
      ownerFromTour: true,
      number: 3,
      title: "Halt 3",
    });
    const s1 = await f.tourStop({
      tourId: tour.id,
      locationId: l1.id,
      ownerFromTour: true,
      number: 1,
      title: "Halt 1",
    });
    const editor = await api.loginAs("editor");

    const res = await api.gql<ToursData>(
      TOUR_UPDATE_SCREEN_QUERY,
      { id: tour.id },
      { as: editor }
    );
    expect(res.errors).toBeUndefined();
    const t = expectData<ToursData>(res).tour;
    expect(t).toMatchObject({
      id: tour.id,
      ownerId: base.users.contributor.id,
      status: DRAFT,
      orderNumber: 1,
      tourStopCount: 3,
      path: TOUR_PATH,
    });
    expect(t.heroImage).toMatchObject({
      id: expectFound(tour.heroImage, "tour hero image").id,
      cropPosition: 3,
      alt: { de: "Alt", en: "Alt en" },
      credits: { de: "Foto", en: "Photo" },
    });
    expect(
      t.tourStops.map(
        (s: { id: number; number: number; title: { de: string } }) => [
          s.id,
          s.number,
          s.title.de,
        ]
      )
    ).toEqual([
      [s1.id, 1, "Halt 1"],
      [s2.id, 2, "Halt 2"],
      [s3.id, 3, "Halt 3"],
    ]);
    expect(t.tourStops[0].location).toMatchObject({
      title: { de: "Ort 1" },
      lat: 52.52,
      lng: 13.405,
    });

    const adminIds = (res.data?.adminUsers ?? []).map(
      (u: { id: number }) => u.id
    );
    expect(adminIds).toEqual(
      expect.arrayContaining([
        base.users.administrator.id,
        base.users.editor.id,
        base.users.contributor.id,
      ])
    );
    expect(adminIds).not.toContain(base.users.user.id);
  });

  it("an anonymous caller finds a published tour by slug_de; a DRAFT tour answers Not found with data null (T-A10)", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const pub = await f.tour({
      slug: { de: "rundgang-mitte", en: "walk-centre" },
    });
    await f.tour({ status: DRAFT, slug: { de: "entwurf", en: "draft-walk" } });

    const byDe = await api.gql<ToursData>(TOUR_BY_SLUG_QUERY, {
      slug: "rundgang-mitte",
    });
    expect(byDe.errors).toBeUndefined();
    expect(byDe.data?.tour?.id).toBe(pub.id);

    for (const slug of ["entwurf", "draft-walk"]) {
      const draft = await api.gql<ToursData>(TOUR_BY_SLUG_QUERY, { slug });
      expect(draft.errors?.[0]?.message).toBe("Not found");
      expect(draft.data ?? null).toBeNull();
    }
  });

  it("a contributor gets Not found for another owner's tour by id and finds an own TRASHED tour (T-A11)", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const base = getBaseline();
    const foreign = await f.tour({
      ownerId: base.users.editor.id,
      status: DRAFT,
    });
    const foreignPublished = await f.tour({ ownerId: base.users.editor.id });
    const trashed = await f.tour({
      ownerId: base.users.contributor.id,
      status: TRASHED,
    });
    const contributor = await api.loginAs("contributor");

    for (const id of [foreign.id, foreignPublished.id]) {
      const res = await api.gql<ToursData>(
        TOUR_FIELDS_QUERY,
        { id },
        { as: contributor }
      );
      expect(res.errors?.[0]?.message).toBe("Not found");
      expect(res.data ?? null).toBeNull();
    }

    const own = await api.gql<ToursData>(
      TOUR_FIELDS_QUERY,
      { id: trashed.id },
      { as: contributor }
    );
    expect(own.errors).toBeUndefined();
    expect(own.data?.tour).toMatchObject({ id: trashed.id, status: TRASHED });
  });

  it("multilingual fields come back as { de, en } and the stored path is returned unchanged (FeatureCollection and bare LineString) (T-A12)", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const tour = await f.tour({
      title: { de: "Rundgang", en: "Walk" },
      slug: { de: "rundgang", en: "walk" },
      duration: { de: "2 Stunden", en: "2 hours" },
      distance: { de: "3 km", en: "2 miles" },
      teaser: { de: "Kurz", en: "Short" },
      description: { de: "<p>Lang</p>", en: "<p>Long</p>" },
      metaDesc: { de: "Meta", en: "Meta en" },
      path: TOUR_PATH,
    });
    const line = {
      type: "LineString",
      coordinates: [
        [13.4, 52.52],
        [13.41, 52.515],
      ],
      properties: { name: "Weg" },
    };
    const bare = await f.tour();
    const editor = await api.loginAs("editor");
    const saved = await api.gql<ToursData>(
      TOUR_UPDATE,
      {
        id: bare.id,
        data: updatePayload({ ...(await formStateOf(bare.id)), path: line }),
      },
      { as: editor }
    );
    expect(saved.errors).toBeUndefined();

    const res = await api.gql<ToursData>(TOUR_FIELDS_QUERY, { id: tour.id });
    expect(res.errors).toBeUndefined();
    expect(res.data?.tour).toEqual({
      id: tour.id,
      status: PublishStatus.PUBLISHED,
      ownerId: getBaseline().users.editor.id,
      title: { de: "Rundgang", en: "Walk" },
      slug: { de: "rundgang", en: "walk" },
      duration: { de: "2 Stunden", en: "2 hours" },
      distance: { de: "3 km", en: "2 miles" },
      teaser: { de: "Kurz", en: "Short" },
      description: { de: "<p>Lang</p>", en: "<p>Long</p>" },
      metaDesc: { de: "Meta", en: "Meta en" },
      path: TOUR_PATH,
    });

    const bareRes = await api.gql<ToursData>(TOUR_FIELDS_QUERY, {
      id: bare.id,
    });
    expect(bareRes.errors).toBeUndefined();
    expect(bareRes.data?.tour?.path).toEqual(line);
    expect(
      (await testDb().tour.findUnique({ where: { id: bare.id } }))?.path
    ).toEqual(line);
  });
});

describe("tour: the stops of a tour carry their location id and the stop count follows the caller's view", () => {
  async function tourWithDraftLocationStop() {
    const f = getFactories();
    const tour = await f.tour();
    const places = [
      await f.location(),
      await f.location({ status: DRAFT }),
      await f.location(),
    ];
    const stops: number[] = [];
    for (const [k, place] of places.entries())
      stops.push(
        (
          await f.tourStop({
            tourId: tour.id,
            locationId: place.id,
            ownerFromTour: true,
            number: k + 1,
          })
        ).id
      );
    return { tour, places, stops };
  }

  const callers = [
    { caller: "editor", visible: [0, 1, 2] },
    { caller: "anonymous", visible: [0, 2] },
  ];

  it.each(callers)(
    "tour(id) answers locationId on every stop and the stop count alone ($caller)",
    async ({ caller, visible }) => {
      const api = await startTestApi();
      const { tour, places } = await tourWithDraftLocationStop();
      const as = caller === "editor" ? await api.loginAs("editor") : undefined;
      const opts = as ? { as } : undefined;

      const stops = await api.gql<ToursData>(
        `query ($id: Int) { tour(id: $id) { tourStops { locationId } } }`,
        { id: tour.id },
        opts
      );
      const count = await api.gql<ToursData>(
        `query ($id: Int) { tour(id: $id) { tourStopCount } }`,
        { id: tour.id },
        opts
      );

      expect(stops.errors).toBeUndefined();
      expect(expectData<ToursData>(stops).tour.tourStops).toEqual(
        visible.map((k) => ({ locationId: places[k].id }))
      );
      expect(count.errors).toBeUndefined();
      expect(expectData<ToursData>(count).tour.tourStopCount).toBe(
        visible.length
      );
    }
  );

  it.each(callers)(
    "tours answers locationId on every stop ($caller)",
    async ({ caller, visible }) => {
      const api = await startTestApi();
      const { tour, places } = await tourWithDraftLocationStop();
      const as = caller === "editor" ? await api.loginAs("editor") : undefined;

      const res = await api.gql<ToursData>(
        `query ($where: JSON) { tours(where: $where) { tours { tourStops { locationId } } } }`,
        { where: { id: tour.id } },
        as ? { as } : undefined
      );

      expect(res.errors).toBeUndefined();
      expect(expectData<ToursData>(res).tours.tours[0].tourStops).toEqual(
        visible.map((k) => ({ locationId: places[k].id }))
      );
    }
  );

  it("tourReorderTourStops answers the stops with their location id and the stop count alone", async () => {
    const api = await startTestApi();
    const { tour, places, stops } = await tourWithDraftLocationStop();
    const editor = await api.loginAs("editor");
    const mutation = (fields: string) => `
      mutation ($id: Int!, $data: [TourStopOrderInput]!) {
        tourReorderTourStops(id: $id, data: $data) { ${fields} }
      }`;
    const data = [
      { id: stops[2], number: 1 },
      { id: stops[1], number: 2 },
      { id: stops[0], number: 3 },
    ];

    const withStops = await api.gql<ToursData>(
      mutation("tourStops { locationId }"),
      { id: tour.id, data },
      { as: editor }
    );
    const countOnly = await api.gql<ToursData>(
      mutation("tourStopCount"),
      { id: tour.id, data },
      { as: editor }
    );

    expect(withStops.errors).toBeUndefined();
    expect(
      expectData<ToursData>(withStops).tourReorderTourStops.tourStops
    ).toEqual([2, 1, 0].map((k) => ({ locationId: places[k].id })));
    expect(countOnly.errors).toBeUndefined();
    expect(
      expectData<ToursData>(countOnly).tourReorderTourStops.tourStopCount
    ).toBe(3);
  });
});
