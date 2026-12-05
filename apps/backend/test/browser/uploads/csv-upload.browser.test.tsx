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
import { EventsImportUpdate } from "~/modules/Events/ImportUpdate";
import { LocationsImportUpdate } from "~/modules/Locations/ImportUpdate";
import i18n from "i18next";
import { LocationsUpdate } from "~/modules/Locations/Update";
import type { GqlVariables } from "../../support/apollo";
import { mockWindowFetch, renderWithProviders } from "../../support/render";
import {
  importFixture,
  importHandlers,
  importUpdateRoute,
  locationFixture,
  locationHandlers,
  locationUpdateRoute,
} from "../../support/data";
import {
  csvFile,
  importUploadResponse,
  makeFile,
  stubUploads,
} from "../../support/uploads";
import {
  INVALID_TYPE,
  MAPPING_TITLE,
  UPLOAD_ERROR,
  csvFileInput,
  csvInput,
  reserveHeaderSpace,
} from "./helpers";
import { BUG_ASSERT } from "../events/fixtures";

beforeEach(reserveHeaderSpace);

const XLSX_TYPE =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

describe.each([
  ["event", EventsImportUpdate],
  ["location", LocationsImportUpdate],
] as const)("CSV upload on a new %s import", (type, Screen) => {
  const renderImport = () =>
    renderWithProviders(<Screen />, {
      ...importUpdateRoute(type),
      handlers: importHandlers({
        type,
        import: importFixture(type, DataImportStatus.CREATED),
      }),
    });
  const title = type === "event" ? "Event import" : "Location import";

  it("a failed upload shows the upload error and no mapping table (AG-UP10)", async () => {
    const up = stubUploads({ import: { status: 500 } });
    renderImport();
    await expect
      .element(page.getByRole("textbox", { name: "Title" }))
      .toHaveValue(title);

    await userEvent.upload(await csvInput(), csvFile());

    await expect.element(page.getByText(UPLOAD_ERROR)).toBeVisible();
    expect(up.last()?.state).toBe("failed");
    expect(up.last()?.connectWith).toEqual({
      dataImports: { connect: { id: 7 } },
    });
    await expect.element(page.getByText(MAPPING_TITLE)).not.toBeInTheDocument();
    await expect
      .element(page.getByRole("combobox", { name: "CSV 1" }))
      .not.toBeInTheDocument();
  });

  it("an upload the API could not parse shows the parse errors and no mapping table (AG-UP10)", async () => {
    const parseError = "The CSV file has too few columns";
    const up = stubUploads({
      import: { data: importUploadResponse(type, { errors: [parseError] }) },
    });
    renderImport();
    await expect
      .element(page.getByRole("textbox", { name: "Title" }))
      .toHaveValue(title);

    await userEvent.upload(await csvInput(), csvFile("Titel\nJazzabend\n"));

    await expect.element(page.getByText(parseError)).toBeVisible();
    expect(up.last()?.state).toBe("succeeded");
    await expect.element(page.getByText(MAPPING_TITLE)).not.toBeInTheDocument();
    await expect
      .element(page.getByRole("combobox", { name: "CSV 1" }))
      .not.toBeInTheDocument();
  });

  it("after the upload and Update, Schedule import saves with status PROCESS and shows no missing-file message", async () => {
    // The upload connects the file over REST, so the cached read keeps `file: null`, and the update
    // mutation does not return the file: the form must keep the id the upload gave it.
    stubUploads({ import: { data: importUploadResponse(type) } });
    // typenames, as the API sends them: the update answer is merged into the cached DataImport
    const base = importHandlers({
      type,
      import: importFixture(type, DataImportStatus.CREATED),
    });
    const r = renderWithProviders(<Screen />, {
      ...importUpdateRoute(type),
      handlers: {
        ...base,
        dataImportRead: {
          data: {
            dataImportRead: {
              __typename: "DataImport",
              ...importFixture(type, DataImportStatus.CREATED),
            },
          },
        },
        dataImportUpdate: (v) => {
          const answer = (
            base.dataImportUpdate as (v: GqlVariables) => {
              data: { dataImportUpdate: Record<string, unknown> };
            }
          )(v);
          return {
            data: {
              dataImportUpdate: {
                __typename: "DataImport",
                ...answer.data.dataImportUpdate,
              },
            },
          };
        },
      },
    });
    await expect
      .element(page.getByRole("textbox", { name: "Title" }))
      .toHaveValue(title);

    await userEvent.upload(await csvInput(), csvFile());
    await expect.element(page.getByText(MAPPING_TITLE)).toBeVisible();

    await page.getByRole("button", { name: "Update", exact: true }).click();
    await expect
      .poll(() => r.apollo.callsOf("dataImportUpdate").length)
      .toBe(1);

    const schedule = page.getByRole("button", { name: "Schedule import" });
    await expect.element(schedule).toBeEnabled();
    await schedule.click();

    await expect
      .poll(() => r.apollo.callsOf("dataImportUpdate").length)
      .toBe(2);
    expect(r.apollo.lastCall("dataImportUpdate")?.variables.data.status).toBe(
      DataImportStatus.PROCESS
    );
    await expect
      .element(page.getByText("Please upload a CSV file"))
      .not.toBeInTheDocument();
  });

  it("an .xlsx file is refused by the CSV uploader and sends no request (AG-UP11)", async () => {
    const up = stubUploads({ import: { data: importUploadResponse(type) } });
    renderImport();
    await expect
      .element(page.getByRole("textbox", { name: "Title" }))
      .toHaveValue(title);

    await userEvent.upload(
      await csvInput(),
      makeFile({ name: "import.xlsx", type: XLSX_TYPE, size: 4096 })
    );

    await expect.element(page.getByText(INVALID_TYPE)).toBeVisible();
    expect(up.requests).toHaveLength(0);
    await expect.element(page.getByText(MAPPING_TITLE)).not.toBeInTheDocument();
  });
});

