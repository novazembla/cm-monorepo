/**
 * `GET /geojson` without a filter lists the published locations that have coordinates.
 * This file holds a single test, so its one unfiltered request is the first one of the file
 * and cannot be answered from a cache another test filled (the cache is process-local).
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../../support/api";
import { getFactories, testDb } from "../../../support/db";
import { PublishStatus } from "../../../support/factories";

describe("GET /geojson without a filter", () => {
  it("lists published locations with coordinates only, with loc-<id> ids (EP-01)", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const shown = await f.location({ title: "Karte Sichtbar" });
    const shownToo = await f.location({ title: "Karte Sichtbar Zwei" });
    const draft = await f.location({
      title: "Karte Entwurf",
      status: PublishStatus.DRAFT,
    });
    const trashed = await f.location({
      title: "Karte Papierkorb",
      status: PublishStatus.TRASHED,
    });
    const deleted = await f.location({ title: "Karte Geloescht" });
    const noPoint = await f.location({
      title: "Karte Ohne Punkt",
      lat: null,
      lng: null,
    });
    await testDb().location.delete({ where: { id: deleted.id } });

    const res = await fetch(`${api.url}/geojson`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      type: string;
      features: {
        type: string;
        geometry: { type: string; coordinates: number[] };
        properties: { id: string };
      }[];
    };

    expect(body.type).toBe("FeatureCollection");
    expect(body.features.map((ft) => ft.properties.id)).toEqual([
      `loc-${shown.id}`,
      `loc-${shownToo.id}`,
    ]);
    const absent = [draft.id, trashed.id, deleted.id, noPoint.id].map(
      (id) => `loc-${id}`
    );
    for (const id of absent)
      expect(body.features.map((ft) => ft.properties.id)).not.toContain(id);
    expect(body.features[0].geometry).toEqual({
      type: "Point",
      coordinates: [13.405, 52.52],
    });
  });
});
