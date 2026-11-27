/**
 * Location CSV import: a "Twitter" column of an earlier export is ignored, a stored `twitter`
 * value of a location survives an import, and the new "Bluesky" column is read.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { testDb } from "../../support/db";
import {
  api,
  DataImportStatus,
  hereStub,
  importCsv,
  locationByTitle,
  prepareImport,
  readImport,
  runImport,
  seedLocationTaxonomies,
} from "./helpers";

beforeEach(async () => {
  await hereStub();
  await seedLocationTaxonomies();
});

describe("location CSV import: the retired Twitter column", () => {
  it("a file with a Twitter column keys it ignore-<n> without a warning, imports it and stores no twitter value", async () => {
    const editor = await (await api()).loginAs("editor");

    const prepared = await prepareImport({
      csv: "locations-twitter-column.csv",
      as: editor,
    });
    const afterUpload = await readImport(prepared.importId, editor);
    expect(afterUpload.warnings).toEqual([]);
    expect(
      prepared.mapping.filter((m) => /^(ignore|unknown)-/.test(m.headerKey))
    ).toEqual([
      {
        header: "Twitter",
        headerKey: "ignore-1",
        row: "https://twitter.com/alter_export",
        match: "ignore-1",
      },
    ]);
    expect(prepared.mapping.find((m) => m.header === "Bluesky")).toMatchObject({
      headerKey: "bluesky",
      match: "bluesky",
    });

    await runImport(prepared.importId);

    const done = await readImport(prepared.importId, editor);
    expect(done.status).toBe(DataImportStatus.PROCESSED);
    expect(done.errors).toEqual([]);
    expect(done.warnings).toEqual([]);
    const location = await locationByTitle("Alter Export");
    expect(location?.socialMedia).toEqual({
      facebook: "",
      bluesky: "https://bsky.app/profile/alter-export.bsky.social",
      instagram: "",
      youtube: "",
      website: "",
    });
    expect(JSON.stringify(location)).not.toContain("twitter");
  });

  it("a re-import keeps a stored twitter value and does not take one from the Twitter column", async () => {
    const editor = await (await api()).loginAs("editor");
    const first = await importCsv({
      csv: "locations-reimport-1.csv",
      as: editor,
    });
    if (first.status !== DataImportStatus.PROCESSED)
      throw new Error(`setup: first import ended ${first.status}`);
    const loc = await locationByTitle("Kunsthalle Mitte");
    if (!loc) throw new Error("setup: first import created no location");
    await testDb().location.update({
      where: { id: loc.id },
      data: {
        socialMedia: {
          ...(loc.socialMedia as object),
          twitter: "https://twitter.com/gespeichert",
        },
      },
    });

    const second = await importCsv({
      csv: "locations-reimport-twitter-column.csv",
      as: editor,
    });

    expect(second.status).toBe(DataImportStatus.PROCESSED);
    expect(second.warnings).toEqual([]);
    const after = await locationByTitle("Kunsthalle Mitte");
    expect({ id: after?.id, socialMedia: after?.socialMedia }).toEqual({
      id: loc.id,
      socialMedia: {
        facebook: "",
        bluesky: "https://bsky.app/profile/kunsthalle.bsky.social",
        instagram: "",
        youtube: "",
        website: "",
        twitter: "https://twitter.com/gespeichert",
      },
    });
  });
});
