/**
 * Round `admin` WP0b smoke: the import and export fixtures and handlers of support/data.ts, for Events and
 * Locations.
 * - An import in ERROR renders from `importHandlers()` with its errors, warnings and log, and no mapping table.
 * - ImportCreate's save resolves: `dataImportCreate` is recorded and the screen navigates to the new import.
 * - An export in ERROR renders from the same handlers.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { DataExportStatus, DataImportStatus } from "@culturemap/core";
import { EventsImportUpdate } from "~/modules/Events/ImportUpdate";
import { EventsImportCreate } from "~/modules/Events/ImportCreate";
import { EventsExport } from "~/modules/Events/Export";
import { LocationsImportUpdate } from "~/modules/Locations/ImportUpdate";
import { LocationsImportCreate } from "~/modules/Locations/ImportCreate";
import { LocationsExport } from "~/modules/Locations/Export";
import { renderWithProviders } from "../../support/render";
import {
  exportFixture,
  exportRoute,
  importCreateRoute,
  importFixture,
  importHandlers,
  importUpdateRoute,
} from "../../support/data";

const MAPPING_TITLE = "CSV column(s) to database columns mapping";

// the sticky sub navigation (top: 70px) expects the app header above it
beforeEach(() => {
  window.scrollTo(0, 0);
  document.body.style.paddingTop = "80px";
  return () => {
    document.body.style.paddingTop = "";
  };
});

const SCREENS = [
  [
    "event",
    {
      Update: EventsImportUpdate,
      Create: EventsImportCreate,
      Export: EventsExport,
    },
  ],
  [
    "location",
    {
      Update: LocationsImportUpdate,
      Create: LocationsImportCreate,
      Export: LocationsExport,
    },
  ],
] as const;

describe.each(SCREENS)("admin smoke: %s imports and exports", (type, S) => {
  it("an import in ERROR shows its errors, warnings and log and no mapping table", async () => {
    const imp = importFixture(type, DataImportStatus.ERROR);
    const r = renderWithProviders(<S.Update />, {
      ...importUpdateRoute(type),
      handlers: importHandlers({ type, import: imp }),
    });

    for (const text of [...imp.errors, ...imp.warnings, ...imp.log])
      await expect.element(page.getByText(text)).toBeVisible();
    await expect.element(page.getByText(MAPPING_TITLE)).not.toBeInTheDocument();
    expect(r.apollo.lastCall("dataImportRead")?.variables).toEqual({
      id: 7,
      type,
    });
  });

  it("ImportCreate saves the new import and navigates to it", async () => {
    const r = renderWithProviders(<S.Create />, {
      ...importCreateRoute(type),
      handlers: importHandlers({ type }),
    });
    await userEvent.type(page.getByRole("textbox", { name: "Title" }), "Mai");

    await page.getByRole("button", { name: "Save draft" }).click();

    await expect
      .poll(() => r.history.location.pathname)
      .toBe(`/${type}s/import/99`);
    expect(r.apollo.lastCall("dataImportCreate")?.variables).toEqual({
      data: {
        status: DataImportStatus.CREATED,
        type,
        title: "Mai",
        lang: "en",
      },
    });
  });

  it("an export in ERROR renders from the handlers", async () => {
    const exp = exportFixture(type, DataExportStatus.ERROR);
    const r = renderWithProviders(<S.Export />, {
      ...exportRoute(type),
      handlers: importHandlers({ type, export: exp }),
    });

    await expect
      .element(page.getByText(new RegExp(`Export Name\\s*:\\s*${exp.title}`)))
      .toBeVisible();
    expect(r.apollo.lastCall("dataExportRead")?.variables).toEqual({
      id: 9,
      type,
    });
  });
});
