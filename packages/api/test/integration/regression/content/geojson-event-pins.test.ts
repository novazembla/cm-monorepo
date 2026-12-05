/**
 * `GET /geojson` event pins: an event with its own place is a feature `evt-<id>` while it is
 * published and its last day is not over in Berlin. Every request here filters with `s=`, so the
 * cache of the unfiltered map plays no part (it has its own file).
 */
import { describe, expect, it } from "vitest";
import type { Prisma } from "../../../../src/generated/prisma/client";
import { startTestApi } from "../../../support/api";
import { getFactories, testDb } from "../../../support/db";
import { PublishStatus } from "../../../support/factories";
import { berlin, useClock } from "../../../support/time";

const NOW = berlin("2030-04-01 12:00");
const EVENT_PIN_COLOR = "#7A4FD6";

type Feature = {
  geometry: { type: string; coordinates: number[] };
  properties: Record<string, unknown> & { id: string };
};
type Body = { type: string; features: Feature[] };

const get = async (url: string, query: string): Promise<Body> => {
  const res = await fetch(`${url}/geojson${query}`);
  expect(res.status).toBe(200);
  return (await res.json()) as Body;
};
const idsOf = (body: Body) => body.features.map((ft) => ft.properties.id);
const sortedIds = (body: Body) => idsOf(body).sort();
const key = (...e: { id: number }[]) => e.map((x) => `evt-${x.id}`).sort();

/** an event as the admin app saves it with an own place on */
const placed = async (
  over: Parameters<ReturnType<typeof getFactories>["event"]>[0] = {},
  place: { lat?: number | null; lng?: number | null; on?: boolean } = {}
) => {
  const event = await getFactories().event(over);
  await testDb().event.update({
    where: { id: event.id },
    data: {
      hasOwnPlace: place.on ?? true,
      lat: place.lat === undefined ? 52.5 : place.lat,
      lng: place.lng === undefined ? 13.4 : place.lng,
      fullAddress: {
        street1: "Hauptstrasse",
        houseNumber: "1",
        postCode: "10115",
        city: "Berlin",
      },
    },
  });
  return event;
};

const setSetting = (keyName: string, json: unknown) =>
  testDb().setting.upsert({
    where: { key: keyName },
    create: {
      scope: "settings",
      key: keyName,
      value: { json: json as Prisma.InputJsonValue },
    },
    update: { value: { json: json as Prisma.InputJsonValue } },
  });

describe("GET /geojson event pins", () => {
  it("an event with its own place, a point and dates is one feature with all its properties", async () => {
    useClock(NOW);
    const api = await startTestApi();
    const f = getFactories();
    const event = await placed({
      title: "Pinevent Konzert",
      dates: [{ day: "2030-05-01" }, { day: "2030-05-03" }],
    });
    const body = await get(api.url, "?s=pinevent");
    expect(body.features).toHaveLength(1);
    const [feature] = body.features;
    expect(feature.geometry).toEqual({
      type: "Point",
      coordinates: [13.4, 52.5],
    });
    expect(feature.properties).toEqual({
      id: `evt-${event.id}`,
      type: "event",
      title: { de: "Pinevent Konzert", en: "Pinevent Konzert" },
      slug: { de: `event-${event.id}`, en: `event-${event.id}-en` },
      color: EVENT_PIN_COLOR,
      primaryTermId: null,
      firstEventDate: berlin("2030-05-01").toISOString(),
      lastEventDate: berlin("2030-05-03").toISOString(),
    });
    expect(await f.location({ title: "Pinevent Ort" })).toBeTruthy();
    const withLocation = await get(api.url, "?s=pinevent");
    const location = withLocation.features.find((ft) =>
      ft.properties.id.startsWith("loc-")
    );
    expect(location?.properties.type).toBe("location");
    // locations come first, then the events
    expect(idsOf(withLocation)[idsOf(withLocation).length - 1]).toBe(
      `evt-${event.id}`
    );
  });

  it("an event is left off without its own place, without a point, unpublished, trashed, without dates or after its last day", async () => {
    useClock(NOW);
    const api = await startTestApi();
    const shown = await placed({ title: "Sichtbar Pinwort" });
    await getFactories().event({ title: "Ohneort Pinwort" });
    await placed({ title: "Aus Pinwort" }, { on: false });
    await placed({ title: "Ohnepunkt Pinwort" }, { lat: null, lng: null });
    await placed({ title: "Entwurf Pinwort", status: PublishStatus.DRAFT });
    await placed({ title: "Korb Pinwort", status: PublishStatus.TRASHED });
    await placed({ title: "Ohnedatum Pinwort", dates: [] });
    await placed({ title: "Gestern Pinwort", dates: [{ day: "2030-03-31" }] });
    const today = await placed({
      title: "Heute Pinwort",
      dates: [{ day: "2030-04-01" }],
    });
    const body = await get(api.url, "?s=pinwort");
    expect(sortedIds(body)).toEqual(key(shown, today));
  });

  it("the colour is the place term's, else eventPinColor, also for a stale or blank term", async () => {
    useClock(NOW);
    const api = await startTestApi();
    const tax = await getFactories().taxonomy({
      name: "Einrichtung",
      modules: ["location", "event"],
      terms: ["Veranstaltungsort", "Leer"],
    });
    const [place, blank] = tax.terms;
    const event = await placed({ title: "Farbpin Eins" });
    const colorOf = async () =>
      (await get(api.url, "?s=farbpin")).features[0].properties;

    // no setting
    expect(await colorOf()).toMatchObject({
      color: EVENT_PIN_COLOR,
      primaryTermId: null,
    });

    // a stale id
    await setSetting("eventPlaceTermId", 999999);
    expect(await colorOf()).toMatchObject({
      color: EVENT_PIN_COLOR,
      primaryTermId: null,
    });

    // a term without a colour: the term is the primary term, the colour falls back
    await setSetting("eventPlaceTermId", String(blank.id));
    expect(await colorOf()).toMatchObject({
      color: EVENT_PIN_COLOR,
      primaryTermId: blank.id,
    });

    await testDb().term.update({
      where: { id: place.id },
      data: { color: " #00AA11 " },
    });
    await setSetting("eventPlaceTermId", place.id);
    expect(await colorOf()).toMatchObject({
      id: `evt-${event.id}`,
      color: "#00AA11",
      primaryTermId: place.id,
    });
  });

  it("the default eventPinColor differs from defaultPinColor", async () => {
    const config = await import("../../../../src/config");
    const defaults = config.getApiConfig();
    expect(defaults.eventPinColor).toBe(EVENT_PIN_COLOR);
    expect(defaults.eventPinColor).not.toBe(defaults.defaultPinColor);
  });
});

