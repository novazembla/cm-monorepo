/**
 * Two unfiltered `GET /geojson` requests that overlap return the same feature list.
 * The unfiltered map is cached in a module-level cache that the database reset between
 * tests does not clear, so this file holds the only unfiltered request of its module
 * instance. The overlap is made with the interleaving helper: the first request's
 * location query is held, the second request runs to the end (and fills the cache),
 * then the first one goes on.
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../../support/api";
import { getFactories } from "../../../support/db";
import { apiPrisma, holdCall } from "../../../support/interleave";

describe("GET /geojson: two overlapping unfiltered requests", () => {
  it("return the same feature list", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const alpha = await f.location({
      title: "Alphagalerie",
      lat: 52.5,
      lng: 13.4,
    });
    const beta = await f.location({
      title: "Betagalerie",
      lat: 52.55,
      lng: 13.35,
    });
    const prisma = await apiPrisma();
    const hold = holdCall(prisma.location, "findMany");

    const first = fetch(`${api.url}/geojson`);
    await hold.reached;
    const second = await fetch(`${api.url}/geojson`);
    expect(hold.calls).toBe(2); // the second request ran its own query while the first was held
    hold.release();
    const firstRes = await first;

    expect(firstRes.status).toBe(200);
    expect(second.status).toBe(200);
    const firstBody = await firstRes.json();
    const secondBody = await second.json();
    expect(
      firstBody.features.map(
        (x: { properties: { id: string } }) => x.properties.id
      )
    ).toEqual([`loc-${alpha.id}`, `loc-${beta.id}`]);
    expect(secondBody.features).toEqual(firstBody.features);
  });
});
