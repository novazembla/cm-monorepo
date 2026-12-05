/**
 * Location CSV import script: re-import of an existing location (matched by both titles)
 * and the import owner's rights (Appendix C of the locations plan; the owner's rules for
 * the event import applied to locations, and the import's empty-cell rule). The slugs, the
 * status and the terms of an existing location are pinned in `import-export-r2/reimport.test.ts`.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { getBaseline, getFactories, testDb } from "../../support/db";
import {
  api,
  DataImportStatus,
  hereStub,
  importCsv,
  importRow,
  locationByTitle,
  PublishStatus,
  runImportSettled,
  seedImport,
  seedLocationTaxonomies,
} from "./helpers";
import { expectFound } from "../../support/graphql-result";

beforeEach(async () => {
  await hereStub();
  await seedLocationTaxonomies();
});

/** First import of "Kunsthalle Mitte" by the editor. */
async function firstImport() {
  const editor = await (await api()).loginAs("editor");
  const first = await importCsv({
    csv: "locations-reimport-1.csv",
    as: editor,
  });
  if (first.status !== DataImportStatus.PROCESSED)
    throw new Error(`setup: first import ended ${first.status}`);
  const loc = await locationByTitle("Kunsthalle Mitte");
  if (!loc) throw new Error("setup: first import created no location");
  return { editor, loc };
}

/** A location of another owner whose titles and address match `locations-existing.csv`. */
async function foreignLocation(ownerId: number) {
  const { id } = await getFactories().location({
    title: "Fremdes Haus",
    slug: { de: "fremdes-haus", en: "fremdes-haus-en" },
    description: {
      de: "<p>Alte Beschreibung.</p>",
      en: "<p>Old description.</p>",
    },
    status: PublishStatus.PUBLISHED,
    ownerId,
    address: {
      co: "",
      street1: "Invalidenstraße",
      street2: "",
      houseNumber: "60",
      postCode: "10115",
      city: "Berlin",
    },
    contactInfo: { email1: "", email2: "", phone1: "", phone2: "" },
    socialMedia: {
      facebook: "",
      bluesky: "",
      instagram: "",
      youtube: "",
      website: "",
    },
  });
  return id;
}

const snapshot = async (id: number) => {
  const l = await testDb().location.findUnique({ where: { id } });
  if (!l) throw new Error(`setup: location ${id} vanished`);
  return {
    title_de: l.title_de,
    title_en: l.title_en,
    slug_de: l.slug_de,
    slug_en: l.slug_en,
    status: l.status,
    ownerId: l.ownerId,
    description_de: l.description_de,
    description_en: l.description_en,
  };
};

describe("location CSV import: re-import of an existing location", () => {
  it("a re-import with an empty cell keeps the stored value of that column (L-CSV10)", async () => {
    const { editor, loc } = await firstImport();
    if (
      (loc.contactInfo as { phone1?: unknown } | null)?.phone1 !==
        "030 2222222" ||
      loc.description_en !== "<p>First description.</p>"
    )
      throw new Error(
        "setup: first import did not store phone and description"
      );

    const second = await importCsv({
      csv: "locations-reimport-empty-cells.csv",
      as: editor,
    });

    expect(second.status).toBe(DataImportStatus.PROCESSED);
    const after = expectFound(
      await locationByTitle("Kunsthalle Mitte"),
      "after"
    );
    expect({
      id: after.id,
      phone1: (after.contactInfo as { phone1?: unknown } | null)?.phone1,
      description_en: after.description_en,
    }).toEqual({
      id: loc.id,
      phone1: "030 2222222",
      description_en: "<p>First description.</p>",
    });
  });
});

describe("location CSV import: the import owner's rights", () => {
  it("a contributor's import does not change another owner's PUBLISHED location with the same titles and ends in ERROR (L-CSV17)", async () => {
    const base = getBaseline();
    const id = await foreignLocation(base.users.editor.id);
    const before = await snapshot(id);
    const { importId } = await seedImport({
      csv: "locations-existing.csv",
      ownerId: base.users.contributor.id,
    });

    await runImportSettled(importId);

    expect({
      location: await snapshot(id),
      locationCount: await testDb().location.count(),
      importStatus: (await importRow(importId))?.status,
    }).toEqual({
      location: before,
      locationCount: 1,
      importStatus: DataImportStatus.ERROR,
    });
  });

  it("a contributor's import over the contributor's own location with the same titles changes nothing and ends in ERROR (imports are for editors)", async () => {
    const base = getBaseline();
    const id = await foreignLocation(base.users.contributor.id);
    const before = await snapshot(id);
    const { importId } = await seedImport({
      csv: "locations-existing.csv",
      ownerId: base.users.contributor.id,
    });

    await runImportSettled(importId);

    expect({
      location: await snapshot(id),
      locationCount: await testDb().location.count(),
      importStatus: (await importRow(importId))?.status,
    }).toEqual({
      location: before,
      locationCount: 1,
      importStatus: DataImportStatus.ERROR,
    });
  });

  it("a contributor's import of new titles creates no location and ends in ERROR (imports are for editors)", async () => {
    const base = getBaseline();
    const { importId } = await seedImport({
      csv: "locations-reimport-1.csv",
      ownerId: base.users.contributor.id,
    });

    await runImportSettled(importId);

    expect({
      locationCount: await testDb().location.count(),
      importStatus: (await importRow(importId))?.status,
    }).toEqual({ locationCount: 0, importStatus: DataImportStatus.ERROR });
  });

  it("an editor's import updates another owner's location with the same titles and keeps its owner (L-CSV18)", async () => {
    const base = getBaseline();
    const id = await foreignLocation(base.users.administrator.id);
    const editor = await (await api()).loginAs("editor");

    const result = await importCsv({
      csv: "locations-existing.csv",
      as: editor,
    });

    expect(result.status).toBe(DataImportStatus.PROCESSED);
    const locations = await testDb().location.findMany();
    expect(locations.map((l) => l.id)).toEqual([id]);
    expect({
      description_en: locations[0].description_en,
      ownerId: locations[0].ownerId,
    }).toEqual({
      description_en: "<p>Description from the CSV.</p>",
      ownerId: base.users.administrator.id,
    });
  });
});
