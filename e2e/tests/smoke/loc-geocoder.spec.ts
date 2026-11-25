/**
 * Locations round WP0 e2e smoke: the stack's geocoder stubs and the location job scripts.
 * - An editor opens Locations from the sidebar and the address search on the update form is
 *   answered by the stack's Nominatim stub (the stub records the query; nothing leaves loopback).
 * - The location export and import jobs run through support/jobs.ts; the import geocodes
 *   against the HERE stub, never the real service.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { dataImportHeadersLocation } from "@culturemap/core";
import { test, expect } from "../../support/network";
import { resetAndSeed, e2eDb } from "../../support/db";
import { loginAs } from "../../support/auth";
import {
  runJob,
  runLocationExportJob,
  runLocationImportJob,
} from "../../support/jobs";
import {
  e2eGeocoder,
  featureCollection,
  readGeocoderState,
  resetGeocoderStubs,
} from "../../support/geocoder";
import { CWD_DIR } from "../../paths";
import {
  DataExportStatus,
  DataImportStatus,
  type Factories,
} from "../../../packages/api/test/support/factories";
import type { Baseline } from "../../../packages/api/test/support/baseline";
import { mapLocationTaxonomies } from "../locations/helpers";

test.describe("Locations WP0 smoke", () => {
  let f: Factories;
  let base: Baseline;
  test.beforeEach(async () => {
    ({ f, base } = await resetAndSeed());
    await resetGeocoderStubs();
  });

  test("editor opens Locations; the address search is answered by the Nominatim stub", async ({
    page,
    network,
  }) => {
    const loc = await f.location({
      title: "Smoke Location E2E",
      heroImage: true,
    });
    await e2eGeocoder("nominatim").respondWith({
      body: featureCollection([
        { lat: 52.5163, lng: 13.3777, title: "Pariser Platz 1, Berlin" },
      ]),
    });

    await loginAs(page, "editor");
    await page.getByRole("link", { name: "Locations" }).first().click();
    await expect(page).toHaveURL(/\/locations$/);
    await page
      .getByRole("row", { name: /Smoke Location E2E/ })
      .getByRole("link", { name: "Edit location" })
      .click();
    await expect(page).toHaveURL(new RegExp(`/locations/update/${loc.id}$`));

    await page
      .getByRole("combobox", { name: "Search", exact: true })
      .fill("Paris");
    await page.getByRole("option", { name: "Pariser Platz 1, Berlin" }).click();
    await expect(
      page.getByRole("spinbutton", { name: "Latitude" })
    ).toHaveValue(/^52\.5163/);
    await expect(
      page.getByRole("spinbutton", { name: "Longitude" })
    ).toHaveValue(/^13\.3777/);

    const requests = await e2eGeocoder("nominatim").requests();
    expect(requests.length).toBeGreaterThanOrEqual(1);
    expect(requests.map((r) => r.query.q)).toContain("Paris berlin germany");
    expect(network.blocked).toEqual([]);
  });

  test("the location jobs run against the e2e DB and the import geocodes through the HERE stub", async () => {
    // a configured install maps the location taxonomies the export and the import read
    await mapLocationTaxonomies(f, base);

    // export
    await f.location({ title: "Export Location" });
    const exp = await f.dataExport({
      type: "location",
      status: DataExportStatus.PROCESS,
      meta: {},
    });
    await runLocationExportJob(exp.id);
    expect(
      (await e2eDb().dataExport.findUnique({ where: { id: exp.id } }))?.status
    ).toBe(DataExportStatus.PROCESSED);

    // import: one row with the minimum column count, geocoded by the HERE stub (both provider keys point at it)
    const keys = [
      "title-de",
      "title-en",
      "description-de",
      "street1",
      "houseNumber",
      "postCode",
      "city",
    ];
    const dir = resolve(CWD_DIR, "csv", "loc-smoke");
    mkdirSync(dir, { recursive: true });
    const path = resolve(dir, `import-${Date.now()}.csv`);
    writeFileSync(
      path,
      [
        ["###", ...keys.map((k) => dataImportHeadersLocation[k].en)].join(";"),
        [
          "1",
          "Haus Import",
          "House Import",
          "Beschreibung",
          "Unter den Linden",
          "1",
          "10117",
          "Berlin",
        ].join(";"),
      ].join("\n") + "\n"
    );
    const file = await f.file({ path });
    const imp = await f.dataImport({
      type: "location",
      status: DataImportStatus.PROCESS,
      fileId: file.id,
      mapping: keys.map((k) => ({
        header: dataImportHeadersLocation[k].en,
        headerKey: k,
        row: "",
        match: k,
      })),
    });
    await runLocationImportJob(imp.id);

    const here = await e2eGeocoder("here").requests();
    expect(here.length).toBeGreaterThanOrEqual(1);
    expect(here[0].path).toMatch(/^\/geocode\?.*Unter/);
    expect(
      await e2eDb().location.findFirst({ where: { title_de: "Haus Import" } })
    ).toMatchObject({ lat: 52.52, lng: 13.405 });
    expect(await e2eGeocoder("nominatim").requests()).toEqual([]);
    expect(readGeocoderState().here).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/$/);

    // the wrapper keeps the script's exit code
    const r = await runJob("processLocationDataImportFile", []);
    expect(r.code).toBe(1);
    expect(`${r.stdout}${r.stderr}`).toContain("--importId");
  });
});
