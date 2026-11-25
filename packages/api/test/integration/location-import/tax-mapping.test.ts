/**
 * Location CSV import script: the `taxMapping` setting (which taxonomies hold the type,
 * audience and agency-type terms). A missing or invalid mapping is a configuration error:
 * the import fails once, up front, with one clear message, and writes nothing (pinned in
 * `jobs/job-run.test.ts`); this file adds the re-import.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { getBaseline, getFactories } from "../../support/db";
import {
  api,
  DataImportStatus,
  hereStub,
  importCsv,
  locationByTitle,
  prepareImport,
  readImport,
  runImportSettled,
  seedLocationTaxonomies,
} from "./helpers";

/** `taxMapping` as after a settings reset of the location keys: only the event-type mapping is left. */
const onlyEventTypeMapping = () =>
  getFactories().setting({
    key: "taxMapping",
    json: { eventType: String(getBaseline().eventType.taxonomyId) },
  });

const sortedIds = (rows: { id: number }[]) =>
  rows.map((r) => r.id).sort((a, b) => a - b);

beforeEach(async () => {
  await hereStub();
});

describe("location CSV import: taxMapping", () => {
  it("KB-9306 a re-import without the location taxonomy mapping fails and leaves the existing location's terms in place", async () => {
    const terms = await seedLocationTaxonomies();
    const editor = await (await api()).loginAs("editor");
    const first = await importCsv({
      csv: "locations-reimport-1.csv",
      as: editor,
    });
    const before = await locationByTitle("Kunsthalle Mitte");
    const expected = [
      terms.agency["Öffentlich"],
      terms.type.Museum,
      terms.audience.Kinder,
    ].sort((a, b) => a - b);
    if (
      first.status !== DataImportStatus.PROCESSED ||
      !before ||
      JSON.stringify(sortedIds(before.terms)) !== JSON.stringify(expected)
    )
      throw new Error(
        `setup: first import ${first.status}, terms ${JSON.stringify(
          before && sortedIds(before.terms)
        )}`
      );
    await onlyEventTypeMapping();

    const { importId } = await prepareImport({
      csv: "locations-reimport-1.csv",
      as: editor,
    });
    await runImportSettled(importId);

    const after = await locationByTitle("Kunsthalle Mitte");
    expect({
      status: (await readImport(importId, editor)).status,
      terms: sortedIds(after?.terms ?? []),
      primaryTerms: sortedIds(after?.primaryTerms ?? []),
    }).toEqual({
      status: DataImportStatus.ERROR,
      terms: expected,
      primaryTerms: [terms.type.Museum],
    });
  });
});
