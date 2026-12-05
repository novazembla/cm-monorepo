/**
 * Lists inside a record answer in a fixed order too: an event's dates by day and start time, a
 * venue's events by first date, galleries by order number, the other lists by id. The child rows
 * are rewritten from the highest id to the lowest, so the heap holds them in reverse id order and
 * the database has no accidental help.
 */
import { expectData } from "../../support/graphql-result";
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories, sql, testDb } from "../../support/db";
import { PublishStatus } from "../../support/factories";
import { expectFound } from "../../support/graphql-result";

type Table = "Event" | "Location" | "Term" | "Image";

/** Rewrites the rows from the highest id to the lowest: a sequential scan reads them in reverse id order. */
async function reverseHeap(table: Table, ids: number[]) {
  for (const id of [...ids].sort((a, b) => b - a)) {
    await sql(`UPDATE "${table}" SET id = id WHERE id = $1`, [id]);
  }
}

/**
 * Moves each term to a scratch taxonomy and back, from the highest id to the lowest. Both updates
 * change an indexed column, so the index on the taxonomy lists the terms in reverse id order too,
 * not only a sequential scan.
 */
async function reverseTermIndex(termIds: number[]) {
  const scratch = await getFactories().taxonomy({
    name: "Scratch",
    terms: [],
  });
  for (const id of [...termIds].sort((a, b) => b - a)) {
    const [{ taxonomyId }] = await sql<{ taxonomyId: number }>(
      `SELECT "taxonomyId" FROM "Term" WHERE id = $1`,
      [id]
    );
    await sql(`UPDATE "Term" SET "taxonomyId" = $2 WHERE id = $1`, [
      id,
      scratch.id,
    ]);
    await sql(`UPDATE "Term" SET "taxonomyId" = $2 WHERE id = $1`, [
      id,
      taxonomyId,
    ]);
  }
}

interface IdRow {
  id: number;
}
interface EventSingleData {
  event: {
    dates: { begin: string }[];
    locations: IdRow[];
    terms: IdRow[];
    primaryTerms: IdRow[];
  };
}
interface LocationSingleData {
  location: {
    events: { id: number; dates: { begin: string }[] }[];
    images: IdRow[];
    terms: IdRow[];
    primaryTerms: IdRow[];
  };
}
interface FrontendTaxonomiesData {
  frontendSettings: { taxonomies: { id: number; terms: IdRow[] }[] };
}

const ascending = (ids: number[]) => [...ids].sort((a, b) => a - b);
const idsOf = (rows: { id: number }[]) => rows.map((r) => r.id);

const EVENT_SINGLE = /* GraphQL */ `
  query ($id: Int) {
    event(id: $id) {
      id
      dates { date begin end }
      locations { id }
      terms { id }
      primaryTerms { id }
    }
  }
`;
const LOCATION_SINGLE = /* GraphQL */ `
  query ($id: Int) {
    location(id: $id) {
      id
      events { id dates { begin } }
      images { id }
      terms { id }
      primaryTerms { id }
    }
  }
`;
const TOUR_STOP_READ = /* GraphQL */ `
  query ($id: Int!) {
    tourStopRead(id: $id) { id images { id } }
  }
`;