describe("CSV upload hint", () => {
  it("the CSV uploader's drop hint reads 'Drag & drop a file here'", async () => {
    renderWithProviders(<EventsImportUpdate />, {
      ...importUpdateRoute("event"),
      handlers: importHandlers({
        type: "event",
        import: importFixture("event", DataImportStatus.CREATED),
      }),
    });
    await expect
      .element(page.getByRole("textbox", { name: "Title" }))
      .toHaveValue("Event import");
    await expect
      .element(page.getByText(/^Drag & drop an? file here/))
      .toBeVisible();

    await expect
      .element(
        page.getByText("Drag & drop a file here, or click to select one"),
        BUG_ASSERT
      )
      .toBeVisible();
  });

  it("the CSV uploader's file input is found by its label 'CSV File'", async () => {
    renderWithProviders(<EventsImportUpdate />, {
      ...importUpdateRoute("event"),
      handlers: importHandlers({
        type: "event",
        import: importFixture("event", DataImportStatus.CREATED),
      }),
    });
    await expect
      .element(page.getByRole("textbox", { name: "Title" }))
      .toHaveValue("Event import");
    await expect.poll(csvFileInput).toBeTruthy();

    await expect
      .poll(() =>
        page
          .getByLabelText(/^CSV File\s*\*?$/)
          .all()
          .map((l) => l.element())
      )
      .toEqual([csvFileInput()]);
  });

  it("the German image uploader hint says 'ein Bild'", async () => {
    await i18n.changeLanguage("de");
    mockWindowFetch();
    renderWithProviders(<LocationsUpdate />, {
      ...locationUpdateRoute(),
      handlers: locationHandlers({
        location: locationFixture({ heroImage: null }),
      }),
      config: { mapStyleUrl: "" },
    });
    await expect
      .element(page.getByRole("textbox", { name: "Titel (de)" }))
      .toHaveValue("Haus am See");
    await expect
      .element(page.getByText(/Hier ein Bild mit der Maus fallen lassen/))
      .toBeVisible();

    await expect
      .element(page.getByText(/um ein Bild auszuwählen/), BUG_ASSERT)
      .toBeVisible();
  });
});
