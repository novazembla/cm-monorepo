/**
 * The import screens' "CSV File" is required: saving an import without a file is refused with its own message at the
 * field (modules/{Events,Locations}/forms/ModuleImportUpdateForm.tsx, the `file` rule of ModuleImportUpdateSchema),
 * and the screens read the stored file's id, so an import that has a file saves.
 */
import { describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { DataImportStatus } from "@culturemap/core";
import { EventsImportUpdate } from "~/modules/Events/ImportUpdate";
import { LocationsImportUpdate } from "~/modules/Locations/ImportUpdate";
import { renderWithProviders } from "../../support/render";
import {
  importFixture,
  importHandlers,
  importUpdateRoute,
} from "../../support/data";

const SCREENS = [
  { type: "event" as const, Screen: EventsImportUpdate },
  { type: "location" as const, Screen: LocationsImportUpdate },
];

describe.each(SCREENS)(
  "$type import update: the CSV file",
  ({ type, Screen }) => {
    const render = (status: DataImportStatus) =>
      renderWithProviders(<Screen />, {
        ...importUpdateRoute(type),
        user: "editor",
        handlers: importHandlers({ type, import: importFixture(type, status) }),
      });
    const title = type === "event" ? "Event import" : "Location import";

    it("the label carries the required star", async () => {
      render(DataImportStatus.CREATED);
      await expect.element(page.getByText(/^CSV File\*$/)).toBeVisible();
    });

    it("saving without a file shows 'Please upload a CSV file' at the field and sends nothing", async () => {
      const r = render(DataImportStatus.CREATED);
      await expect
        .element(page.getByRole("textbox", { name: "Title" }))
        .toHaveValue(title);

      await page.getByRole("button", { name: "Update", exact: true }).click();

      await expect
        .element(page.getByText("Please upload a CSV file"))
        .toBeVisible();
      expect(r.apollo.callsOf("dataImportUpdate")).toHaveLength(0);
    });

    it("an import that has its file saves: the screen takes the file from the stored import", async () => {
      const r = render(DataImportStatus.ASSIGN);
      await expect
        .element(page.getByRole("textbox", { name: "Title" }))
        .toHaveValue(title);

      await page.getByRole("button", { name: "Update", exact: true }).click();

      await expect
        .poll(() => r.apollo.callsOf("dataImportUpdate").length)
        .toBe(1);
      await expect
        .element(page.getByText("Please upload a CSV file"))
        .not.toBeInTheDocument();
    });
  }
);
