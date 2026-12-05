/**
 * Locations CSV import mapping (modules/Locations/ImportUpdate.tsx), export detail
 * (modules/Locations/Export.tsx) and exports list (modules/Locations/DataExports.tsx).
 *
 * The CSV upload itself (REST POST /import) is not driven here: there is no helper for REST
 * traffic in browser tests. The import tests start from a saved import (file and mapping
 * stored), i.e. the state after the upload and a page (re)load.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import {
  DataExportStatus,
  DataImportStatus,
  FileStatus,
} from "@culturemap/core";
import { LocationsImportUpdate } from "~/modules/Locations/ImportUpdate";
import { LocationsExport } from "~/modules/Locations/Export";
import { LocationsDataExports } from "~/modules/Locations/DataExports";
import { renderWithProviders } from "../../support/render";
import { BUG_ASSERT, reserveHeaderSpace } from "./helpers";
import { sentVariables } from "../../support/sent";

beforeEach(reserveHeaderSpace);

const col = (header: string, row: string, match: string) => ({
  header,
  row,
  match,
});

const PARTIAL_MAPPING = [
  col("Name", "Haus am See", "title-de"),
  col("Strasse", "Unter den Linden", "street1"),
];
const FULL_MAPPING = [
  col("Name", "Haus am See", "title-de"),
  col("Beschreibung", "Ein Haus", "description-de"),
  col("Art", "Museum", "tax-type-1"),
  col("Strasse", "Unter den Linden", "street1"),
  col("Nr", "1", "houseNumber"),
  col("PLZ", "10117", "postCode"),
  col("Ort", "Berlin", "city"),
];

const importRead = (mapping: unknown[], status: DataImportStatus) => ({
  data: {
    dataImportRead: {
      id: 7,
      title: "Orte Mai",
      log: [],
      errors: [],
      warnings: [],
      status,
      mapping,
      file: {
        id: 31,
        status: FileStatus.UPLOADED,
        meta: {
          originalFileName: "orte.csv",
          originalFileUrl: "http://127.0.0.1:9/f/orte.csv",
        },
      },
      createdAt: "2030-01-01T00:00:00.000Z",
      updatedAt: "2030-01-01T00:00:00.000Z",
    },
  },
});

const renderImport = (mapping: unknown[], status = DataImportStatus.ASSIGN) =>
  renderWithProviders(<LocationsImportUpdate />, {
    route: "/locations/import/7",
    path: "/locations/import/:id",
    user: "editor",
    handlers: {
      dataImportRead: importRead(mapping, status),
      dataImportUpdate: (v) => ({
        data: {
          dataImportUpdate: {
            id: v.id,
            title: sentVariables(v).data.title,
            log: [],
            errors: [],
            mapping: sentVariables(v).data.mapping,
            status: sentVariables(v).data.status,
          },
        },
      }),
    },
  });

const scheduleButton = () =>
  page.getByRole("button", { name: "Schedule import" });
const mappingHeading = () =>
  page.getByText("CSV column(s) to database columns mapping");

describe("Locations import mapping (ImportUpdate)", () => {
  it("with required column groups unmapped, Schedule import is disabled (L-UI27)", async () => {
    const r = renderImport(PARTIAL_MAPPING);
    await expect.element(mappingHeading()).toBeVisible();
    expect(r.apollo.lastCall("dataImportRead")?.variables).toEqual({
      id: 7,
      type: "location",
    });

    await expect.element(scheduleButton()).toBeDisabled();
    await expect
      .element(page.getByRole("button", { name: "Update" }))
      .toBeEnabled();
  });

  it("a saved location import lists the unassigned required columns after loading (L-UI27)", async () => {
    renderImport(PARTIAL_MAPPING);
    await expect.element(mappingHeading()).toBeVisible();
    await expect.element(scheduleButton()).toBeDisabled();

    const alert = page.getByText(
      /The following required columns are not assigned/
    );
    await expect.element(alert, BUG_ASSERT).toBeVisible();
    await expect
      .element(alert)
      .toMatchTextContent(
        /Description \(DE\).*Type \(primary\).*House number.*Post code.*City/
      );
  });

  it("with all columns mapped, Schedule import is enabled and sends status PROCESS (L-UI28)", async () => {
    const r = renderImport(FULL_MAPPING);
    await expect.element(mappingHeading()).toBeVisible();
    await expect.element(scheduleButton()).toBeEnabled();

    await scheduleButton().click();
    await expect
      .poll(() => r.apollo.lastCall("dataImportUpdate")?.variables)
      .toEqual({
        id: 7,
        data: {
          title: "Orte Mai",
          type: "location",
          status: DataImportStatus.PROCESS,
          mapping: FULL_MAPPING,
        },
      });
  });

  it("a retired Twitter column shows as ignored and fixed, and Schedule import stays enabled and sends it unchanged", async () => {
    const mapping = [
      ...FULL_MAPPING,
      col("Twitter", "https://twitter.com/haus", "ignore-1"),
    ];
    const r = renderImport(mapping);
    await expect.element(mappingHeading()).toBeVisible();

    const ignored = page.getByRole("combobox", { name: "CSV 8" });
    await expect.element(ignored).toBeDisabled();
    await expect
      .element(ignored)
      .toHaveValue("Ignored (column no longer used)");
    await expect.element(scheduleButton()).toBeEnabled();

    await scheduleButton().click();
    await expect
      .poll(() => r.apollo.lastCall("dataImportUpdate")?.variables)
      .toEqual({
        id: 7,
        data: {
          title: "Orte Mai",
          type: "location",
          status: DataImportStatus.PROCESS,
          mapping,
        },
      });
  });

  it("opening a scheduled location import again shows the 'being processed' message (L-UI29)", async () => {
    renderImport(FULL_MAPPING, DataImportStatus.PROCESS);
    await expect.element(mappingHeading()).toBeVisible();
    await expect.element(scheduleButton()).toBeDisabled();

    await expect
      .element(
        page.getByText("Your import is being processed on the server."),
        BUG_ASSERT
      )
      .toBeVisible();
  });
});

const exportRead = (status: DataExportStatus, file: unknown) => ({
  data: {
    dataExportRead: {
      id: 9,
      title: "Orte export",
      type: "location",
      lang: "en",
      log: [],
      errors: [],
      status,
      meta: {},
      file,
      createdAt: "2030-01-01T00:00:00.000Z",
      updatedAt: "2030-01-01T00:00:00.000Z",
    },
  },
});

const renderExport = (status: DataExportStatus, file: unknown = null) =>
  renderWithProviders(<LocationsExport />, {
    route: "/locations/export/9",
    path: "/locations/export/:id",
    user: "editor",
    handlers: { dataExportRead: exportRead(status, file) },
  });

const EXPORT_FILE = {
  id: 44,
  status: FileStatus.UPLOADED,
  meta: {
    originalFileName: "orte-export.xlsx",
    originalFileUrl: "http://127.0.0.1:9/exports/abc.xlsx",
  },
};

describe("Locations export detail (Export)", () => {
  it("PROCESS shows the 'being processed' notice and no download (L-UI30)", async () => {
    const r = renderExport(DataExportStatus.PROCESS);
    await expect
      .element(page.getByText("Your export is being processed on the server."))
      .toBeVisible();
    expect(r.apollo.lastCall("dataExportRead")?.variables).toEqual({
      id: 9,
      type: "location",
    });
    await expect
      .element(page.getByText(/Export Name\s*:\s*Orte export/))
      .toBeVisible();
    await expect
      .element(page.getByRole("link", { name: "download" }))
      .not.toBeInTheDocument();
  });

  it("PROCESSED with a file shows the processed notice and a download link (L-UI30)", async () => {
    renderExport(DataExportStatus.PROCESSED, EXPORT_FILE);
    await expect
      .element(page.getByText("Your export has been processed."))
      .toBeVisible();
    await expect.element(page.getByText("orte-export.xlsx")).toBeVisible();
    await expect
      .element(page.getByRole("link", { name: "download" }))
      .toHaveAttribute("href", "http://127.0.0.1:9/exports/abc.xlsx");
    await expect
      .element(page.getByText("Your export is being processed on the server."))
      .not.toBeInTheDocument();
  });

  it("PROCESSED without a file says that no locations matched and no file was created (L-UI31)", async () => {
    renderExport(DataExportStatus.PROCESSED, null);
    await expect
      .element(page.getByText(/Export Name\s*:\s*Orte export/))
      .toBeVisible();
    await expect
      .element(page.getByRole("link", { name: "download" }))
      .not.toBeInTheDocument();

    // wording not fixed (owner answer for the events export): match "0 locations" or "no file"
    await expect
      .element(page.getByText(/0 locations|no file/i), BUG_ASSERT)
      .toBeVisible();
  });
});

const CONTRIBUTOR_ID = 3;
const renderOwnExport = () =>
  renderWithProviders(<LocationsDataExports />, {
    route: "/locations/exports",
    path: "/locations/exports",
    user: "contributor",
    handlers: {
      dataExports: {
        data: {
          dataExports: {
            dataExports: [
              {
                id: 5,
                ownerId: CONTRIBUTOR_ID,
                title: "Meine Orte",
                status: DataExportStatus.PROCESSED,
                updatedAt: "2030-01-01T10:00:00.000Z",
              },
            ],
            totalCount: 1,
          },
        },
      },
    },
  });

describe("Locations exports list (DataExports), a contributor's own export", () => {
  it("a contributor can delete their own export on the locations exports list (L-UI32)", async () => {
    const r = renderOwnExport();
    const row = page.getByRole("row", { name: /Meine Orte/ });
    await expect
      .element(row.getByText("Processed", { exact: true }))
      .toBeVisible();
    expect(r.apollo.lastCall("dataExports")?.variables).toMatchObject({
      where: { type: "location" },
    });

    await expect
      .element(row.getByRole("button", { name: "Delete export" }))
      .toBeEnabled();
  });

  it('"View export" on a contributor\'s own location export is disabled and is not a link (L-UI32)', async () => {
    renderOwnExport();
    const row = page.getByRole("row", { name: /Meine Orte/ });
    await expect
      .element(row.getByText("Processed", { exact: true }))
      .toBeVisible();

    // owner: the action looks disabled and does not navigate (it is not an active router link)
    const view = row.getByLabelText("View export");
    await expect.element(view).toHaveAttribute("disabled");
    await expect.element(view, BUG_ASSERT).not.toHaveAttribute("href");
  });
});
