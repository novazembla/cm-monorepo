/**
 * Location CSV import script: headers, file format, mapping, title fallback,
 * berlin.de location number and the import language (Appendix C of the locations plan).
 */
import { beforeEach, describe, expect, it } from "vitest";
import type { GeocoderStub } from "../../support/geocoder";
import {
  api,
  DataImportStatus,
  hereQuery,
  hereStub,
  importCsv,
  locationByTitle,
  locationsInDb,
  POINT_A,
  PublishStatus,
  seedLocationTaxonomies,
} from "./helpers";
import { expectFound } from "../../support/graphql-result";

let here: GeocoderStub;
let terms: Awaited<ReturnType<typeof seedLocationTaxonomies>>;

beforeEach(async () => {
  here = await hereStub();
  terms = await seedLocationTaxonomies();
});

/** Shared expectations of the EN and the DE fixture (same three locations). */
async function expectBasicThreeLocations(ownerId: number) {
  const { type, audience, agency } = terms;
  const locations = await locationsInDb();
  expect(locations).toHaveLength(3);

  for (const l of locations) {
    expect(l.status).toBe(PublishStatus.IMPORTED);
    expect(l.ownerId).toBe(ownerId);
    expect({ lat: l.lat, lng: l.lng }).toEqual({
      lat: POINT_A.lat,
      lng: POINT_A.lng,
    });
    expect((l.geoCodingInfo as { count?: unknown } | null)?.count).toBe(1);
    expect(
      (
        l.geoCodingInfo as {
          geojson?: {
            features?: { geometry?: { coordinates?: number[] } }[];
          };
        } | null
      )?.geojson?.features?.[0]?.geometry?.coordinates
    ).toEqual([POINT_A.lng, POINT_A.lat]);
  }

  const [nord, sued, west] = locations;
  expect({
    title_de: nord.title_de,
    title_en: nord.title_en,
    agency: nord.agency,
    address: nord.address,
    contactInfo: nord.contactInfo,
    website: (nord.socialMedia as { website?: unknown } | null)?.website,
    description_de: nord.description_de,
    description_en: nord.description_en,
    eventLocationId: nord.eventLocationId,
  }).toEqual({
    title_de: "Kunsthaus Nord",
    title_en: "Art House North",
    agency: "Kulturverein Nord",
    address: {
      co: "",
      street1: "Chausseestraße",
      street2: "",
      houseNumber: "12",
      city: "Berlin",
      postCode: "10115",
    },
    contactInfo: {
      email1: "info@kunsthaus.test",
      email2: "",
      phone1: "030 1111111",
      phone2: "",
    },
    website: "https://kunsthaus.test",
    description_de: "<p>Ein Haus.</p><p>Zweiter Absatz.</p>",
    description_en: "<p>An art house.</p>",
    eventLocationId: 4711,
  });
  expect(nord.terms.map((t) => t.id).sort((a, b) => a - b)).toEqual(
    [
      agency.Öffentlich,
      type.Museum,
      type.Galerie,
      audience.Kinder,
      audience.Familien,
    ].sort((a, b) => a - b)
  );
  expect(nord.primaryTerms.map((t) => t.id)).toEqual([type.Museum]);

  expect((sued.address as { street2?: unknown } | null)?.street2).toBe(
    "Hinterhof"
  );
  expect(sued.terms.map((t) => t.id).sort((a, b) => a - b)).toEqual(
    [agency.Privat, type.Galerie, audience.Familien].sort((a, b) => a - b)
  );
  expect(sued.primaryTerms.map((t) => t.id)).toEqual([type.Galerie]);

  expect(west.terms.map((t) => t.id)).toEqual([type.Bühne]);
  expect(west.primaryTerms.map((t) => t.id)).toEqual([type.Bühne]);
}

