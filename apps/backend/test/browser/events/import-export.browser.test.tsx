/**
 * WP6 browser: CSV import mapping screen (modules/Events/ImportUpdate.tsx) and export detail
 * (modules/Events/Export.tsx). docs 04 §4.10–4.11.
 * Test plan Appendix F: UI-c27, UI-c28, UI-c29, UI-c31.
 *
 * The CSV upload itself (axios POST /import) is not driven here: these tests start from a saved import
 * (status ASSIGN, file and mapping stored), i.e. the state after the upload and a page (re)load. The upload
 * flow (upload, Update, Schedule import) is in `uploads/csv-upload.browser.test.tsx`; e2e P12 covers the upload.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import {
  DataExportStatus,
  DataImportStatus,
  FileStatus,
} from "@culturemap/core";
import { EventsImportUpdate } from "~/modules/Events/ImportUpdate";
import { EventsExport } from "~/modules/Events/Export";
import { renderWithProviders } from "../../support/render";
import { BUG_ASSERT } from "./fixtures";
import { sentVariables } from "../../support/sent";

// The sticky ModuleSubNav (top: 70px) expects the app header above it; reserve that space so it
// does not cover the first form rows.
beforeEach(() => {
  window.scrollTo(0, 0);
  document.body.style.paddingTop = "80px";
  return () => {
    document.body.style.paddingTop = "";
  };
});

const col = (header: string, row: string, match: string) => ({
  header,
  row,
  match,
});

const PARTIAL_MAPPING = [
  col("Titel", "Jazzabend", "title-de"),
  col("ID", "e-1", "eventId"),
];
const FULL_MAPPING = [
  col("Titel", "Jazzabend", "title-de"),
  col("ID", "e-1", "eventId"),
  col("Beschreibung", "Ein Abend", "description-de"),
  col("Art", "Konzert", "tax-event-type-1"),
  col("Termine", "2030-05-01T10:00", "dates"),
];

const importRead = (mapping: unknown[], status = DataImportStatus.ASSIGN) => ({
  data: {
    dataImportRead: {
      id: 7,
      title: "CSV Mai",
      log: [],
      errors: [],
      warnings: [],
      status,
      mapping,
      file: {
        id: 31,
        status: FileStatus.UPLOADED,
        meta: {
          originalFileName: "mai.csv",
          originalFileUrl: "http://127.0.0.1:9/f/mai.csv",
        },
      },
      createdAt: "2030-01-01T00:00:00.000Z",
      updatedAt: "2030-01-01T00:00:00.000Z",
    },
  },
});

const renderImport = (mapping: unknown[], status = DataImportStatus.ASSIGN) =>
  renderWithProviders(<EventsImportUpdate />, {
    route: "/events/import/7",
    path: "/events/import/:id",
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

describe("Events import mapping (ImportUpdate)", () => {
  it("UI-c27 with required column groups unmapped, Schedule import is disabled", async () => {
    renderImport(PARTIAL_MAPPING);
    await expect.element(mappingHeading()).toBeVisible();
    await expect
      .element(page.getByRole("combobox", { name: "CSV 1" }))
      .toBeVisible();

    await expect.element(scheduleButton()).toBeDisabled();
    await expect
      .element(page.getByRole("button", { name: "Update" }))
      .toBeEnabled();
  });

  // UI-c27 "errors listed": written as a normal test, fails on current code after loading a saved
  // import (form field `file` is reset from `fileId`, which the query does not select) -> [BUG] UI-13.
  it("a saved import lists the unassigned required columns after loading", async () => {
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
        /Description \(DE\).*Event type \(1\).*Dates \(ISO\)/
      );
  });

  it("UI-c28 with all columns mapped, Schedule import is enabled and sends status PROCESS", async () => {
    const r = renderImport(FULL_MAPPING);
    await expect.element(mappingHeading()).toBeVisible();
    await expect.element(scheduleButton()).toBeEnabled();

    await scheduleButton().click();
    await expect
      .poll(() => r.apollo.lastCall("dataImportUpdate")?.variables)
      .toEqual({
        id: 7,
        data: {
          title: "CSV Mai",
          type: "event",
          status: DataImportStatus.PROCESS,
          mapping: FULL_MAPPING,
        },
      });
  });
});

const exportRead = (status: DataExportStatus, file: unknown) => ({
  data: {
    dataExportRead: {
      id: 9,
      title: "Jazz export",
      type: "event",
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
  renderWithProviders(<EventsExport />, {
    route: "/events/export/9",
    path: "/events/export/:id",
    user: "editor",
    handlers: { dataExportRead: exportRead(status, file) },
  });

const EXPORT_FILE = {
  id: 44,
  status: FileStatus.UPLOADED,
  meta: {
    originalFileName: "jazz-export.xlsx",
    originalFileUrl: "http://127.0.0.1:9/exports/abc.xlsx",
  },
};

describe("Events export detail (Export)", () => {
  it("UI-c29 PROCESS shows the 'being processed' notice and no download", async () => {
    const r = renderExport(DataExportStatus.PROCESS);
    await expect
      .element(page.getByText("Your export is being processed on the server."))
      .toBeVisible();
    expect(r.apollo.lastCall("dataExportRead")?.variables).toEqual({
      id: 9,
      type: "event",
    });
    await expect
      .element(page.getByText(/Export Name\s*:\s*Jazz export/))
      .toBeVisible();
    await expect
      .element(page.getByRole("link", { name: "download" }))
      .not.toBeInTheDocument();
  });

  it("UI-c29 PROCESSED with a file shows the processed notice and a download link", async () => {
    renderExport(DataExportStatus.PROCESSED, EXPORT_FILE);
    await expect
      .element(page.getByText("Your export has been processed."))
      .toBeVisible();
    await expect.element(page.getByText("jazz-export.xlsx")).toBeVisible();
    await expect
      .element(page.getByRole("link", { name: "download" }))
      .toHaveAttribute("href", "http://127.0.0.1:9/exports/abc.xlsx");
    await expect
      .element(page.getByText("Your export is being processed on the server."))
      .not.toBeInTheDocument();
  });

  it("PROCESSED without a file says that no events matched and no file was created", async () => {
    renderExport(DataExportStatus.PROCESSED, null);
    await expect
      .element(page.getByText(/Export Name\s*:\s*Jazz export/))
      .toBeVisible();
    await expect
      .element(page.getByRole("link", { name: "download" }))
      .not.toBeInTheDocument();

    // wording not fixed by the plan (Q11): match "0 events" or "no file"
    await expect
      .element(page.getByText(/0 events|no file/i), BUG_ASSERT)
      .toBeVisible();
  });
});
