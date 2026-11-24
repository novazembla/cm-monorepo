/**
 * Location CSV import script: the import's status while rows are processed, and a
 * refused run (Appendix C of the locations plan; same checks as for the event import).
 *
 * Mid-run state: the HERE stub holds the geocoding request of row 2, so row 1 is done and
 * the run waits inside row 2 for as long as the test keeps the hold.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { dataImportDeleteMutationGQL } from "@culturemap/core";
import { getBaseline, testDb } from "../../support/db";
import type { GeocoderStub } from "../../support/geocoder";
import {
  api,
  DataImportStatus,
  hereStub,
  importRow,
  prepareImport,
  runImport,
  runImportSettled,
  seedImport,
  seedLocationTaxonomies,
} from "./helpers";

let here: GeocoderStub;

beforeEach(async () => {
  here = await hereStub();
  await seedLocationTaxonomies();
});

describe("location CSV import: status during a run", () => {
  it("[BUG] KB-806 while a later row is being geocoded the import is PROCESSING and dataImportDelete is refused (L-CSV14)", async () => {
    const a = await api();
    const editor = await a.loginAs("editor");
    const { importId } = await prepareImport({
      csv: "locations-en-basic.csv",
      as: editor,
    });

    const row1 = here.hold();
    const row2 = here.hold();
    const run = runImport(importId).catch(() => undefined);
    try {
      await row1.reached;
      row1.release();
      await row2.reached;
      if ((await testDb().location.count()) !== 1)
        throw new Error("setup: row 1 is not done while row 2 is held");

      const statusMidRun = (await importRow(importId))?.status;
      const del = await a.gql(
        dataImportDeleteMutationGQL,
        { id: importId, type: "location" },
        { as: editor }
      );

      expect({
        statusMidRun,
        deleteSucceeded: del.data?.dataImportDelete?.result === true,
        importStillThere: (await importRow(importId)) !== null,
      }).toEqual({
        statusMidRun: DataImportStatus.PROCESSING,
        deleteSucceeded: false,
        importStillThere: true,
      });
    } finally {
      row1.release();
      row2.release();
      await run;
    }
  }, 30_000);
});

describe("location CSV import: a refused run", () => {
  it("[BUG] KB-807 a run refused because the import is not in PROCESS leaves its log, warnings and errors untouched (L-CSV15)", async () => {
    const base = getBaseline();
    const { importId } = await seedImport({
      csv: "locations-en-basic.csv",
      ownerId: base.users.editor.id,
      status: DataImportStatus.PROCESSED,
    });
    await testDb().dataImport.update({
      where: { id: importId },
      data: {
        log: ["Import done: processed 3 rows"],
        warnings: ["an earlier warning"],
        errors: [],
      },
    });

    const res = await runImportSettled(importId);
    if (res.ok) throw new Error("setup: the run was not refused");

    const after = await importRow(importId);
    expect({
      log: after?.log,
      warnings: after?.warnings,
      errors: after?.errors,
    }).toEqual({
      log: ["Import done: processed 3 rows"],
      warnings: ["an earlier warning"],
      errors: [],
    });
  });
});
