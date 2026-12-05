/**
 * Tours smoke for the opt-in tour and tour stop factory options: stop owner from the
 * tour, numbers by count, hero and gallery images with real files, a stop without tour, and the
 * extra tour/stop fields (translated texts in fullText, orderNumber, the stored path). Default
 * calls keep their old rows. These tests show the helpers work; they pin no API behaviour.
 */
import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { ImageStatus, PublishStatus, TOUR_PATH } from "../../support/factories";
import { expectFound } from "../../support/graphql-result";

describe("Tours helpers smoke: f.tourStop options", () => {
  it("ownerFromTour gives the stop the tour's owner and numberByCount appends 1, 2, 3", async () => {
    const f = getFactories();
    const base = getBaseline();
    const tour = await f.tour({ ownerId: base.users.contributor.id });
    const loc = await f.location();

    const stops = [];
    for (let k = 0; k < 3; k++)
      stops.push(
        await f.tourStop({
          tourId: tour.id,
          locationId: loc.id,
          ownerFromTour: true,
          numberByCount: true,
        })
      );

    expect(stops.map((s) => s.number)).toEqual([1, 2, 3]);
    const rows = await testDb().tourStop.findMany({
      where: { tourId: tour.id },
      orderBy: { id: "asc" },
    });
    expect(rows.map((r) => [r.number, r.ownerId])).toEqual([
      [1, base.users.contributor.id],
      [2, base.users.contributor.id],
      [3, base.users.contributor.id],
    ]);
    expect(stops.every((s) => s.ownerId === base.users.contributor.id)).toBe(
      true
    );
  });

  it("numberByCount counts only the stops of the same tour", async () => {
    const f = getFactories();
    const [a, b] = [await f.tour(), await f.tour()];
    const loc = await f.location();
    await f.tourStop({ tourId: a.id, locationId: loc.id, numberByCount: true });
    await f.tourStop({ tourId: a.id, locationId: loc.id, numberByCount: true });
    const first = await f.tourStop({
      tourId: b.id,
      locationId: loc.id,
      numberByCount: true,
    });
    expect(first.number).toBe(1);
  });

  it("heroImage and images create READY images with real files, owned by the stop's owner", async () => {
    const f = getFactories();
    const base = getBaseline();
    const tour = await f.tour({ ownerId: base.users.contributor.id });
    const loc = await f.location();
    const stop = await f.tourStop({
      tourId: tour.id,
      locationId: loc.id,
      ownerFromTour: true,
      heroImage: { alt: { de: "Alt", en: "Alt en" } },
      images: 2,
    });

    expect(expectFound(stop.heroImage, "stop.heroImage").files).toHaveLength(2);
    expect(stop.images).toHaveLength(2);
    const files = [
      ...expectFound(stop.heroImage, "stop.heroImage").files,
      ...stop.images.flatMap((i) => i.files),
    ];
    expect(files.every((p) => existsSync(p))).toBe(true);

    const row = expectFound(
      await testDb().tourStop.findUnique({
        where: { id: stop.id },
        include: {
          heroImage: true,
          images: { orderBy: { orderNumber: "asc" } },
        },
      }),
      "row"
    );
    expect(row.heroImage).toMatchObject({
      id: expectFound(stop.heroImage, "stop.heroImage").id,
      status: ImageStatus.READY,
      ownerId: base.users.contributor.id,
      alt_de: "Alt",
    });
    expect(
      row.images.map((i) => [i.id, i.orderNumber, i.status, i.ownerId])
    ).toEqual([
      [stop.images[0].id, 0, ImageStatus.READY, base.users.contributor.id],
      [stop.images[1].id, 1, ImageStatus.READY, base.users.contributor.id],
    ]);
  });

  it("tourId: null stores a stop without tour", async () => {
    const f = getFactories();
    const loc = await f.location();
    const stop = await f.tourStop({ tourId: null, locationId: loc.id });
    expect(
      await testDb().tourStop.findUnique({ where: { id: stop.id } })
    ).toMatchObject({ tourId: null, locationId: loc.id, number: 1 });
  });

  it("conflicting options are refused before anything is written", async () => {
    const f = getFactories();
    const tour = await f.tour();
    const loc = await f.location();
    await expect(
      f.tourStop({
        tourId: tour.id,
        locationId: loc.id,
        ownerFromTour: true,
        ownerId: 1,
      })
    ).rejects.toThrow(/either ownerFromTour or ownerId/);
    await expect(
      f.tourStop({
        tourId: tour.id,
        locationId: loc.id,
        numberByCount: true,
        number: 4,
      })
    ).rejects.toThrow(/either numberByCount or number/);
    await expect(
      f.tourStop({ tourId: null, locationId: loc.id, numberByCount: true })
    ).rejects.toThrow(/need a tourId/);
    expect(await testDb().tourStop.count()).toBe(0);
  });

  it("texts of a stop are stored and added to fullText in the DAO's key order", async () => {
    const f = getFactories();
    const tour = await f.tour();
    const loc = await f.location();
    const stop = await f.tourStop({
      tourId: tour.id,
      locationId: loc.id,
      title: { de: "Halt", en: "Stop" },
      teaser: { de: "Anriss", en: "Teaser" },
      description: { de: "Beschreibung", en: "Description" },
      metaDesc: { de: "Metawort", en: "Metaword" },
    });
    const row = expectFound(
      await testDb().tourStop.findUnique({ where: { id: stop.id } }),
      "row"
    );
    expect(row).toMatchObject({
      title_de: "Halt",
      title_en: "Stop",
      teaser_en: "Teaser",
      description_de: "Beschreibung",
      metaDesc_de: "Metawort",
    });
    expect(row.fullText).toBe(
      " Halt Stop Beschreibung Description Metawort Metaword Anriss Teaser"
    );
  });

  it("default calls keep the old rows", async () => {
    const f = getFactories();
    const base = getBaseline();
    const tour = await f.tour();
    const loc = await f.location();
    const stop = await f.tourStop({ tourId: tour.id, locationId: loc.id });
    expect(stop).toMatchObject({
      number: 1,
      ownerId: base.users.editor.id,
      heroImage: undefined,
      images: [],
    });
    expect(
      await testDb().tourStop.findUnique({ where: { id: stop.id } })
    ).toMatchObject({
      title_de: "Stop 1",
      title_en: "Stop 1",
      teaser_de: "",
      number: 1,
      fullText: " Stop 1 Stop 1",
      ownerId: base.users.editor.id,
      heroImageId: null,
    });
    expect(
      await testDb().tour.findUnique({ where: { id: tour.id } })
    ).toMatchObject({
      title_de: "Tour 1",
      slug_en: "tour-1-en",
      orderNumber: 1,
      teaser_de: "",
      path: {},
      status: PublishStatus.PUBLISHED,
      fullText: " Tour 1 Tour 1 tour-1 tour-1-en",
    });
  });
});

