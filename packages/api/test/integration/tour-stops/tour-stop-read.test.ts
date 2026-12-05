/**
 * `tourStopRead`: a stop is visible exactly when its tour is visible to the caller; for
 * anonymous callers its location follows the rules of `tour` (a stop at an unpublished
 * location is not found). "Not found" here means the same answer as for an id that does not
 * exist: no stop data and an error.
 */
import { expectData } from "../../support/graphql-result";
import type { ToursData } from "../tours-api/types";
import { describe, expect, it } from "vitest";
import { startTestApi, type GqlResult, type Session } from "../../support/api";
import { getBaseline, getFactories } from "../../support/db";
import { expectFound } from "../../support/graphql-result";
import { PublishStatus } from "../../support/factories";
import { READ_STOP } from "./documents";

const READ_FULL = /* GraphQL */ `
  query ($id: Int!) {
    tourStopRead(id: $id) {
      id
      title
      number
      tour { id title }
      location { id title }
      heroImage { id status alt credits cropPosition }
      images { id status alt }
    }
  }
`;

const READ_LOCATION_ID =
  "query ($id: Int!) { tourStopRead(id: $id) { id locationId } }";

/** The answer for an id that does not exist, as the reference for "not found". */
async function missingAnswer(
  api: Awaited<ReturnType<typeof startTestApi>>,
  as?: Session
) {
  return api.gql<ToursData>(READ_STOP, { id: 999999 }, as ? { as } : {});
}

function expectNotFound(
  res: GqlResult<ToursData>,
  missing: GqlResult<ToursData>
) {
  expect(res.data?.tourStopRead ?? null).toBeNull();
  expect(missing.data?.tourStopRead ?? null).toBeNull();
  expect(res.errors?.[0]?.message).toBe(missing.errors?.[0]?.message);
}

async function stopIn(
  o: { tourOwner?: number; tourStatus?: number; locationStatus?: number } = {}
) {
  const f = getFactories();
  const loc = await f.location({
    status: o.locationStatus ?? PublishStatus.PUBLISHED,
    title: "Halteort",
  });
  const tour = await f.tour({
    ownerId: o.tourOwner,
    status: o.tourStatus ?? PublishStatus.PUBLISHED,
  });
  const stop = await f.tourStop({
    tourId: tour.id,
    locationId: loc.id,
    ownerFromTour: true,
    numberByCount: true,
    title: "Halt",
  });
  return { loc, tour, stop };
}

describe("tourStopRead: editor", () => {
  it("an editor reads any stop with its tour, location, hero image and gallery images (T-S1)", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const f = getFactories();
    const loc = await f.location({ title: "Halteort" });
    const tour = await f.tour({
      ownerId: base.users.contributor.id,
      status: PublishStatus.DRAFT,
      title: "Rundgang",
    });
    const stop = await f.tourStop({
      tourId: tour.id,
      locationId: loc.id,
      ownerFromTour: true,
      numberByCount: true,
      title: { de: "Halt", en: "Stop" },
      heroImage: { alt: { de: "Held", en: "Hero" }, cropPosition: 2 },
      images: 2,
    });
    const editor = await api.loginAs("editor");

    const res = await api.gql<ToursData>(
      READ_FULL,
      { id: stop.id },
      { as: editor }
    );

    expect(res.errors).toBeUndefined();
    const read = expectData<ToursData>(res).tourStopRead;
    expect(read).toMatchObject({
      id: stop.id,
      title: { de: "Halt", en: "Stop" },
      number: 1,
      tour: { id: tour.id, title: { de: "Rundgang", en: "Rundgang" } },
      location: { id: loc.id },
      heroImage: {
        id: expectFound(stop.heroImage, "stop hero image").id,
        alt: { de: "Held", en: "Hero" },
        cropPosition: 2,
      },
    });
    expect(read.images.map((i: { id: number }) => i.id).sort()).toEqual(
      stop.images.map((i) => i.id).sort()
    );
  });
});

