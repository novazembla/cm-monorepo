/**
 * `GET /geojson` colours a pin with its term's colour, or with the configured
 * `defaultPinColor` when there is none. The API of this file is started with a distinctive
 * pin colour (the first `startTestApi` call of a file decides its config).
 * Requests filter with `s=`, so the unfiltered-map cache plays no part.
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../../support/api";
import { getFactories, testDb } from "../../../support/db";

const PIN_COLOR = "#13579B";

describe("GET /geojson pin colour", () => {
  it("a location without term colour gets the configured defaultPinColor", async () => {
    const api = await startTestApi({ config: { defaultPinColor: PIN_COLOR } });
    const f = getFactories();
    const tax = await f.taxonomy({
      name: "Sparte",
      modules: ["location"],
      terms: ["Ohne Farbe", "Mit Farbe"],
    });
    const [blank, colored] = tax.terms;
    await testDb().term.update({
      where: { id: colored.id },
      data: { color: "#00AA00" },
    });

    const noTerm = await f.location({ title: "Reihergalerie Ohne Begriff" });
    const blankTerm = await f.location({ title: "Reihergalerie Leere Farbe" });
    const coloredTerm = await f.location({ title: "Reihergalerie Farbig" });
    await testDb().location.update({
      where: { id: blankTerm.id },
      data: { terms: { connect: [{ id: blank.id }] } },
    });
    await testDb().location.update({
      where: { id: coloredTerm.id },
      data: { terms: { connect: [{ id: colored.id }] } },
    });

    const res = await fetch(`${api.url}/geojson?s=reihergalerie`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      features: { properties: { id: string; color: string } }[];
    };
    const colors = Object.fromEntries(
      body.features.map((ft) => [ft.properties.id, ft.properties.color])
    );
    expect(colors).toEqual({
      [`loc-${noTerm.id}`]: PIN_COLOR,
      [`loc-${blankTerm.id}`]: PIN_COLOR,
      [`loc-${coloredTerm.id}`]: "#00AA00",
    });
  });
});
