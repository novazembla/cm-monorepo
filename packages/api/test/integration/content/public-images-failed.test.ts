/**
 * What a visitor is never served: images in ERROR, TRASHED or DELETED, in a gallery and as a hero
 * image, on locations, events, tours, tour stops and pages (single reads, lists, and the records
 * nested in them). A hero image that is left out reads null. Images still on their way (UPLOADED,
 * PROCESSING, FAILEDRETRY) and READY ones stay. A reader of the admin app and the holder of an edit
 * link keep every image, so they can see and remove a failed one. The homepage keeps showing
 * READY hero images only.
 *
 * Targets:
 * - packages/api/src/dao/publicImages.ts › shownImagesWhere, shownImages
 * - packages/api/src/dao/location.ts › includes (list, single)
 * - packages/api/src/dao/event.ts › includes (list, single)
 * - packages/api/src/dao/tour.ts › includes (list, single)
 * - packages/api/src/dao/tourStop.ts › tourStopsOfTour, daoTourStopRead
 * - packages/api/src/dao/page.ts › includes (list, single)
 * - packages/api/src/schema/homepage.ts › homepage
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getFactories, testDb } from "../../support/db";
import { ImageStatus } from "../../support/factories";
import { expectData } from "../../support/graphql-result";
import { createShareLink, shareLogin } from "../../support/share";
import { contentSetting } from "./helpers";

type Hero = { id: number; status: number } | null;
type Img = { id: number; status: number };

/** the gallery of every test: ready, failed, trashed, deleted, uploaded, processing and retrying */
const GALLERY_STATUSES = [
  ImageStatus.READY,
  ImageStatus.ERROR,
  ImageStatus.TRASHED,
  ImageStatus.DELETED,
  ImageStatus.UPLOADED,
  ImageStatus.PROCESSING,
  ImageStatus.FAILEDRETRY,
];
const SHOWN = [
  ImageStatus.READY,
  ImageStatus.UPLOADED,
  ImageStatus.PROCESSING,
  ImageStatus.FAILEDRETRY,
];

const setStatus = (id: number, status: number) =>
  testDb().image.update({ where: { id }, data: { status } });

const statusesOf = (images: Img[] | null) => images?.map((i) => i.status);

const gallery = () => GALLERY_STATUSES.map((status) => ({ status }));

const HERO = "heroImage { id status }";
const IMAGES = "images { id status }";

