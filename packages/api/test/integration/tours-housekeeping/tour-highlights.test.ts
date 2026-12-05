/**
 * Tour highlights of the public `homepage` query. The highlights are the homepage setting
 * `highlights` (`[{ type, id, item: { id } }]`, as the admin settings form stores it); the
 * resolver keeps a highlight only when `item.id` is set.
 *
 * The stops of a highlight tour come in the public order and numbering of the `tour` query. The
 * hero image `meta` is not asserted here.
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getFactories } from "../../support/db";
import { expectData, expectFound } from "../../support/graphql-result";
import { ImageStatus, PublishStatus } from "../../support/factories";

const HOMEPAGE = "query { homepage { highlights } }";
const PUBLIC_TOUR = /* GraphQL */ `
  query ($id: Int) {
    tour(id: $id) { id tourStops { id number } }
  }
`;

type Stop = {
  id: number;
  number: number;
  title: unknown;
  location: { id: number } | null;
};

type Highlight = { id: number; tourStops: Stop[] };

async function highlightTours(tourIds: number[]) {
  await getFactories().setting({
    scope: "homepage",
    key: "highlights",
    json: tourIds.map((id) => ({ type: "tour", id, item: { id } })),
  });
}

async function homepageHighlights() {
  const api = await startTestApi();
  const res = await api.gql(HOMEPAGE);
  expect(res.errors).toBeUndefined();
  return expectData<{ homepage: { highlights: Highlight[] } }>(res).homepage
    .highlights;
}

/** A published tour with stops 1..n (in that row order unless `insertOrder` says otherwise), one location per stop. */
async function tourWithStops(
  o: {
    locationStatus?: number[];
    insertOrder?: number[];
    teaser?: { de: string; en: string };
    heroImage?: boolean;
  } = {}
) {
  const f = getFactories();
  const statuses = o.locationStatus ?? [
    PublishStatus.PUBLISHED,
    PublishStatus.PUBLISHED,
  ];
  const tour = await f.tour({
    title: { de: "Rundgang", en: "Walk" },
    teaser: o.teaser,
    heroImage: o.heroImage,
  });
  const locations = [];
  for (const [k, status] of statuses.entries())
    locations.push(
      await f.location({
        title: `Ort ${k + 1}`,
        status,
        lat: 52.5 + k / 100,
        lng: 13.4 + k / 100,
      })
    );
  const byNumber: Record<number, number> = {};
  for (const number of o.insertOrder ?? statuses.map((_, k) => k + 1)) {
    byNumber[number] = (
      await f.tourStop({
        tourId: tour.id,
        locationId: locations[number - 1].id,
        ownerFromTour: true,
        number,
        title: { de: `Halt ${number}`, en: `Stop ${number}` },
      })
    ).id;
  }
  return { tour, locations, byNumber };
}

describe("homepage tour highlights", () => {
  it("a highlighted published tour returns title, slug, teaser, hero image and the set of its stops with location id, lat, lng, title and slug (T-H5)", async () => {
    const { tour, locations, byNumber } = await tourWithStops({
      teaser: { de: "Kurz und gut", en: "Short and sweet" },
      heroImage: true,
    });
    await highlightTours([tour.id]);

    const highlights = await homepageHighlights();

    expect(highlights).toHaveLength(1);
    const [h] = highlights;
    expect(h).toMatchObject({
      id: tour.id,
      type: "tour",
      title: { de: "Rundgang", en: "Walk" },
      slug: tour.slug,
      teaser: { de: "Kurz und gut", en: "Short and sweet" },
      heroImage: {
        id: expectFound(tour.heroImage, "tour hero image").id,
        status: ImageStatus.READY,
      },
    });
    const location = (k: number) => ({
      id: locations[k].id,
      lat: 52.5 + k / 100,
      lng: 13.4 + k / 100,
      title: { de: `Ort ${k + 1}`, en: `Ort ${k + 1}` },
      slug: { de: locations[k].slug.de, en: locations[k].slug.en },
    });
    expect(h.tourStops).toHaveLength(2);
    expect(h.tourStops).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: byNumber[1],
          title: { de: "Halt 1", en: "Stop 1" },
          location: expect.objectContaining(location(0)),
        }),
        expect.objectContaining({
          id: byNumber[2],
          title: { de: "Halt 2", en: "Stop 2" },
          location: expect.objectContaining(location(1)),
        }),
      ])
    );
  });

  it("a highlighted draft tour is not returned, and stops whose location is unpublished are left out of a published one (T-H6)", async () => {
    const draft = await getFactories().tour({
      title: "Entwurf",
      status: PublishStatus.DRAFT,
    });
    const { tour, byNumber } = await tourWithStops({
      locationStatus: [
        PublishStatus.PUBLISHED,
        PublishStatus.DRAFT,
        PublishStatus.PUBLISHED,
      ],
    });
    await highlightTours([draft.id, tour.id]);

    const highlights = await homepageHighlights();

    expect(highlights.map((h) => h.id)).toEqual([tour.id]);
    expect(new Set(highlights[0].tourStops.map((s: Stop) => s.id))).toEqual(
      new Set([byNumber[1], byNumber[3]])
    );
  });

  it("the stops of a highlighted tour are the public stops of the tour: ordered by number and numbered 1..n after unpublished locations are left out (T-H7, T-H8)", async () => {
    const { tour, byNumber } = await tourWithStops({
      locationStatus: [
        PublishStatus.PUBLISHED,
        PublishStatus.DRAFT,
        PublishStatus.PUBLISHED,
      ],
      insertOrder: [3, 2, 1],
    });
    await highlightTours([tour.id]);
    const api = await startTestApi();
    const pub = await api.gql(PUBLIC_TOUR, { id: tour.id });
    expect(pub.errors).toBeUndefined();
    expect(
      expectData<{ tour: { tourStops: Stop[] } }>(pub).tour.tourStops.map(
        (s: Stop) => [s.id, s.number]
      )
    ).toEqual([
      [byNumber[1], 1],
      [byNumber[3], 2],
    ]);

    const highlights = await homepageHighlights();

    expect(highlights[0].tourStops.map((s: Stop) => [s.id, s.number])).toEqual(
      expectData<{ tour: { tourStops: Stop[] } }>(pub).tour.tourStops.map(
        (s: Stop) => [s.id, s.number]
      )
    );
  });
});