describe("Tours helpers smoke: f.tour options", () => {
  it("title per language, texts, orderNumber and the editor's path shape are stored; texts go into fullText", async () => {
    const f = getFactories();
    const tour = await f.tour({
      title: { de: "Rundgang", en: "Walk" },
      slug: { de: "rundgang", en: "walk" },
      teaser: { de: "Anriss", en: "Teaser" },
      description: { de: "Beschreibung", en: "Description" },
      metaDesc: { de: "Meta", en: "Meta en" },
      duration: { de: "2 Stunden", en: "2 hours" },
      distance: { de: "3 km", en: "3 km" },
      orderNumber: 7,
      path: TOUR_PATH,
      heroImage: true,
    });
    const row = expectFound(
      await testDb().tour.findUnique({ where: { id: tour.id } }),
      "row"
    );
    expect(row).toMatchObject({
      title_de: "Rundgang",
      title_en: "Walk",
      teaser_en: "Teaser",
      duration_de: "2 Stunden",
      distance_en: "3 km",
      orderNumber: 7,
      path: TOUR_PATH,
      heroImageId: expectFound(tour.heroImage, "tour.heroImage").id,
    });
    expect(row.fullText).toBe(
      " Rundgang Walk rundgang walk 2 Stunden 2 hours 3 km 3 km Anriss Teaser Beschreibung Description Meta Meta en"
    );
    expect(
      expectFound(tour.heroImage, "tour.heroImage").files.every((p) =>
        existsSync(p)
      )
    ).toBe(true);
  });
});