describe("GET /geojson event pins: drill-down", () => {
  const setup = async () => {
    useClock(NOW);
    const f = getFactories();
    const tax = await f.taxonomy({
      name: "Einrichtung",
      modules: ["location", "event"],
      terms: ["Veranstaltungsort", "Museum", "Verein"],
    });
    const access = await f.taxonomy({
      name: "Barrierefreiheit",
      modules: ["event"],
      terms: ["Rollstuhl", "Induktion"],
    });
    const [place, museum, verein] = tax.terms;
    const [wheelchair, loop] = access.terms;
    await setSetting("eventPlaceTermId", place.id);
    await testDb().setting.update({
      where: { key: "taxMapping" },
      data: {
        value: {
          json: {
            ...(
              (
                await testDb().setting.findUnique({
                  where: { key: "taxMapping" },
                })
              )?.value as { json?: object } | undefined
            )?.json,
            accessibility: String(access.id),
          },
        },
      },
    });
    const museumEvent = await placed({ title: "Tiefenpin Museum" });
    await testDb().event.update({
      where: { id: museumEvent.id },
      data: { placeTerms: { connect: [{ id: museum.id }] } },
    });
    const bothEvent = await placed({
      title: "Tiefenpin Beides",
      termIds: [wheelchair.id, loop.id],
    });
    await testDb().event.update({
      where: { id: bothEvent.id },
      data: { placeTerms: { connect: [{ id: museum.id }, { id: verein.id }] } },
    });
    const wheelEvent = await placed({
      title: "Tiefenpin Rollstuhl",
      termIds: [wheelchair.id],
    });
    // a term on the event that is neither a place term nor an accessibility term
    const stray = await placed({
      title: "Tiefenpin Fremd",
      termIds: [verein.id],
    });
    const other = await placed({ title: "Querpin Schlicht" });
    return {
      place,
      museum,
      verein,
      wheelchair,
      loop,
      museumEvent,
      bothEvent,
      wheelEvent,
      stray,
      other,
    };
  };

  it("terms in any mode: place terms, accessibility terms, the place term setting", async () => {
    const api = await startTestApi();
    const d = await setup();

    expect(sortedIds(await get(api.url, `?terms=${d.museum.id}`))).toEqual(
      key(d.museumEvent, d.bothEvent)
    );
    expect(
      sortedIds(await get(api.url, `?terms=${d.museum.id},${d.wheelchair.id}`))
    ).toEqual(key(d.museumEvent, d.bothEvent, d.wheelEvent));
    // every event with an own place has the place term
    expect(sortedIds(await get(api.url, `?terms=${d.place.id}`))).toEqual(
      key(d.museumEvent, d.bothEvent, d.wheelEvent, d.stray, d.other)
    );
    // a term on the event that is no place or accessibility term does not count
    expect(sortedIds(await get(api.url, `?terms=${d.verein.id}`))).toEqual(
      key(d.bothEvent)
    );
  });

  it("and=1: every term has to be one of the event's", async () => {
    const api = await startTestApi();
    const d = await setup();

    expect(
      sortedIds(
        await get(api.url, `?and=1&terms=${d.museum.id},${d.verein.id}`)
      )
    ).toEqual(key(d.bothEvent));
    expect(
      sortedIds(
        await get(api.url, `?and=1&terms=${d.wheelchair.id},${d.loop.id}`)
      )
    ).toEqual(key(d.bothEvent));
    expect(
      sortedIds(
        await get(api.url, `?and=1&terms=${d.place.id},${d.wheelchair.id}`)
      )
    ).toEqual(key(d.bothEvent, d.wheelEvent));
  });

  it("s matches the event's text; without and=1 s OR terms, with and=1 s AND terms", async () => {
    const api = await startTestApi();
    const d = await setup();

    expect(sortedIds(await get(api.url, "?s=querpin"))).toEqual(key(d.other));
    expect(
      sortedIds(await get(api.url, `?s=querpin&terms=${d.wheelchair.id}`))
    ).toEqual(key(d.other, d.bothEvent, d.wheelEvent));
    expect(
      sortedIds(await get(api.url, `?and=1&s=tiefenpin&terms=${d.museum.id}`))
    ).toEqual(key(d.museumEvent, d.bothEvent));
    expect(
      sortedIds(await get(api.url, `?and=1&s=querpin&terms=${d.museum.id}`))
    ).toEqual([]);
  });
});
