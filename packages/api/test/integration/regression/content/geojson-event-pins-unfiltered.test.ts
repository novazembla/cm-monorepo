/**
 * `GET /geojson` without a filter: locations first, then the event pins by id; the linked venue
 * keeps its own pin. One test, so its unfiltered request is the first of the file (the cache is
 * process-local); the same test shows the answer is cached and a drill-down is not.
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../../support/api";
import { getFactories, testDb } from "../../../support/db";
import { berlin, minutes, useClock } from "../../../support/time";

type Body = { features: { properties: { id: string; type: string } }[] };
const idsOf = (body: Body) => body.features.map((ft) => ft.properties.id);

const placed = async (title: string, locationIds: number[] = []) => {
  const event = await getFactories().event({ title, locationIds });
  await testDb().event.update({
    where: { id: event.id },
    data: { hasOwnPlace: true, lat: 52.5, lng: 13.4 },
  });
  return event;
};

describe("GET /geojson with event pins", () => {
  it("lists locations, then events by id; keeps the venue's pin; caches the unfiltered answer only", async () => {
    const clock = useClock(berlin("2030-04-01 12:00"));
    const api = await startTestApi();
    const venue = await getFactories().location({ title: "Kartenhaus Ort" });
    const later = await placed("Kartenhaus Spaet");
    const first = await placed("Kartenhaus Erste", [venue.id]);
    const get = async (query = "") =>
      (await (await fetch(`${api.url}/geojson${query}`)).json()) as Body;

    const body = await get();
    expect(idsOf(body)).toEqual([
      `loc-${venue.id}`,
      `evt-${later.id}`,
      `evt-${first.id}`,
    ]);
    expect(body.features.map((ft) => ft.properties.type)).toEqual([
      "location",
      "event",
      "event",
    ]);

    const added = await placed("Kartenhaus Neu");
    // a drill-down sees the new event and leaves the cache as it is
    expect(idsOf(await get("?s=kartenhaus"))).toContain(`evt-${added.id}`);
    clock.advance(minutes(9));
    expect(idsOf(await get())).not.toContain(`evt-${added.id}`);

    // after expiry the answer is built again, with the event
    clock.advance(minutes(2));
    expect(idsOf(await get())).toContain(`evt-${added.id}`);
  });
});
