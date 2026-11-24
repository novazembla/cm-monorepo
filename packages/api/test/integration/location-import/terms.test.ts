/**
 * Location CSV import script: term names (Appendix C of the locations plan; the event
 * import's warning-status rule applied to terms).
 */
import { beforeEach, describe, expect, it } from "vitest";
import {
  api,
  DataImportStatus,
  hereStub,
  importCsv,
  locationByTitle,
  PublishStatus,
  seedLocationTaxonomies,
} from "./helpers";

let terms: Awaited<ReturnType<typeof seedLocationTaxonomies>>;

beforeEach(async () => {
  await hereStub();
  terms = await seedLocationTaxonomies();
});

const sortedIds = (rows: { id: number }[]) =>
  rows.map((r) => r.id).sort((a, b) => a - b);

describe("location CSV import: term names", () => {
  it("[BUG] KB-811 English term names link the matching terms and the primary term (L-CSV13)", async () => {
    const editor = await (await api()).loginAs("editor");

    const result = await importCsv({
      csv: "locations-english-terms.csv",
      as: editor,
    });

    expect(result.status).toBe(DataImportStatus.PROCESSED);
    const loc = await locationByTitle("Englische Begriffe");
    if (!loc) throw new Error("setup: the row created no location");
    expect({
      terms: sortedIds(loc.terms),
      primaryTerms: sortedIds(loc.primaryTerms),
    }).toEqual({
      terms: [
        terms.agency["Öffentlich"],
        terms.type["Galerie"],
        terms.audience["Kinder"],
      ].sort((a, b) => a - b),
      primaryTerms: [terms.type["Galerie"]],
    });
  });

  it("[BUG] KB-9303 an unknown term name marks the location IMPORTEDWARNINGS (L-CSV19)", async () => {
    const editor = await (await api()).loginAs("editor");

    const result = await importCsv({
      csv: "locations-unknown-term.csv",
      as: editor,
    });

    if (
      !result.warnings.includes(
        'Unknown term: "Senioren" in row #1 column "Audience (1)"'
      )
    )
      throw new Error(
        `setup: expected the unknown-term warning, got ${JSON.stringify(result.warnings)}`
      );
    const loc = await locationByTitle("Unbekannter Begriff");
    if (!loc) throw new Error("setup: the row created no location");
    expect(loc.status).toBe(PublishStatus.IMPORTEDWARNINGS);
  });
});
