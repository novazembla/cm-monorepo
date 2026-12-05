/**
 * Round two – location export (processLocationDataExportFile run()): the target-audience
 * columns. The location import reads "Audience (1)" … "Audience (8)"
 * (dataImportHeadersLocation, tax-audience-1…8); an export / re-import round trip only
 * keeps a location's audiences when the export writes the same columns.
 */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { dataImportHeadersLocation } from "@culturemap/core";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { runScript } from "../../support/scripts";
import { readXlsx } from "../../support/xlsx";
import { clearExportsDir } from "../xlsx-export/helpers";
import { DataExportStatus } from "./helpers";

const AUDIENCE_KEYS = Array.from(
  { length: 8 },
  (_, i) => `tax-audience-${i + 1}`
);

describe("location export: target-audience columns", () => {
  beforeEach(() => clearExportsDir());
  afterAll(() => clearExportsDir());

  it("KB-406 the location export writes the audience columns 1–8 the location import reads, with all of a location's audiences", async () => {
    const f = getFactories();
    const names = [
      "Kinder",
      "Jugendliche",
      "Familien",
      "Senioren",
      "Studierende",
      "Schulklassen",
    ];
    const audience = await f.taxonomy({
      name: "Angebote für",
      nameEn: "Audience",
      modules: ["location"],
      terms: names,
    });
    const type = await f.taxonomy({
      name: "Einrichtungsart",
      nameEn: "Type of institution",
      modules: ["location"],
      terms: ["Museum"],
    });
    const agency = await f.taxonomy({
      name: "Trägerschaft",
      nameEn: "Type of agency",
      modules: ["location"],
      terms: ["Öffentlich"],
    });
    const mapping = await testDb().setting.findFirst({
      where: { key: "taxMapping" },
    });
    if (!mapping) throw new Error("setup: baseline has no taxMapping setting");
    await testDb().setting.update({
      where: { id: mapping.id },
      data: {
        value: {
          json: {
            ...(mapping.value as { json: object }).json,
            targetAudience: String(audience.id),
            typeOfInstitution: String(type.id),
            typeOfOrganisation: String(agency.id),
          },
        },
      },
    });
    const loc = await f.location({ title: "Kulturhaus" });
    await testDb().location.update({
      where: { id: loc.id },
      data: { terms: { connect: audience.terms.map((t) => ({ id: t.id })) } },
    });
    const exp = await f.dataExport({
      type: "location",
      status: DataExportStatus.PROCESS,
      ownerId: getBaseline().users.editor.id,
      meta: {},
    });

    await runScript("processLocationDataExportFile", [`--exportId=${exp.id}`]);

    const row = await testDb().dataExport.findUnique({
      where: { id: exp.id },
      include: { file: true },
    });
    const path = (row?.file?.meta as { originalFilePath?: string } | null)
      ?.originalFilePath;
    if (!path)
      throw new Error(
        `setup: location export wrote no file (status ${row?.status}, errors ${JSON.stringify(row?.errors)})`
      );
    const sheet = (await readXlsx(path)).sheet("Export");
    const header = sheet.header.map((h) => String(h ?? ""));
    const expectedHeaders = AUDIENCE_KEYS.map(
      (k) => dataImportHeadersLocation[k].en
    );
    const audienceCols = expectedHeaders.map((h) => header.indexOf(h));
    const exportRow = sheet.data.find((r) => Number(r[0]) === loc.id);
    const exportedAudiences = audienceCols
      .filter((i) => i >= 0)
      .map((i) => String(exportRow?.[i] ?? ""))
      .filter((v) => v !== "");

    expect({
      headers: expectedHeaders.filter((_h, i) => audienceCols[i] >= 0),
      audiences: [...exportedAudiences].sort(),
    }).toEqual({ headers: expectedHeaders, audiences: [...names].sort() });
  });
});
