/**
 * Round `admin`: the import list (modules/{Events,Locations}/Import.tsx), the new-import screen (ImportCreate.tsx) and
 * the export detail (Export.tsx) for Events and Locations: status badges and counts, the typed delete confirmation,
 * the empty-title block and the `lang` of a new import, and an export in ERROR.
 *
 * Not asserted here (open bugs): the variables of the list refetch after a delete, the delete dialog's message text,
 * and the "own" branch of a contributor's delete action.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { DataExportStatus, DataImportStatus } from "@culturemap/core";
import { Import as EventImport } from "~/modules/Events/Import";
import { Create as EventImportCreate } from "~/modules/Events/ImportCreate";
import { Export as EventExport } from "~/modules/Events/Export";
import { Import as LocationImport } from "~/modules/Locations/Import";
import { Create as LocationImportCreate } from "~/modules/Locations/ImportCreate";
import { Export as LocationExport } from "~/modules/Locations/Export";
import { renderWithProviders } from "../../support/render";
import {
  exportFixture,
  exportRoute,
  importCreateRoute,
  importHandlers,
  importIndexRoute,
  importListItem,
} from "../../support/data";

// the sticky sub navigation (top: 70px) expects the app header above it
beforeEach(() => {
  window.scrollTo(0, 0);
  document.body.style.paddingTop = "80px";
  return () => {
    document.body.style.paddingTop = "";
  };
});

const SCREENS = [
  {
    type: "event" as const,
    List: EventImport,
    Create: EventImportCreate,
    Export: EventExport,
  },
  {
    type: "location" as const,
    List: LocationImport,
    Create: LocationImportCreate,
    Export: LocationExport,
  },
];

const LIST = [
  importListItem({
    id: 71,
    title: "Draft import",
    status: DataImportStatus.CREATED,
  }),
  importListItem({
    id: 72,
    title: "Mapping import",
    status: DataImportStatus.ASSIGN,
  }),
  importListItem({
    id: 73,
    title: "Scheduled import",
    status: DataImportStatus.PROCESS,
  }),
  importListItem({
    id: 74,
    title: "Running import",
    status: DataImportStatus.PROCESSING,
  }),
  importListItem({
    id: 75,
    title: "Done import",
    status: DataImportStatus.PROCESSED,
    warnings: ["w1", "w2", "w3"],
  }),
  importListItem({
    id: 76,
    title: "Broken import",
    status: DataImportStatus.ERROR,
    errors: ["e1", "e2"],
    warnings: ["w1"],
  }),
];

const BADGES: [string, string][] = [
  ["Draft import", "CSV DATA NEEDED"],
  ["Mapping import", "Assign columns"],
  ["Scheduled import", "Scheduled"],
  ["Running import", "Processing"],
  ["Done import", "Processed"],
  ["Broken import", "Error"],
];

const row = (title: string) =>
  page.getByRole("row", { name: new RegExp(title) });

describe.each(SCREENS)(
  "imports and exports ($type)",
  ({ type, List, Create, Export }) => {
    it("the import list shows a status badge per row and the error and warning counts AG-IE5", async () => {
      const r = renderWithProviders(<List />, {
        ...importIndexRoute(type),
        user: "editor",
        handlers: importHandlers({ type, list: LIST }),
      });

      for (const [title, badge] of BADGES)
        await expect
          .element(row(title).getByText(badge, { exact: true }))
          .toBeVisible();
      expect(r.apollo.lastCall("dataImports")?.variables).toMatchObject({
        where: { type },
      });

      // columns: errors, then warnings
      await expect
        .element(row("Broken import").getByText("2", { exact: true }))
        .toBeVisible();
      await expect
        .element(row("Broken import").getByText("1", { exact: true }))
        .toBeVisible();
      await expect
        .element(row("Done import").getByText("3", { exact: true }))
        .toBeVisible();
      await expect
        .element(row("Done import").getByText("0", { exact: true }))
        .toBeVisible();
      await expect
        .poll(
          () =>
            row("Mapping import").getByText("0", { exact: true }).all().length
        )
        .toBe(2);
    });

    it("deleting an import needs the typed confirmation and sends its id and type; Delete is disabled while PROCESSING AG-IE5", async () => {
      const r = renderWithProviders(<List />, {
        ...importIndexRoute(type),
        user: "editor",
        handlers: importHandlers({ type, list: LIST }),
      });
      await expect
        .element(row("Running import").getByText("Processing", { exact: true }))
        .toBeVisible();

      await expect
        .element(
          row("Running import").getByRole("button", { name: "Delete import" })
        )
        .toBeDisabled();

      await row("Mapping import")
        .getByRole("button", { name: "Delete import" })
        .click();
      const dialog = page.getByRole("alertdialog");
      const confirm = dialog.getByRole("button", {
        name: "Delete",
        exact: true,
      });
      await expect.element(confirm).toBeDisabled();

      await userEvent.type(
        dialog.getByRole("textbox", { name: "Written delete confirmation." }),
        "DELETE"
      );
      await expect.element(confirm).toBeEnabled();
      expect(r.apollo.callsOf("dataImportDelete")).toHaveLength(0);

      await confirm.click();
      await expect
        .poll(() => r.apollo.lastCall("dataImportDelete")?.variables)
        .toEqual({ id: 72, scope: "backend", type });
      expect(r.apollo.callsOf("dataImportDelete")).toHaveLength(1);
    });

    it("ImportCreate blocks an empty title and sends nothing AG-IE6", async () => {
      const r = renderWithProviders(<Create />, {
        ...importCreateRoute(type),
        user: "editor",
        handlers: importHandlers({ type }),
      });
      const title = page.getByRole("textbox", { name: "Title" });
      await expect.element(title).toHaveValue("");

      await page.getByRole("button", { name: "Save draft" }).click();

      await expect.element(title).toBeInvalid();
      await expect.element(title).toHaveAccessibleDescription(/required/i);
      expect(r.apollo.callsOf("dataImportCreate")).toHaveLength(0);
      expect(r.history.location.pathname).toBe(`/${type}s/import/create`);
    });

    it("ImportCreate in German sends lang 'de' and navigates to the new import AG-IE6", async () => {
      const r = renderWithProviders(<Create />, {
        ...importCreateRoute(type),
        user: "editor",
        language: "de",
        handlers: importHandlers({ type }),
      });
      const title = page.getByRole("textbox", { name: "Titel" });
      const save = page.getByRole("button", { name: "Entwurf speichern" });
      await expect.element(title).toBeVisible();
      await expect.element(save).toBeVisible();

      await userEvent.type(title, "Mai");
      await save.click();

      await expect
        .poll(() => r.history.location.pathname)
        .toBe(`/${type}s/import/99`);
      expect(r.apollo.callsOf("dataImportCreate")).toHaveLength(1);
      expect(r.apollo.lastCall("dataImportCreate")?.variables).toEqual({
        data: {
          status: DataImportStatus.CREATED,
          type,
          title: "Mai",
          lang: "de",
        },
      });
    });

    it("an export in ERROR lists its errors and log and offers no download AG-IE7", async () => {
      const exp = exportFixture(type, DataExportStatus.ERROR);
      renderWithProviders(<Export />, {
        ...exportRoute(type),
        user: "editor",
        handlers: importHandlers({ type, export: exp }),
      });

      await expect
        .element(page.getByText(new RegExp(`Export Name\\s*:\\s*${exp.title}`)))
        .toBeVisible();
      for (const text of [...exp.errors, ...exp.log])
        await expect
          .element(page.getByText(text, { exact: true }))
          .toBeVisible();
      await expect
        .element(page.getByText("Errors", { exact: true }))
        .toBeVisible();
      await expect
        .element(page.getByRole("link", { name: "download" }))
        .not.toBeInTheDocument();
      await expect
        .element(page.getByText("Your export has been processed."))
        .not.toBeInTheDocument();
      await expect
        .element(
          page.getByText("Your export is being processed on the server.")
        )
        .not.toBeInTheDocument();
    });
  }
);