describe("a visitor is never served a failed image", () => {
  describe("locations", () => {
    const SINGLE = `query ($id: Int) { location(id: $id) { id ${HERO} ${IMAGES} events { id ${HERO} } } }`;
    const LIST = `query { locations { locations { id ${HERO} } } }`;

    const setUp = async () => {
      const api = await startTestApi();
      const f = getFactories();
      const loc = await f.location({
        heroImage: { status: ImageStatus.ERROR },
        images: gallery(),
      });
      const venue = await f.event({ heroImage: true });
      await testDb().location.update({
        where: { id: loc.id },
        data: { events: { connect: { id: venue.id } } },
      });
      await setStatus(
        (await testDb().event.findUniqueOrThrow({ where: { id: venue.id } }))
          .heroImageId as number,
        ImageStatus.ERROR
      );
      return { api, loc };
    };

    it("a public read leaves out failed gallery images and a failed hero, also on the events of a venue", async () => {
      const { api, loc } = await setUp();
      const { location } = expectData<{
        location: {
          heroImage: Hero;
          images: Img[];
          events: { heroImage: Hero }[];
        };
      }>(await api.gql(SINGLE, { id: loc.id }));

      expect(location.heroImage).toBeNull();
      expect(statusesOf(location.images)).toEqual(SHOWN);
      expect(location.events.map((e) => e.heroImage)).toEqual([null]);
    });

    it("a public list leaves out a failed hero", async () => {
      const { api, loc } = await setUp();
      const { locations } = expectData<{
        locations: {
          locations: { id: number; heroImage: Hero }[];
        };
      }>(await api.gql(LIST));
      const row = locations.locations.find((l) => l.id === loc.id);

      expect(row?.heroImage).toBeNull();
    });

    it("a hero image that is still processing stays", async () => {
      const api = await startTestApi();
      const loc = await getFactories().location({
        heroImage: { status: ImageStatus.UPLOADED },
      });
      const { location } = expectData<{ location: { heroImage: Hero } }>(
        await api.gql(SINGLE, { id: loc.id })
      );

      expect(location.heroImage?.status).toBe(ImageStatus.UPLOADED);
    });

    it("an editor reads every image, in a single read and in a list", async () => {
      const { api, loc } = await setUp();
      const editor = await api.loginAs("editor");
      const { location } = expectData<{
        location: {
          heroImage: Hero;
          images: Img[];
          events: { heroImage: Hero }[];
        };
      }>(await api.gql(SINGLE, { id: loc.id }, { as: editor }));
      const { locations } = expectData<{
        locations: {
          locations: { id: number; heroImage: Hero }[];
        };
      }>(await api.gql(LIST, {}, { as: editor }));
      const row = locations.locations.find((l) => l.id === loc.id);

      expect(location.heroImage?.status).toBe(ImageStatus.ERROR);
      expect(statusesOf(location.images)).toEqual(GALLERY_STATUSES);
      expect(location.events[0].heroImage?.status).toBe(ImageStatus.ERROR);
      expect(row?.heroImage?.status).toBe(ImageStatus.ERROR);
    });

    it("the holder of an edit link reads every image of the shared location", async () => {
      const { api, loc } = await setUp();
      const link = await createShareLink("Location", loc.id);
      const session = await shareLogin(api, link.token);
      const { location } = expectData<{
        location: { heroImage: Hero; images: Img[] };
      }>(await api.gql(SINGLE, { id: loc.id }, { token: session.accessToken }));

      expect(location.heroImage?.status).toBe(ImageStatus.ERROR);
      expect(statusesOf(location.images)).toEqual(GALLERY_STATUSES);
    });
  });

  describe("events", () => {
    const SINGLE = `query ($id: Int) { event(id: $id) { id ${HERO} ${IMAGES} locations { id ${HERO} } } }`;
    const LIST = `query { events { events { id ${HERO} } } }`;

    const setUp = async () => {
      const api = await startTestApi();
      const f = getFactories();
      const place = await f.location({
        heroImage: { status: ImageStatus.ERROR },
      });
      const ev = await f.event({
        heroImage: true,
        images: gallery(),
        locationIds: [place.id],
      });
      const row = await testDb().event.findUniqueOrThrow({
        where: { id: ev.id },
      });
      await setStatus(row.heroImageId as number, ImageStatus.ERROR);
      return { api, ev };
    };

    it("a public read leaves out failed gallery images and a failed hero, also on the venues", async () => {
      const { api, ev } = await setUp();
      const { event } = expectData<{
        event: {
          heroImage: Hero;
          images: Img[];
          locations: { heroImage: Hero }[];
        };
      }>(await api.gql(SINGLE, { id: ev.id }));

      expect(event.heroImage).toBeNull();
      expect(statusesOf(event.images)).toEqual(SHOWN);
      expect(event.locations.map((l) => l.heroImage)).toEqual([null]);
    });

    it("a public list leaves out a failed hero", async () => {
      const { api, ev } = await setUp();
      const { events } = expectData<{
        events: { events: { id: number; heroImage: Hero }[] };
      }>(await api.gql(LIST));

      expect(events.events.find((e) => e.id === ev.id)?.heroImage).toBeNull();
    });

    it("a hero image that is still processing stays", async () => {
      const api = await startTestApi();
      const ev = await getFactories().event({ heroImage: true });
      const row = await testDb().event.findUniqueOrThrow({
        where: { id: ev.id },
      });
      await setStatus(row.heroImageId as number, ImageStatus.PROCESSING);
      const { event } = expectData<{ event: { heroImage: Hero } }>(
        await api.gql(SINGLE, { id: ev.id })
      );

      expect(event.heroImage?.status).toBe(ImageStatus.PROCESSING);
    });

    it("an editor reads every image, in a single read and in a list", async () => {
      const { api, ev } = await setUp();
      const editor = await api.loginAs("editor");
      const { event } = expectData<{
        event: {
          heroImage: Hero;
          images: Img[];
          locations: { heroImage: Hero }[];
        };
      }>(await api.gql(SINGLE, { id: ev.id }, { as: editor }));
      const { events } = expectData<{
        events: { events: { id: number; heroImage: Hero }[] };
      }>(await api.gql(LIST, {}, { as: editor }));

      expect(event.heroImage?.status).toBe(ImageStatus.ERROR);
      expect(statusesOf(event.images)).toEqual(GALLERY_STATUSES);
      expect(event.locations[0].heroImage?.status).toBe(ImageStatus.ERROR);
      expect(events.events.find((e) => e.id === ev.id)?.heroImage?.status).toBe(
        ImageStatus.ERROR
      );
    });

    it("the holder of an edit link reads every image of the shared event", async () => {
      const { api, ev } = await setUp();
      const link = await createShareLink("Event", ev.id);
      const session = await shareLogin(api, link.token);
      const { event } = expectData<{
        event: { heroImage: Hero; images: Img[] };
      }>(await api.gql(SINGLE, { id: ev.id }, { token: session.accessToken }));

      expect(event.heroImage?.status).toBe(ImageStatus.ERROR);
      expect(statusesOf(event.images)).toEqual(GALLERY_STATUSES);
    });
  });

  describe("an edit link on another record", () => {
    it("reads an unrelated published location and event like a visitor: failed images are left out", async () => {
      const api = await startTestApi();
      const f = getFactories();
      const shared = await f.location({ heroImage: true });
      const other = await f.location({
        heroImage: { status: ImageStatus.ERROR },
        images: gallery(),
      });
      const otherEvent = await f.event({ heroImage: true, images: gallery() });
      const row = await testDb().event.findUniqueOrThrow({
        where: { id: otherEvent.id },
      });
      await setStatus(row.heroImageId as number, ImageStatus.ERROR);
      const link = await createShareLink("Location", shared.id);
      const session = await shareLogin(api, link.token);
      const as = { token: session.accessToken };

      const { location } = expectData<{
        location: { heroImage: Hero; images: Img[] };
      }>(
        await api.gql(
          `query ($id: Int) { location(id: $id) { ${HERO} ${IMAGES} } }`,
          { id: other.id },
          as
        )
      );
      const { event } = expectData<{
        event: { heroImage: Hero; images: Img[] };
      }>(
        await api.gql(
          `query ($id: Int) { event(id: $id) { ${HERO} ${IMAGES} } }`,
          { id: otherEvent.id },
          as
        )
      );

      expect(location.heroImage).toBeNull();
      expect(statusesOf(location.images)).toEqual(SHOWN);
      expect(event.heroImage).toBeNull();
      expect(statusesOf(event.images)).toEqual(SHOWN);
    });
  });

  describe("tours and tour stops", () => {
    const STOP_FIELDS = `id ${HERO} ${IMAGES} location { id ${HERO} }`;
    const TOUR = `query ($id: Int) { tour(id: $id) { id ${HERO} tourStops { ${STOP_FIELDS} } } }`;
    const TOURS = `query { tours { tours { id ${HERO} tourStops { id ${HERO} } } } }`;
    const STOP = `query ($id: Int!) { tourStopRead(id: $id) { id ${HERO} ${IMAGES} tour { id tourStops { ${STOP_FIELDS} } } } }`;

    const setUp = async () => {
      const api = await startTestApi();
      const f = getFactories();
      const loc = await f.location({
        heroImage: { status: ImageStatus.ERROR },
      });
      const tour = await f.tour({ heroImage: { status: ImageStatus.ERROR } });
      const stop = await f.tourStop({
        tourId: tour.id,
        locationId: loc.id,
        heroImage: { status: ImageStatus.DELETED },
        images: gallery(),
      });
      return { api, tour, stop };
    };

    type StopShape = {
      heroImage: Hero;
      images: Img[];
      location: { heroImage: Hero };
    };

    it("a public tour read leaves out failed images of the tour, its stops and their locations", async () => {
      const { api, tour } = await setUp();
      const res = expectData<{
        tour: { heroImage: Hero; tourStops: StopShape[] };
      }>(await api.gql(TOUR, { id: tour.id }));

      expect(res.tour.heroImage).toBeNull();
      const [stop] = res.tour.tourStops;
      expect(stop.heroImage).toBeNull();
      expect(statusesOf(stop.images)).toEqual(SHOWN);
      expect(stop.location.heroImage).toBeNull();
    });

    it("a public tour list leaves out failed hero images of the tour and its stops", async () => {
      const { api, tour } = await setUp();
      const res = expectData<{
        tours: {
          tours: {
            id: number;
            heroImage: Hero;
            tourStops: { heroImage: Hero }[];
          }[];
        };
      }>(await api.gql(TOURS));
      const row = res.tours.tours.find((t) => t.id === tour.id);

      expect(row?.heroImage).toBeNull();
      expect(row?.tourStops.map((s) => s.heroImage)).toEqual([null]);
    });

    it("a public stop read leaves out failed images of the stop and of the stops of its tour", async () => {
      const { api, stop } = await setUp();
      const res = expectData<{
        tourStopRead: {
          heroImage: Hero;
          images: Img[];
          tour: { tourStops: StopShape[] };
        };
      }>(await api.gql(STOP, { id: stop.id }));
      const read = res.tourStopRead;

      expect(read.heroImage).toBeNull();
      expect(statusesOf(read.images)).toEqual(SHOWN);
      expect(read.tour.tourStops[0].heroImage).toBeNull();
      expect(statusesOf(read.tour.tourStops[0].images)).toEqual(SHOWN);
      expect(read.tour.tourStops[0].location.heroImage).toBeNull();
    });

    it("a hero image that is still processing stays on a tour", async () => {
      const api = await startTestApi();
      const tour = await getFactories().tour({
        heroImage: { status: ImageStatus.PROCESSING },
      });
      const res = expectData<{ tour: { heroImage: Hero } }>(
        await api.gql(TOUR, { id: tour.id })
      );

      expect(res.tour.heroImage?.status).toBe(ImageStatus.PROCESSING);
    });

    it("an editor reads every image of tours and stops", async () => {
      const { api, tour, stop } = await setUp();
      const editor = await api.loginAs("editor");
      const t = expectData<{
        tour: { heroImage: Hero; tourStops: StopShape[] };
      }>(await api.gql(TOUR, { id: tour.id }, { as: editor }));
      const s = expectData<{
        tourStopRead: { heroImage: Hero; images: Img[] };
      }>(await api.gql(STOP, { id: stop.id }, { as: editor }));
      const list = expectData<{
        tours: { tours: { id: number; heroImage: Hero }[] };
      }>(await api.gql(TOURS, {}, { as: editor }));

      expect(t.tour.heroImage?.status).toBe(ImageStatus.ERROR);
      expect(t.tour.tourStops[0].heroImage?.status).toBe(ImageStatus.DELETED);
      expect(statusesOf(t.tour.tourStops[0].images)).toEqual(GALLERY_STATUSES);
      expect(t.tour.tourStops[0].location.heroImage?.status).toBe(
        ImageStatus.ERROR
      );
      expect(s.tourStopRead.heroImage?.status).toBe(ImageStatus.DELETED);
      expect(statusesOf(s.tourStopRead.images)).toEqual(GALLERY_STATUSES);
      expect(
        list.tours.tours.find((x) => x.id === tour.id)?.heroImage?.status
      ).toBe(ImageStatus.ERROR);
    });
  });

  describe("pages", () => {
    const SINGLE = `query ($id: Int) { page(id: $id) { id ${HERO} } }`;
    const LIST = `query { pages { pages { id ${HERO} } } }`;

    it("a public read and a public list leave out a failed hero; a processing one stays; an editor reads both", async () => {
      const api = await startTestApi();
      const f = getFactories();
      const failed = await f.page({ heroImage: { status: ImageStatus.ERROR } });
      const trashed = await f.page({
        heroImage: { status: ImageStatus.TRASHED },
      });
      const waiting = await f.page({
        heroImage: { status: ImageStatus.UPLOADED },
      });
      const editor = await api.loginAs("editor");
      const heroOf = async (id: number, options = {}) =>
        expectData<{ page: { heroImage: Hero } }>(
          await api.gql(SINGLE, { id }, options)
        ).page.heroImage;

      expect(await heroOf(failed.id)).toBeNull();
      expect(await heroOf(trashed.id)).toBeNull();
      expect((await heroOf(waiting.id))?.status).toBe(ImageStatus.UPLOADED);
      expect((await heroOf(failed.id, { as: editor }))?.status).toBe(
        ImageStatus.ERROR
      );

      const heroesOf = async (options = {}) =>
        new Map(
          expectData<{ pages: { pages: { id: number; heroImage: Hero }[] } }>(
            await api.gql(LIST, {}, options)
          ).pages.pages.map((p) => [p.id, p.heroImage?.status ?? null])
        );
      const visitor = await heroesOf();
      const admin = await heroesOf({ as: editor });

      expect(visitor.get(failed.id)).toBeNull();
      expect(visitor.get(waiting.id)).toBe(ImageStatus.UPLOADED);
      expect(admin.get(failed.id)).toBe(ImageStatus.ERROR);
    });
  });

  describe("homepage", () => {
    it("a highlight shows a ready hero image only, as before", async () => {
      const api = await startTestApi();
      const f = getFactories();
      const ready = await f.location({ heroImage: true });
      const failed = await f.location({
        heroImage: { status: ImageStatus.ERROR },
      });
      const waiting = await f.location({
        heroImage: { status: ImageStatus.UPLOADED },
      });
      await contentSetting(
        "homepage",
        "highlights",
        [ready, failed, waiting].map((l) => ({
          type: "location",
          id: l.id,
          item: { id: l.id },
        }))
      );

      const { homepage } = expectData<{
        homepage: { highlights: { id: number; heroImage?: Hero }[] };
      }>(await api.gql("query { homepage { highlights } }"));
      const heroOf = (id: number) =>
        homepage.highlights.find((h) => h.id === id)?.heroImage;

      expect(heroOf(ready.id)?.status).toBe(ImageStatus.READY);
      expect(heroOf(failed.id)).toBeUndefined();
      expect(heroOf(waiting.id)).toBeUndefined();
    });
  });
});
