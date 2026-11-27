/**
 * `GET /geojson` drill-down: `terms` (any mode), `and=1` (all mode) and `s` together.
 * Every request here filters, so none reads or fills the cache of the unfiltered map.
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../../support/api";
import { getFactories } from "../../../support/db";

const ids = (body: { features?: { properties: { id: string } }[] }) =>
  (body.features ?? []).map((ft) => ft.properties.id).sort();

async function setup() {
  const f = getFactories();
  const tax = await f.taxonomy({
    name: "Sparte",
    modules: ["location"],
    terms: ["Kunst", "Musik"],
  });
  const [kunst, musik] = tax.terms;
  const kunstOnly = await f.location({
    title: "Tiefenkarte Kunst",
    terms: [kunst.id],
  });
  const musikOnly = await f.location({
    title: "Tiefenkarte Musik",
    terms: [musik.id],
  });
  const both = await f.location({
    title: "Tiefenkarte Beides",
    terms: [kunst.id, musik.id],
  });
  const plain = await f.location({ title: "Tiefenkarte Schlicht" });
  // matches the search word only through the text, carries no term
  const other = await f.location({ title: "Querkarte Schlicht" });
  return { kunst, musik, kunstOnly, musikOnly, both, plain, other };
}

const key = (...l: { id: number }[]) => l.map((x) => `loc-${x.id}`).sort();

describe("GET /geojson drill-down", () => {
  it("terms in any mode list the locations with at least one of them (EP-03)", async () => {
    const api = await startTestApi();
    const d = await setup();
    const res = await fetch(`${api.url}/geojson?terms=${d.kunst.id}`);
    expect(res.status).toBe(200);
    expect(ids(await res.json())).toEqual(key(d.kunstOnly, d.both));

    const two = await fetch(
      `${api.url}/geojson?terms=${d.kunst.id},${d.musik.id}`
    );
    expect(ids(await two.json())).toEqual(
      key(d.kunstOnly, d.musikOnly, d.both)
    );
  });

  it("and=1 lists only the locations that have every term (EP-03)", async () => {
    const api = await startTestApi();
    const d = await setup();
    const res = await fetch(
      `${api.url}/geojson?and=1&terms=${d.kunst.id},${d.musik.id}`
    );
    expect(res.status).toBe(200);
    expect(ids(await res.json())).toEqual(key(d.both));
  });

  it("without and=1 the s filter OR the terms decide (EP-03)", async () => {
    const api = await startTestApi();
    const d = await setup();
    const res = await fetch(
      `${api.url}/geojson?s=querkarte&terms=${d.musik.id}`
    );
    expect(res.status).toBe(200);
    expect(ids(await res.json())).toEqual(key(d.other, d.musikOnly, d.both));
  });

  it("with and=1 the s filter AND every term decide (EP-03)", async () => {
    const api = await startTestApi();
    const d = await setup();
    const res = await fetch(
      `${api.url}/geojson?and=1&s=tiefenkarte&terms=${d.kunst.id},${d.musik.id}`
    );
    expect(res.status).toBe(200);
    expect(ids(await res.json())).toEqual(key(d.both));

    const none = await fetch(
      `${api.url}/geojson?and=1&s=querkarte&terms=${d.kunst.id}`
    );
    expect(ids(await none.json())).toEqual([]);
  });

  it("a non-integer term id answers 400 (EP-03)", async () => {
    const api = await startTestApi();
    await setup();
    const res = await fetch(`${api.url}/geojson?terms=2.5`);
    expect(res.status).toBe(400);
  });
});
