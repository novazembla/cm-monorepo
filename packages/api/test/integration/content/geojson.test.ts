/**
 * `GET /geojson` over real HTTP: search text and term filters.
 * Every request here filters (a drill-down), so none of them reads or fills the
 * route's 10-minute cache of the unfiltered map.
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getFactories } from "../../support/db";
import { connectLocationTerms } from "./helpers";

const featureIds = (body: { features?: { properties: { id: string } }[] }) =>
  (body.features ?? []).map((f) => f.properties.id).sort();

async function twoLocationsWithTerm() {
  const f = getFactories();
  const tax = await f.taxonomy({
    name: "Sparte",
    modules: ["location"],
    terms: ["Kunst", "Musik"],
  });
  const alpha = await f.location({ title: "Alphagalerie" });
  const beta = await f.location({ title: "Betagalerie" });
  await connectLocationTerms(alpha.id, [tax.terms[0].id]);
  await connectLocationTerms(beta.id, [tax.terms[0].id]);
  return { alpha, beta, kunst: tax.terms[0].id, musik: tax.terms[1].id };
}

describe("GET /geojson", () => {
  it("the s filter alone returns only matching locations", async () => {
    const api = await startTestApi();
    const { alpha } = await twoLocationsWithTerm();

    const res = await fetch(`${api.url}/geojson?s=alphagalerie`);
    expect(res.status).toBe(200);
    expect(featureIds(await res.json())).toEqual([`loc-${alpha.id}`]);
  });

  it("AND mode with two terms returns only locations that have both", async () => {
    const api = await startTestApi();
    const { alpha, kunst, musik } = await twoLocationsWithTerm();
    await connectLocationTerms(alpha.id, [musik]);

    const res = await fetch(`${api.url}/geojson?and=1&terms=${kunst},${musik}`);
    expect(res.status).toBe(200);
    expect(featureIds(await res.json())).toEqual([`loc-${alpha.id}`]);
  });

  it("AND mode keeps the s filter (term and search text both apply)", async () => {
    const api = await startTestApi();
    const { alpha, kunst } = await twoLocationsWithTerm();

    const res = await fetch(
      `${api.url}/geojson?and=1&terms=${kunst}&s=alphagalerie`
    );
    expect(res.status).toBe(200);
    expect(featureIds(await res.json())).toEqual([`loc-${alpha.id}`]);
  });

  it.each(["12abc", "1.5", "1,x", "-"])(
    "a term id that is not a whole number (%s) is answered with 400",
    async (terms) => {
      const api = await startTestApi();
      await twoLocationsWithTerm();

      const res = await fetch(`${api.url}/geojson?terms=${terms}`);
      expect(res.status).toBe(400);
    }
  );

  it("empty parts of the term list are ignored", async () => {
    const api = await startTestApi();
    const { alpha, kunst } = await twoLocationsWithTerm();

    const res = await fetch(
      `${api.url}/geojson?and=1&terms=${kunst},,&s=alphagalerie`
    );
    expect(res.status).toBe(200);
    expect(featureIds(await res.json())).toEqual([`loc-${alpha.id}`]);
  });

  it("a non-numeric term id is answered with 400", async () => {
    const api = await startTestApi();
    await twoLocationsWithTerm();

    const res = await fetch(`${api.url}/geojson?terms=abc`);
    expect(res.status).toBe(400);
  });
});
