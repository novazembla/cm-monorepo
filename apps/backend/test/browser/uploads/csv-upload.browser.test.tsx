/**
 * CSV upload on an import (components/forms/FieldFileUpload.tsx inside Events/Locations
 * forms/ModuleImportUpdateForm.tsx) with the REST upload stubbed (support/uploads.ts): a failed upload and an
 * upload the API could not parse show their errors and no mapping table; a spreadsheet file is refused.
 *
 * Already pinned elsewhere (not repeated): a successful CSV upload reaches the mapping table
 * (`apps/backend/test/browser/smoke/admin-uploads.browser.test.tsx`).
 */
import { beforeEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { DataImportStatus } from "@culturemap/core";
import EventImportUpdate from "~/modules/Events/ImportUpdate";
import LocationImportUpdate from "~/modules/Locations/ImportUpdate";
import { renderWithProviders } from "../../support/render";
import { importFixture, importHandlers, importUpdateRoute } from "../../support/data";
import { csvFile, importUploadResponse, makeFile, stubUploads } from "../../support/uploads";
import { INVALID_TYPE, MAPPING_TITLE, UPLOAD_ERROR, csvInput, reserveHeaderSpace } from "./helpers";

beforeEach(reserveHeaderSpace);

const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

describe.each([
  ["event", EventImportUpdate],
  ["location", LocationImportUpdate],
] as const)("CSV upload on a new %s import", (type, Screen) => {
  const renderImport = () =>
    renderWithProviders(<Screen />, {
      ...importUpdateRoute(type),
      handlers: importHandlers({ type, import: importFixture(type, DataImportStatus.CREATED) }),
    });
  const title = type === "event" ? "Event import" : "Location import";

  it("a failed upload shows the upload error and no mapping table (AG-UP10)", async () => {
    const up = stubUploads({ import: { status: 500 } });
    renderImport();
    await expect.element(page.getByRole("textbox", { name: "Title" })).toHaveValue(title);

    await userEvent.upload(await csvInput(), csvFile());

    await expect.element(page.getByText(UPLOAD_ERROR)).toBeVisible();
    expect(up.last()?.state).toBe("failed");
    expect(up.last()?.connectWith).toEqual({ dataImports: { connect: { id: 7 } } });
    await expect.element(page.getByText(MAPPING_TITLE)).not.toBeInTheDocument();
    await expect.element(page.getByRole("combobox", { name: "CSV 1" })).not.toBeInTheDocument();
  });

  it("an upload the API could not parse shows the parse errors and no mapping table (AG-UP10)", async () => {
    const parseError = "The CSV file has too few columns";
    const up = stubUploads({ import: { data: importUploadResponse(type, { errors: [parseError] }) } });
    renderImport();
    await expect.element(page.getByRole("textbox", { name: "Title" })).toHaveValue(title);

    await userEvent.upload(await csvInput(), csvFile("Titel\nJazzabend\n"));

    await expect.element(page.getByText(parseError)).toBeVisible();
    expect(up.last()?.state).toBe("succeeded");
    await expect.element(page.getByText(MAPPING_TITLE)).not.toBeInTheDocument();
    await expect.element(page.getByRole("combobox", { name: "CSV 1" })).not.toBeInTheDocument();
  });

  it("an .xlsx file is refused by the CSV uploader and sends no request (AG-UP11)", async () => {
    const up = stubUploads({ import: { data: importUploadResponse(type) } });
    renderImport();
    await expect.element(page.getByRole("textbox", { name: "Title" })).toHaveValue(title);

    await userEvent.upload(await csvInput(), makeFile({ name: "import.xlsx", type: XLSX_TYPE, size: 4096 }));

    await expect.element(page.getByText(INVALID_TYPE)).toBeVisible();
    expect(up.requests).toHaveLength(0);
    await expect.element(page.getByText(MAPPING_TITLE)).not.toBeInTheDocument();
  });
});
