/**
 * `GET /geojson` pin colour as `getGeoJson` computes it: the first primary term wins, else
 * the first term, else the configured default; a term with a blank colour also gives the
 * default. Requests filter with `s=`, so the unfiltered-map cache plays no part.
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../../support/api";
import { getFactories, testDb } from "../../../support/db";

const PIN_COLOR = "#2468AC";

describe("GET /geojson pin colour precedence", () => {
  it("takes the primary term colour, else the first term colour, else the default (EP-02)", async () => {
    const api = await startTestApi({ config: { defaultPinColor: PIN_COLOR } });
    const f = getFactories();
    const tax = await f.taxonomy({
      name: "Sparte",
      modules: ["location"],
      terms: ["Rot", "Gruen", "Blank"],
    });
    const [red, green, blank] = tax.terms;
    await testDb().term.update({
      where: { id: red.id },
      data: { color: " #FF0000 " },
    });
    await testDb().term.update({
      where: { id: green.id },
      data: { color: "#00FF00" },
    });

    const primary = await f.location({
      title: "Farbkarte Primaer",
      terms: [green.id],
      primaryTerms: [red.id],
    });
    const firstTerm = await f.location({
      title: "Farbkarte Begriff",
      terms: [green.id],
    });
    const blankPrimary = await f.location({
      title: "Farbkarte Leer Primaer",
      terms: [green.id],
      primaryTerms: [blank.id],
    });
    const none = await f.location({ title: "Farbkarte Ohne" });

    const res = await fetch(`${api.url}/geojson?s=farbkarte`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      features: {
        properties: { id: string; color: string; primaryTermId: number | null };
      }[];
    };
    const by = Object.fromEntries(
      body.features.map((ft) => [ft.properties.id, ft.properties])
    );
    expect(by[`loc-${primary.id}`]).toMatchObject({
      color: "#FF0000",
      primaryTermId: red.id,
    });
    expect(by[`loc-${firstTerm.id}`]).toMatchObject({
      color: "#00FF00",
      primaryTermId: green.id,
    });
    expect(by[`loc-${blankPrimary.id}`]).toMatchObject({
      color: PIN_COLOR,
      primaryTermId: blank.id,
    });
    expect(by[`loc-${none.id}`]).toMatchObject({
      color: PIN_COLOR,
      primaryTermId: null,
    });
  });
});
