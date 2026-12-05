/**
 * Location CSV import script: geocoding of new and re-imported locations, and the
 * contact/social-media checks (Appendix C of the locations plan).
 */
import { beforeEach, describe, expect, it } from "vitest";
import type { GeocoderStub } from "../../support/geocoder";
import {
  api,
  DataImportStatus,
  hereItems,
  hereQuery,
  hereStub,
  importCsv,
  locationByTitle,
  POINT_A,
  POINT_B,
  PublishStatus,
  seedLocationTaxonomies,
} from "./helpers";
import { expectFound } from "../../support/graphql-result";

let here: GeocoderStub;

beforeEach(async () => {
  here = await hereStub();
  await seedLocationTaxonomies();
});

/** First import of "Kunsthalle Mitte" (geocoded to POINT_A); the stub log is cleared afterwards. */
async function firstImport() {
  const editor = await (await api()).loginAs("editor");
  const first = await importCsv({
    csv: "locations-reimport-1.csv",
    as: editor,
  });
  if (first.status !== DataImportStatus.PROCESSED)
    throw new Error(`setup: first import ended ${first.status}`);
  const loc = await locationByTitle("Kunsthalle Mitte");
  if (!loc || loc.status !== PublishStatus.IMPORTED || loc.lat !== POINT_A.lat)
    throw new Error(
      `setup: first import did not create an IMPORTED, geocoded location`
    );
  here.requests.length = 0;
  return { editor, loc };
}

describe("location CSV import: geocoding of new locations", () => {
  it("a location the geocoder cannot find is IMPORTEDWARNINGS with the warning 'could not find location on map' (L-CSV7)", async () => {
    here.respondWith({ body: hereItems([]) });
    const editor = await (await api()).loginAs("editor");

    const result = await importCsv({ csv: "locations-single.csv", as: editor });

    const loc = expectFound(await locationByTitle("Ohne Treffer"), "loc");
    expect(loc).not.toBeNull();
    expect(here.requests).toHaveLength(1);
    expect({ status: loc.status, lat: loc.lat, lng: loc.lng }).toEqual({
      status: PublishStatus.IMPORTEDWARNINGS,
      lat: null,
      lng: null,
    });
    expect(result.status).toBe(DataImportStatus.PROCESSED);
    expect(result.warnings).toEqual([
      `Geocoding: Location ID: (${loc.id}) - row #1 could not find location on map`,
    ]);
  });
});

describe("location CSV import: contact and social media checks", () => {
  it("an invalid email or social media URL makes the location IMPORTEDWARNINGS with a warning (L-CSV8)", async () => {
    const editor = await (await api()).loginAs("editor");

    const result = await importCsv({
      csv: "locations-invalid-contact.csv",
      as: editor,
    });

    const email = expectFound(await locationByTitle("Falsche Email"), "email");
    const link = expectFound(await locationByTitle("Falscher Link"), "link");
    const valid = await locationByTitle("Alles Richtig");
    expect([email?.status, link?.status, valid?.status]).toEqual([
      PublishStatus.IMPORTEDWARNINGS,
      PublishStatus.IMPORTEDWARNINGS,
      PublishStatus.IMPORTED,
    ]);
    expect(result.status).toBe(DataImportStatus.PROCESSED);
    expect(result.warnings).toEqual([
      `Invalid email: location ID: (${email.id}) - row #1 Email (1) is not valid email address`,
      `Invalid URL: location ID: (${link.id}) - row #2 "website" is not valid url`,
    ]);
    // the values are stored as given
    expect((email.contactInfo as { email1?: unknown } | null)?.email1).toBe(
      "keine-email"
    );
    expect((link.socialMedia as { website?: unknown } | null)?.website).toBe(
      "kein-link"
    );
  });
});

describe("location CSV import: re-geocoding on re-import", () => {
  it("a re-import with a changed street is geocoded again and marked IMPORTEDWARNINGS with 'address change please check geo coding result' (L-CSV9)", async () => {
    const { editor, loc } = await firstImport();
    here.respondWith({ body: hereItems([POINT_B]) });

    const second = await importCsv({
      csv: "locations-reimport-street.csv",
      as: editor,
    });

    expect(here.requests).toHaveLength(1);
    expect(hereQuery(here.requests[0].path).street).toBe(
      "Torstraße, Hinterhaus"
    );
    const after = expectFound(
      await locationByTitle("Kunsthalle Mitte"),
      "after"
    );
    expect({
      id: after.id,
      street1: (after.address as { street1?: unknown } | null)?.street1,
      lat: after.lat,
      lng: after.lng,
      status: after.status,
    }).toEqual({
      id: loc.id,
      street1: "Torstraße",
      lat: POINT_B.lat,
      lng: POINT_B.lng,
      status: PublishStatus.IMPORTEDWARNINGS,
    });
    expect(second.status).toBe(DataImportStatus.PROCESSED);
    expect(second.warnings).toEqual([
      `Geocoding: location ID: (${loc.id}) - row #1 address change please check geo coding result`,
    ]);
  });

  it("KB-9305 a re-import that changes only the city geocodes the location again (L-CSV21)", async () => {
    const { editor } = await firstImport();
    here.respondWith({ body: hereItems([POINT_B]) });

    await importCsv({ csv: "locations-reimport-city.csv", as: editor });

    const after = expectFound(
      await locationByTitle("Kunsthalle Mitte"),
      "after"
    );
    if ((after.address as { city?: unknown } | null)?.city !== "Berlin-Mitte")
      throw new Error("setup: the city was not updated");
    expect({
      requests: here.requests.length,
      lat: after.lat,
      lng: after.lng,
    }).toEqual({
      requests: 1,
      lat: POINT_B.lat,
      lng: POINT_B.lng,
    });
  });

  it("KB-9305 a re-import that changes only street 2 geocodes the location again (L-CSV21)", async () => {
    const { editor } = await firstImport();
    here.respondWith({ body: hereItems([POINT_B]) });

    await importCsv({ csv: "locations-reimport-street2.csv", as: editor });

    const after = expectFound(
      await locationByTitle("Kunsthalle Mitte"),
      "after"
    );
    if (
      (after.address as { street2?: unknown } | null)?.street2 !== "Vorderhaus"
    )
      throw new Error("setup: street 2 was not updated");
    expect({
      requests: here.requests.length,
      lat: after.lat,
      lng: after.lng,
    }).toEqual({
      requests: 1,
      lat: POINT_B.lat,
      lng: POINT_B.lng,
    });
  });

  it("a re-import with a changed street whose geocoding fails keeps the old coordinates (L-CSV22)", async () => {
    const { editor, loc } = await firstImport();
    here.respondWith({ status: 500, body: { error: "stub failure" } });

    await importCsv({ csv: "locations-reimport-street.csv", as: editor });

    // axios-retry: one failing request plus three retries
    expect(here.requests).toHaveLength(4);
    const after = expectFound(
      await locationByTitle("Kunsthalle Mitte"),
      "after"
    );
    expect({
      street1: (after.address as { street1?: unknown } | null)?.street1,
      lat: after.lat,
      lng: after.lng,
    }).toEqual({
      street1: "Torstraße",
      lat: loc.lat,
      lng: loc.lng,
    });
  });
});