describe("lists inside a record", () => {
  it("the dates of an event on one day come by start time", async () => {
    const api = await startTestApi();
    const ev = await getFactories().event({
      dates: [
        { day: "2030-06-01", begin: "14:00", end: "15:00" },
        { day: "2030-06-01", begin: "09:00", end: "10:00" },
        { day: "2030-06-01", begin: "11:00", end: "12:00" },
      ],
    });
    const res = await api.gql(EVENT_SINGLE, { id: ev.id });
    const resData = expectData<EventSingleData>(res);
    expect(res.errors).toBeUndefined();
    const stored = await testDb().eventDate.findMany({
      where: { eventId: ev.id },
      orderBy: { begin: "asc" },
    });
    expect(resData.event.dates.map((d: { begin: string }) => d.begin)).toEqual(
      stored.map((d) => d.begin.toISOString())
    );
  });

  it("the locations of an event come by id", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const locs = [await f.location(), await f.location(), await f.location()];
    const ids = locs.map((l) => l.id);
    const ev = await f.event({ locationIds: [...ids].reverse() });
    await reverseHeap("Location", ids);

    const res = await api.gql(EVENT_SINGLE, { id: ev.id });
    const resData = expectData<EventSingleData>(res);
    expect(res.errors).toBeUndefined();
    expect(idsOf(resData.event.locations)).toEqual(ascending(ids));
  });

  it("the terms and primary terms of an event come by id", async () => {
    const api = await startTestApi();
    const termIds = getBaseline().eventType.terms.map((t) => t.id);
    expect(termIds.length).toBeGreaterThan(2);
    const ev = await getFactories().event({
      termIds: [...termIds].reverse(),
      primaryTermIds: [...termIds].reverse(),
    });
    await reverseHeap("Term", termIds);

    const res = await api.gql(EVENT_SINGLE, { id: ev.id });
    const resData = expectData<EventSingleData>(res);
    expect(res.errors).toBeUndefined();
    expect(idsOf(resData.event.terms)).toEqual(ascending(termIds));
    expect(idsOf(resData.event.primaryTerms)).toEqual(ascending(termIds));
  });

  it("the terms and primary terms of a location come by id", async () => {
    const api = await startTestApi();
    const termIds = getBaseline().eventType.terms.map((t) => t.id);
    const loc = await getFactories().location({
      terms: [...termIds].reverse(),
      primaryTerms: [...termIds].reverse(),
    });
    await reverseHeap("Term", termIds);

    const res = await api.gql(LOCATION_SINGLE, { id: loc.id });
    const resData = expectData<LocationSingleData>(res);
    expect(res.errors).toBeUndefined();
    expect(idsOf(resData.location.terms)).toEqual(ascending(termIds));
    expect(idsOf(resData.location.primaryTerms)).toEqual(ascending(termIds));
  });

  it("the events of a venue come by first date, then id", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const loc = await f.location();
    const day = (d: string) => [{ day: d }];
    const e1 = await f.event({
      dates: day("2030-06-05"),
      locationIds: [loc.id],
    });
    const e2 = await f.event({
      dates: day("2030-06-01"),
      locationIds: [loc.id],
    });
    const e3 = await f.event({
      dates: day("2030-06-05"),
      locationIds: [loc.id],
    });
    const e4 = await f.event({
      dates: day("2030-06-03"),
      locationIds: [loc.id],
    });
    await reverseHeap("Event", [e1.id, e2.id, e3.id, e4.id]);

    const res = await api.gql(LOCATION_SINGLE, { id: loc.id });
    const resData = expectData<LocationSingleData>(res);
    expect(res.errors).toBeUndefined();
    expect(idsOf(resData.location.events)).toEqual([
      e2.id,
      e4.id,
      e1.id,
      e3.id,
    ]);
  });

  it("the three dates a venue's event shows are the earliest of its first day", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const loc = await f.location();
    const at = (begin: string) => ({ day: "2030-06-01", begin, end: "23:00" });
    const ev = await f.event({
      dates: [at("16:00"), at("14:00"), at("09:00"), at("11:00")],
      locationIds: [loc.id],
    });

    const res = await api.gql(LOCATION_SINGLE, { id: loc.id });
    const resData = expectData<LocationSingleData>(res);
    expect(res.errors).toBeUndefined();
    const shown = resData.location.events.find(
      (e: { id: number; dates: { begin: string }[] }) => e.id === ev.id
    );
    const stored = await testDb().eventDate.findMany({
      where: { eventId: ev.id },
      orderBy: { begin: "asc" },
      take: 3,
    });
    expect(
      expectFound(shown, "event").dates.map((d: { begin: string }) => d.begin)
    ).toEqual(stored.map((d) => d.begin.toISOString()));
  });

  it("the gallery of a location comes by order number, then id", async () => {
    const api = await startTestApi();
    const loc = await getFactories().location({ images: 4 });
    const images = await testDb().image.findMany({
      where: { locations: { some: { id: loc.id } } },
      orderBy: { id: "asc" },
    });
    const ids = idsOf(images);
    const orderNumbers = [1, 0, 1, 0];
    for (const [i, id] of ids.entries()) {
      await testDb().image.update({
        where: { id },
        data: { orderNumber: orderNumbers[i] },
      });
    }
    await reverseHeap("Image", ids);

    const res = await api.gql(LOCATION_SINGLE, { id: loc.id });
    const resData = expectData<LocationSingleData>(res);
    expect(res.errors).toBeUndefined();
    expect(idsOf(resData.location.images)).toEqual([
      ids[1],
      ids[3],
      ids[0],
      ids[2],
    ]);
  });

  it("the gallery of a tour stop comes by order number, then id", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const tour = await f.tour();
    const location = await f.location();
    const stop = await f.tourStop({
      tourId: tour.id,
      locationId: location.id,
      images: 4,
    });
    const ids = ascending(idsOf(stop.images));
    const orderNumbers = [1, 0, 1, 0];
    for (const [i, id] of ids.entries()) {
      await testDb().image.update({
        where: { id },
        data: { orderNumber: orderNumbers[i] },
      });
    }
    await reverseHeap("Image", ids);

    const res = await api.gql(TOUR_STOP_READ, { id: stop.id });
    const resData = expectData<{ tourStopRead: { images: IdRow[] } }>(res);
    expect(res.errors).toBeUndefined();
    expect(idsOf(resData.tourStopRead.images)).toEqual([
      ids[1],
      ids[3],
      ids[0],
      ids[2],
    ]);
  });

  it("the terms of the settings taxonomies come by id", async () => {
    const api = await startTestApi();
    const termIds = getBaseline().eventType.terms.map((t) => t.id);
    await reverseHeap("Term", termIds);
    await reverseTermIndex(termIds);

    const res = await api.gql(
      "query { frontendSettings { taxonomies { id terms { id } } } }"
    );
    const resData = expectData<FrontendTaxonomiesData>(res);
    expect(res.errors).toBeUndefined();
    const tax = resData.frontendSettings.taxonomies.find(
      (t: { id: number }) => t.id === getBaseline().eventType.taxonomyId
    );
    expect(idsOf(expectFound(tax, "taxonomy").terms)).toEqual(
      ascending(termIds)
    );
  });

  it("the pin term of a location is its lowest primary term id", async () => {
    const api = await startTestApi();
    const termIds = getBaseline()
      .eventType.terms.map((t) => t.id)
      .slice(0, 2);
    const loc = await getFactories().location({
      title: "Pinned venue",
      status: PublishStatus.PUBLISHED,
      primaryTerms: [...termIds].reverse(),
    });
    await reverseHeap("Term", termIds);
    await reverseTermIndex(termIds);

    // a filtered request never reads the route's cache
    const res = await fetch(`${api.url}/geojson?s=pinned%20venue`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      features: {
        properties: { id?: string; primaryTermId?: number };
      }[];
    };
    const feature = body.features.find(
      (ft) => ft.properties?.id === `loc-${loc.id}`
    );
    expect(feature, "the location is a pin").toBeDefined();
    expect(
      expectFound(feature, "the location pin").properties.primaryTermId
    ).toBe(Math.min(...termIds));
  });
});