describe("location CSV import: headers and format", () => {
  it("imports 3 rows with EN headers: IMPORTED locations owned by the import owner, geocoded, with terms and HTML descriptions; import PROCESSED (L-CSV1)", async () => {
    const editor = await (await api()).loginAs("editor");

    const result = await importCsv({
      csv: "locations-en-basic.csv",
      as: editor,
    });

    expect(result.status).toBe(DataImportStatus.PROCESSED);
    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([]);
    expect(result.log.join("\n")).toMatch(/processed 3 rows/);
    await expectBasicThreeLocations(editor.user.id);

    expect(here.requests).toHaveLength(3);
    expect(hereQuery(here.requests[0].path)).toEqual({
      street: "Chausseestraße",
      houseNumber: "12",
      postalCode: "10115",
      city: "Berlin",
    });
  });

  it("DE headers in mixed case with surrounding spaces and a UTF-8 BOM give the same result (L-CSV2)", async () => {
    const editor = await (await api()).loginAs("editor");

    const result = await importCsv({
      csv: "locations-de-bom-mixed-case.csv",
      as: editor,
    });

    expect(result.mapping.map((m) => m.headerKey)).toEqual([
      "title-de",
      "title-en",
      "agency",
      "tax-agency-type-1",
      "tax-type-1",
      "tax-type-2",
      "tax-audience-1",
      "tax-audience-2",
      "street1",
      "street2",
      "houseNumber",
      "postCode",
      "city",
      "phone1",
      "email1",
      "description-de",
      "description-en",
      "website",
      "eventLocationId",
    ]);
    expect(result.status).toBe(DataImportStatus.PROCESSED);
    expect(result.errors).toEqual([]);
    expect(result.log.join("\n")).toMatch(/processed 3 rows/);
    await expectBasicThreeLocations(editor.user.id);
  });

  it("unknown and empty headers become unknown-<n> keys and their values are ignored (L-CSV3)", async () => {
    const editor = await (await api()).loginAs("editor");

    const result = await importCsv({
      csv: "locations-unknown-headers.csv",
      as: editor,
    });

    expect(
      result.mapping.filter((m) => m.headerKey.startsWith("unknown-"))
    ).toEqual([
      {
        header: "Interne Notiz",
        headerKey: "unknown-1",
        row: "GEHEIME-NOTIZ",
        match: "unknown-1",
      },
      {
        header: "",
        headerKey: "unknown-2",
        row: "LEERE-SPALTE",
        match: "unknown-2",
      },
    ]);
    expect(result.status).toBe(DataImportStatus.PROCESSED);
    expect(result.errors).toEqual([]);

    const locations = await locationsInDb();
    expect(locations).toHaveLength(1);
    expect(locations[0].title_en).toBe("Unknown Columns");
    const stored = JSON.stringify(locations[0]);
    expect(stored).not.toContain("GEHEIME-NOTIZ");
    expect(stored).not.toContain("LEERE-SPALTE");
  });

  it("reads a value from the column the user reassigned in the mapping (L-CSV4)", async () => {
    const editor = await (await api()).loginAs("editor");

    const result = await importCsv({
      csv: "locations-remapped-columns.csv",
      as: editor,
      remap: (mapping) =>
        mapping.map((m) => {
          if (m.headerKey === "website") return { ...m, match: "facebook" };
          if (m.headerKey === "facebook") return { ...m, match: "website" };
          if (m.header === "Kurztext Englisch")
            return { ...m, match: "description-en" };
          return m;
        }),
    });

    expect(result.status).toBe(DataImportStatus.PROCESSED);
    const loc = expectFound(await locationByTitle("Umgeordnet"), "loc");
    expect(loc).not.toBeNull();
    expect({
      website: (loc.socialMedia as { website?: unknown } | null)?.website,
      facebook: (loc.socialMedia as { facebook?: unknown } | null)?.facebook,
      description_en: loc.description_en,
    }).toEqual({
      website: "https://website.test",
      facebook: "https://facebook.test/remapped",
      description_en: "<p>COLUMN-SHORT-EN</p>",
    });
  });

  it("a row with the wrong column count is skipped with a warning; the other rows are imported (L-CSV5)", async () => {
    const editor = await (await api()).loginAs("editor");

    const result = await importCsv({
      csv: "locations-invalid-row.csv",
      as: editor,
    });

    expect(result.status).toBe(DataImportStatus.PROCESSED);
    expect(result.errors).toEqual([]);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toMatch(/^Invalid row /);
    expect(result.warnings[0]).toContain("Zeile 7 kaputt");

    const titles = (await locationsInDb()).map((l) => l.title_de);
    expect(titles).toEqual([
      "Zeile 1",
      "Zeile 2",
      "Zeile 3",
      "Zeile 4",
      "Zeile 5",
      "Zeile 6",
      "Zeile 8",
    ]);
  });

  it("a row with both titles empty is skipped with a warning; a single empty title is filled from the other language (L-CSV6)", async () => {
    const editor = await (await api()).loginAs("editor");

    const result = await importCsv({
      csv: "locations-empty-title.csv",
      as: editor,
    });

    expect(result.status).toBe(DataImportStatus.PROCESSED);
    expect(result.warnings).toEqual(["Skipping empty row #1"]);
    const locations = await locationsInDb();
    expect(locations.map((l) => [l.title_de, l.title_en])).toEqual([
      ["Nur Deutsch", "Nur Deutsch"],
      ["Only English", "Only English"],
    ]);
    // one geocoding request per imported row, none for the skipped one
    expect(here.requests).toHaveLength(2);
  });

  it("a numeric berlin.de event location number is stored as eventLocationId (L-CSV11)", async () => {
    const editor = await (await api()).loginAs("editor");

    await importCsv({ csv: "locations-en-basic.csv", as: editor });

    const locations = await locationsInDb();
    expect(locations.map((l) => [l.title_de, l.eventLocationId])).toEqual([
      ["Kunsthaus Nord", 4711],
      ["Galerie Süd", null],
      ["Bühne West", null],
    ]);
  });

  it("an import with lang de writes its log and warnings in German (L-CSV12)", async () => {
    const editor = await (await api()).loginAs("editor");

    const result = await importCsv({
      csv: "locations-de-messages.csv",
      as: editor,
      lang: "de",
    });

    const loc = expectFound(await locationByTitle("Deutsche Meldungen"), "loc");
    expect(loc).not.toBeNull();
    expect(result.status).toBe(DataImportStatus.PROCESSED);
    expect(result.log).toEqual([
      "Beginne DataImport ...",
      "Importierung beendet: 1 Zeilen bearbeitet",
      `Neuer Kartenpunkt mit der ID ${loc.id} erstellt`,
    ]);
    expect(result.warnings).toEqual([
      'Unbekannter Begriff: "Senioren" in Zeile #1 Spalte "Angebote für (1)"',
      `Falsche Email Addresse: Kartenpunkt ID: (${loc.id}) - Zeile #1 Email Addresse (1) ist nicht korrekt`,
    ]);
  });
});
