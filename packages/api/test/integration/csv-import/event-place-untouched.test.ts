/**
 * CSV event import: a re-import of an existing Event ID leaves the fields the import does not
 * write (ticket fee, hero image, primary terms, own place, status of a published event) as they are.
 * The owner is pinned by identity-and-reimport.test.ts CSV-c29.
 */
import { describe, expect, it } from "vitest";
import { getBaseline, getFactories, testDb } from "../../support/db";
import {
  api,
  csvEventHash,
  DataImportStatus,
  importCsv,
  PublishStatus,
} from "./helpers";

const FULL_ADDRESS = {
  street1: "Parkweg",
  houseNumber: "7",
  postCode: "10115",
  city: "Berlin",
};

describe("CSV import: re-import keeps the fields it does not write", () => {
  it("an update keeps ticket fee, hero image, primary terms, full address, directions, own place, status and owner (EP-08)", async () => {
    const base = getBaseline();
    const [konzert] = base.eventType.terms;
    const f = getFactories();
    const ev = await f.event({
      title: { de: "Fremder Titel", en: "Foreign Title" },
      ownerId: base.users.administrator.id,
      status: PublishStatus.PUBLISHED,
      heroImage: true,
      termIds: [konzert.id],
      primaryTermIds: [konzert.id],
      importedEventHash: csvEventHash("csv-shared-1"),
      meta: { eventId: "csv-shared-1", eventLocationId: "" },
    });
    const placeTaxonomy = await f.taxonomy({
      name: "Institution",
      modules: ["event"],
      terms: ["Museum"],
    });
    const placeTermId = placeTaxonomy.terms[0].id;
    await testDb().event.update({
      where: { id: ev.id },
      data: {
        ticketFee: "9 EUR",
        fullAddress: FULL_ADDRESS,
        directions: "Vom Tor links, dann die Treppe hinauf",
        hasOwnPlace: true,
        lat: 52.52,
        lng: 13.405,
        placeTerms: { connect: [{ id: placeTermId }] },
      },
    });
    const before = await testDb().event.findUnique({ where: { id: ev.id } });
    expect(before?.heroImageId).not.toBeNull();

    const editor = await (await api()).loginAs("editor");
    const result = await importCsv({
      csv: "events-existing-id.csv",
      as: editor,
    });
    expect(result.status).toBe(DataImportStatus.PROCESSED);

    const after = await testDb().event.findUnique({
      where: { id: ev.id },
      include: { primaryTerms: true, placeTerms: true },
    });
    expect(after?.title_en).toBe("Title from CSV");
    expect(after?.ticketFee).toBe("9 EUR");
    expect(after?.heroImageId).toBe(before?.heroImageId);
    expect(after?.fullAddress).toEqual(FULL_ADDRESS);
    expect(after?.directions).toBe("Vom Tor links, dann die Treppe hinauf");
    expect(after?.primaryTerms.map((t) => t.id)).toEqual([konzert.id]);
    expect(after?.hasOwnPlace).toBe(true);
    expect(after?.lat).toBe(52.52);
    expect(after?.lng).toBe(13.405);
    expect(after?.placeTerms.map((t) => t.id)).toEqual([placeTermId]);
    expect(after?.status).toBe(PublishStatus.PUBLISHED);
    expect(after?.ownerId).toBe(base.users.administrator.id);
  });
});
