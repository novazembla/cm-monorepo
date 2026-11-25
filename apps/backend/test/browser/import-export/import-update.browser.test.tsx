/**
 * Round `admin`: the import screen (modules/{Events,Locations}/ImportUpdate.tsx with forms/ModuleImportUpdateForm.tsx),
 * for Events and Locations: the mapping check behind "Schedule import", the display of errors, warnings and log per
 * status, deleting the uploaded CSV, and an automated import without a file.
 *
 * Starts from a stored import (`importFixture` of support/data.ts); the CSV upload itself is not driven here.
 * The "being processed" alert and the required-columns alerts are gated by an open bug (the form's `file` value is
 * never set after loading), so no test here asserts them either way.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { DataImportStatus } from "@culturemap/core";
import { Update as EventImportUpdate } from "~/modules/Events/ImportUpdate";
import { Update as LocationImportUpdate } from "~/modules/Locations/ImportUpdate";
import { renderWithProviders } from "../../support/render";
import {
  automatedImportFixture,
  importFixture,
  importHandlers,
  importMapping,
  importUpdateRoute,
} from "../../support/data";
import { BUG_ASSERT } from "../events/fixtures";

// the sticky sub navigation (top: 70px) expects the app header above it
beforeEach(() => {
  window.scrollTo(0, 0);
  document.body.style.paddingTop = "80px";
  return () => {
    document.body.style.paddingTop = "";
  };
});

const MAPPING_TITLE = "CSV column(s) to database columns mapping";
const SELECT_NONE = "Select target column";

const ERRORS = [
  "Row 2: the number of columns does not match the header",
  "Row 5: the date '2030-13-01' is not valid",
];
const WARNINGS = [
  "Row 3: unknown term 'Jazz' ignored",
  "Row 4: no English title",
];
const LOG = ["Import started", "Processed 5 rows", "Import finished"];

const SCREENS = [
  {
    type: "event" as const,
    Update: EventImportUpdate,
    // the only column of a required group in `importMapping("event")`: CSV 5 = "dates"
    soleRequiredColumn: "CSV 5",
    bugTitle:
      "setting a mapped column to 'Select target column' disables Schedule import, so no mapping that fails the required-column check is sent AG-IE1",
  },
  {
    type: "location" as const,
    Update: LocationImportUpdate,
    // the only column of a required group in `importMapping("location")`: CSV 7 = "city"
    soleRequiredColumn: "CSV 7",
    bugTitle:
      "setting a mapped column to 'Select target column' disables Schedule import, so no mapping that fails the required-column check is sent AG-IE1",
  },
];

const scheduleButton = () =>
  page.getByRole("button", { name: "Schedule import" });
const updateButton = () => page.getByRole("button", { name: "Update" });
const titleInput = () => page.getByRole("textbox", { name: "Title" });

describe.each(SCREENS)(
  "import screen ($type)",
  ({ type, Update, soleRequiredColumn, bugTitle }) => {
    const renderImport = (imp: Record<string, unknown>) =>
      renderWithProviders(<Update />, {
        ...importUpdateRoute(type),
        user: "editor",
        handlers: importHandlers({ type, import: imp }),
      });

    it(bugTitle, async () => {
      const r = renderImport(importFixture(type, DataImportStatus.ASSIGN));
      await expect.element(page.getByText(MAPPING_TITLE)).toBeVisible();
      await expect.element(scheduleButton()).toBeEnabled();

      await page.getByRole("combobox", { name: soleRequiredColumn }).click();
      await page
        .getByRole("option", { name: SELECT_NONE, exact: true })
        .click();
      await expect
        .element(page.getByRole("combobox", { name: soleRequiredColumn }))
        .toHaveValue(SELECT_NONE);

      await expect.element(scheduleButton(), BUG_ASSERT).toBeDisabled();
      expect(r.apollo.callsOf("dataImportUpdate")).toHaveLength(0);
    });

    it("an import in ERROR lists its errors, warnings and log, hides the mapping table and locks the form AG-IE2", async () => {
      const imp = importFixture(type, DataImportStatus.ERROR);
      expect(imp.mapping).toHaveLength(importMapping(type).length);
      renderImport(imp);

      await expect.element(titleInput()).toHaveValue(imp.title);
      for (const text of [...ERRORS, ...WARNINGS, ...LOG])
        await expect
          .element(page.getByText(text, { exact: true }))
          .toBeVisible();
      await expect
        .element(page.getByText(MAPPING_TITLE))
        .not.toBeInTheDocument();

      await expect.element(titleInput()).toBeDisabled();
      await expect.element(updateButton()).toBeDisabled();
      await expect.element(scheduleButton()).toBeDisabled();
      await expect
        .element(page.getByRole("button", { name: "Delete file" }))
        .not.toBeInTheDocument();
    });

    it("a PROCESSED import shows its warnings and log and no error list AG-IE3", async () => {
      const imp = importFixture(type, DataImportStatus.PROCESSED);
      renderImport(imp);

      await expect.element(titleInput()).toHaveValue(imp.title);
      for (const text of [...WARNINGS, ...LOG])
        await expect
          .element(page.getByText(text, { exact: true }))
          .toBeVisible();
      await expect
        .element(page.getByText("Warnings", { exact: true }))
        .toBeVisible();
      await expect
        .element(page.getByText("Errors", { exact: true }))
        .not.toBeInTheDocument();
      await expect.element(scheduleButton()).toBeDisabled();
    });

    it("an import in PROCESS hides its errors, warnings and log AG-IE3", async () => {
      const imp = importFixture(type, DataImportStatus.PROCESS, {
        errors: [...ERRORS],
        warnings: [...WARNINGS],
        log: [...LOG],
      });
      renderImport(imp);

      await expect.element(titleInput()).toHaveValue(imp.title);
      await expect.element(titleInput()).toBeDisabled();
      for (const text of [...ERRORS, ...WARNINGS, ...LOG])
        await expect
          .element(page.getByText(text, { exact: true }))
          .not.toBeInTheDocument();
      for (const heading of ["Errors", "Warnings", "Log"])
        await expect
          .element(page.getByText(heading, { exact: true }))
          .not.toBeInTheDocument();
      await expect.element(scheduleButton()).toBeDisabled();
    });

    it("deleting the import file sends dataImportFileDelete, clears the mapping and the lists and disables Schedule AG-IE4", async () => {
      const imp = importFixture(type, DataImportStatus.ASSIGN, {
        warnings: [...WARNINGS],
        log: [...LOG],
      });
      const r = renderImport(imp);
      await expect.element(page.getByText(MAPPING_TITLE)).toBeVisible();
      for (const text of [...WARNINGS, ...LOG])
        await expect
          .element(page.getByText(text, { exact: true }))
          .toBeVisible();
      await expect.element(scheduleButton()).toBeEnabled();

      await page.getByRole("button", { name: "Delete file" }).click();
      await page
        .getByRole("alertdialog")
        .getByRole("button", { name: "Delete", exact: true })
        .click();

      // the id is the uploaded file's (31), not the import's (7)
      await expect
        .poll(() => r.apollo.lastCall("dataImportFileDelete")?.variables)
        .toEqual({ id: 31, scope: "backend", type });
      await expect
        .element(page.getByText(MAPPING_TITLE))
        .not.toBeInTheDocument();
      for (const text of [...WARNINGS, ...LOG])
        await expect
          .element(page.getByText(text, { exact: true }))
          .not.toBeInTheDocument();
      await expect
        .element(page.getByRole("button", { name: "Delete file" }))
        .not.toBeInTheDocument();
      await expect.element(scheduleButton()).toBeDisabled();
    });

    it("an automated import without a file shows its explanation text and the log AG-IE8", async () => {
      const imp = automatedImportFixture(type);
      renderImport(imp);

      await expect.element(titleInput()).toHaveValue("Automated import");
      await expect
        .element(
          page.getByText(
            "This is the log of an automated import without an uploaded file"
          )
        )
        .toBeVisible();
      for (const text of imp.log)
        await expect
          .element(page.getByText(text, { exact: true }))
          .toBeVisible();
      await expect.element(page.getByText("CSV File")).not.toBeInTheDocument();
      await expect
        .element(page.getByText(MAPPING_TITLE))
        .not.toBeInTheDocument();
      await expect.element(scheduleButton()).toBeDisabled();
    });
  }
);
