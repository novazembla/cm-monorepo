/**
 * `GET /geojson` keeps the unfiltered map for 10 minutes in a process-local cache; a
 * drill-down is neither served from it nor stored in it. One test: no earlier unfiltered
 * request of this file can have filled the cache.
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../../support/api";
import { getFactories } from "../../../support/db";
import { berlin, minutes, useClock } from "../../../support/time";

type Body = { features: { properties: { id: string } }[] };
const idsOf = (body: Body) => body.features.map((ft) => ft.properties.id);

describe("GET /geojson cache", () => {
  it("serves the unfiltered map from the cache for 10 minutes and never caches a drill-down (EP-04)", async () => {
    const clock = useClock(berlin("2030-04-01 12:00"));
    const api = await startTestApi();
    const f = getFactories();
    const first = await f.location({ title: "Zwischenkarte Erste" });

    const get = async (query = "") =>
      (await (await fetch(`${api.url}/geojson${query}`)).json()) as Body;

    expect(idsOf(await get())).toContain(`loc-${first.id}`);

    const second = await f.location({ title: "Zwischenkarte Zweite" });
    // a drill-down sees the new location and leaves the cache as it is
    expect(idsOf(await get("?s=zwischenkarte"))).toContain(`loc-${second.id}`);

    clock.advance(minutes(9));
    expect(idsOf(await get())).not.toContain(`loc-${second.id}`);

    // after expiry a drill-down is answered but does not fill the cache with its subset
    clock.advance(minutes(2));
    expect(idsOf(await get("?s=erste"))).toEqual([`loc-${first.id}`]);
    expect(idsOf(await get())).toContain(`loc-${second.id}`);
  });
});
