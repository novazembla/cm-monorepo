/**
 * `GET /geojson` keeps the unfiltered map in a process-local cache on purpose; filtered
 * requests (`s=`) bypass it. This file holds a single test, so no earlier request in the file
 * can have filled the cache with other data.
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../../support/api";
import { getFactories, testDb } from "../../../support/db";
import { PublishStatus } from "../../../support/factories";

describe("GET /geojson cache", () => {
  it("a request with s= reflects a location published after the cache was filled", async () => {
    const api = await startTestApi();
    const loc = await getFactories().location({
      title: "Kranichgalerie",
      status: PublishStatus.DRAFT,
    });

    // fills the cache of the unfiltered map (its content is not asserted: another file in the
    // same worker may have filled it already)
    const unfiltered = await fetch(`${api.url}/geojson`);
    expect(unfiltered.status).toBe(200);
    await unfiltered.json();

    await testDb().location.update({
      where: { id: loc.id },
      data: { status: PublishStatus.PUBLISHED },
    });

    const res = await fetch(`${api.url}/geojson?s=kranichgalerie`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      features: { properties: { id: string } }[];
    };
    expect(body.features.map((f) => f.properties.id)).toEqual([
      `loc-${loc.id}`,
    ]);
  });
});