describe("tourStopRead: contributor", () => {
  it("a contributor reads a stop of an own tour (T-S2)", async () => {
    const api = await startTestApi();
    const { stop } = await stopIn({
      tourOwner: getBaseline().users.contributor.id,
      tourStatus: PublishStatus.DRAFT,
    });
    const contributor = await api.loginAs("contributor");

    const res = await api.gql<ToursData>(
      READ_STOP,
      { id: stop.id },
      { as: contributor }
    );

    expect(res.errors).toBeUndefined();
    expect(expectData<ToursData>(res).tourStopRead.id).toBe(stop.id);
  });

  it("a contributor does not find a stop of another user's tour (T-S2)", async () => {
    const api = await startTestApi();
    const { stop } = await stopIn({ tourOwner: getBaseline().users.editor.id });
    const contributor = await api.loginAs("contributor");

    const res = await api.gql<ToursData>(
      READ_STOP,
      { id: stop.id },
      { as: contributor }
    );

    expectNotFound(res, await missingAnswer(api, contributor));
  });

  it("a contributor reads a stop of an own trashed tour, as tour does (T-S2)", async () => {
    const api = await startTestApi();
    const { stop } = await stopIn({
      tourOwner: getBaseline().users.contributor.id,
      tourStatus: PublishStatus.TRASHED,
    });
    const contributor = await api.loginAs("contributor");

    const res = await api.gql<ToursData>(
      READ_STOP,
      { id: stop.id },
      { as: contributor }
    );

    expect(res.errors).toBeUndefined();
    expect(expectData<ToursData>(res).tourStopRead.id).toBe(stop.id);
  });
});

describe("tourStopRead: anonymous", () => {
  it("an anonymous caller reads a stop of a published tour at a published location (T-S3)", async () => {
    const api = await startTestApi();
    const { stop, loc } = await stopIn();

    const res = await api.gql<ToursData>(READ_STOP, { id: stop.id });

    expect(res.errors).toBeUndefined();
    expect(expectData<ToursData>(res).tourStopRead).toMatchObject({
      id: stop.id,
      location: { id: loc.id },
    });
  });

  it("an anonymous caller does not find a stop of a draft tour (T-S3)", async () => {
    const api = await startTestApi();
    const { stop } = await stopIn({ tourStatus: PublishStatus.DRAFT });

    const res = await api.gql<ToursData>(READ_STOP, { id: stop.id });

    expectNotFound(res, await missingAnswer(api));
  });

  it("KB-10201 an anonymous caller does not find a stop of a published tour whose location is a draft (T-S4)", async () => {
    const api = await startTestApi();
    const { stop } = await stopIn({ locationStatus: PublishStatus.DRAFT });

    const res = await api.gql<ToursData>(READ_STOP, { id: stop.id });

    expectNotFound(res, await missingAnswer(api));
  });
});

describe("tourStopRead: locationId", () => {
  it("tourStopRead returns the id of the stop's location as locationId (T-S5)", async () => {
    const api = await startTestApi();
    const { stop, loc } = await stopIn();
    const editor = await api.loginAs("editor");

    const res = await api.gql<ToursData>(
      READ_LOCATION_ID,
      { id: stop.id },
      { as: editor }
    );

    expect(res.errors).toBeUndefined();
    expect(expectData<ToursData>(res).tourStopRead.locationId).toBe(loc.id);
  });
});

describe("tourStopRead: public numbering of the stop and of its tour", () => {
  /** stops 1, 2, 3 of a published tour; the location of stop 2 is a draft */
  async function tourWithDraftMiddleStop() {
    const f = getFactories();
    const tour = await f.tour();
    const stops: number[] = [];
    for (const [k, status] of [
      PublishStatus.PUBLISHED,
      PublishStatus.DRAFT,
      PublishStatus.PUBLISHED,
    ].entries())
      stops.push(
        (
          await f.tourStop({
            tourId: tour.id,
            locationId: (await f.location({ status })).id,
            ownerFromTour: true,
            number: k + 1,
          })
        ).id
      );
    return { tour, stops };
  }

  it("an anonymous tourStopRead answers the public number of the stop, as tour does (T-S25)", async () => {
    const api = await startTestApi();
    const { stops } = await tourWithDraftMiddleStop();

    const res = await api.gql<ToursData>(
      "query ($id: Int!) { tourStopRead(id: $id) { id number } }",
      { id: stops[2] }
    );

    expect(res.errors).toBeUndefined();
    expect(expectData<ToursData>(res).tourStopRead.number).toBe(2);
  });

  it("an anonymous tourStopRead answers the tour with its public stops and their count, as tour does (T-S26)", async () => {
    const api = await startTestApi();
    const { stops } = await tourWithDraftMiddleStop();

    const res = await api.gql<ToursData>(
      "query ($id: Int!) { tourStopRead(id: $id) { tour { tourStopCount tourStops { id number } } } }",
      { id: stops[2] }
    );

    expect(res.errors).toBeUndefined();
    expect(expectData<ToursData>(res).tourStopRead.tour.tourStopCount).toBe(2);
    expect(expectData<ToursData>(res).tourStopRead.tour.tourStops).toEqual([
      { id: stops[0], number: 1 },
      { id: stops[2], number: 2 },
    ]);
  });
});
