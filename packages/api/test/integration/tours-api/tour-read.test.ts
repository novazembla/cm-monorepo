/**
 * `tour` (single): the Update.tsx screen query, lookup by slug, owner and status rules, the
 * multilingual fields and the stored path.
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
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

    const res = await api.gql(
      TOUR_UPDATE_SCREEN_QUERY,
      { id: tour.id },
      { as: editor }
    );
    expect(res.errors).toBeUndefined();
    const t = res.data?.tour;
    expect(t).toMatchObject({
      id: tour.id,
      ownerId: base.users.contributor.id,
      status: DRAFT,
      orderNumber: 1,
      tourStopCount: 3,
      path: TOUR_PATH,
    });
    expect(t.heroImage).toMatchObject({
      id: tour.heroImage!.id,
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

    const byDe = await api.gql(TOUR_BY_SLUG_QUERY, { slug: "rundgang-mitte" });
    expect(byDe.errors).toBeUndefined();
    expect(byDe.data?.tour?.id).toBe(pub.id);

    for (const slug of ["entwurf", "draft-walk"]) {
      const draft = await api.gql(TOUR_BY_SLUG_QUERY, { slug });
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
      const res = await api.gql(TOUR_FIELDS_QUERY, { id }, { as: contributor });
      expect(res.errors?.[0]?.message).toBe("Not found");
      expect(res.data ?? null).toBeNull();
    }

    const own = await api.gql(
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
    const saved = await api.gql(
      TOUR_UPDATE,
      {
        id: bare.id,
        data: updatePayload({ ...(await formStateOf(bare.id)), path: line }),
      },
      { as: editor }
    );
    expect(saved.errors).toBeUndefined();

    const res = await api.gql(TOUR_FIELDS_QUERY, { id: tour.id });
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

    const bareRes = await api.gql(TOUR_FIELDS_QUERY, { id: bare.id });
    expect(bareRes.errors).toBeUndefined();
    expect(bareRes.data?.tour?.path).toEqual(line);
    expect(
      (await testDb().tour.findUnique({ where: { id: bare.id } }))?.path
    ).toEqual(line);
  });
});
