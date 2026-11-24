/**
 * Round `admin` e2e: a real CSV upload with too few columns through the e2e stack (POST /import and
 * the import screen), for Events and Locations. Editor.
 *
 * The upload route parses the file before it stores it. A header with fewer columns than the
 * number of required column groups plus one ID column is refused: the file is not kept, the
 * answer carries `file: null` and the parse errors, and the import row is left untouched. The
 * screen lists the errors from that answer (not the stored ones), hides the mapping table and
 * keeps "Schedule import" disabled.
 *
 * Not asserted here (open entries elsewhere): the required-column alerts, the "being processed"
 * alert, saving with "Update" without a file, and changing the mapping selects.
 */
import type { Page } from "@playwright/test";
import { test, expect } from "../../support/network";
import { resetAndSeed, e2eDb } from "../../support/db";
import { loginAs } from "../../support/auth";
import { DataImportStatus } from "../../../packages/api/test/support/factories";
import { openEventsList, savedToast } from "../events/helpers";
import { openLocationsList } from "../locations/helpers";

const minColumnsError = (groups: number) =>
  `The uploaded CSV did not contain the minimum number of columns. Please ensure to only upload documents that contain at least ${groups} content columns and one ID column`;

const MODULES = [
  {
    name: "Events",
    path: "events",
    type: "event",
    openList: (page: Page) => openEventsList(page, 0),
    // 3 recognised headers and one matching data row; events have 5 required column groups
    csv: [
      "Event ID;Title (DE);Dates (ISO)",
      "csv-e2e-1;CSV Konzert Eins;2030-06-01T17:00:00.000Z - 2030-06-01T20:00:00.000Z",
    ],
    requiredGroups: 5,
  },
  {
    name: "Locations",
    path: "locations",
    type: "location",
    openList: (page: Page) => openLocationsList(page, 0),
    // 3 recognised headers and one matching data row; locations have 7 required column groups
    csv: ["Title (DE);Street (1);City", "CSV Museum Eins;Museumstraße;Berlin"],
    requiredGroups: 7,
  },
];

test.describe("Import of a CSV with too few columns @import-errors", () => {
  for (const m of MODULES) {
    test(`${m.name}: the upload is refused with the column error, no mapping table, Schedule disabled, the import stays CREATED without a file AG-IX1`, async ({
      page,
    }) => {
      // seed first, then log in: the login lands on a list that queries at once
      await resetAndSeed();
      await loginAs(page, "editor");

      await m.openList(page);
      await page.getByRole("link", { name: "Imports", exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`/${m.path}/import$`));
      await page.getByRole("link", { name: "New import" }).click();
      await page
        .getByRole("textbox", { name: "Title" })
        .fill("Zu wenige Spalten");
      await page.getByRole("button", { name: "Save draft" }).click();
      await expect(savedToast(page)).toBeVisible();
      await expect(page).toHaveURL(new RegExp(`/${m.path}/import/\\d+$`));
      const importId = Number(page.url().split("/").pop());

      // real upload through the drop zone's file chooser
      const uploaded = page.waitForResponse(
        (r) =>
          r.request().method() === "POST" &&
          new URL(r.url()).pathname.endsWith("/import")
      );
      const chooserP = page.waitForEvent("filechooser");
      await page
        .getByText("Drag & drop an file here, or click to select one")
        .click();
      await (await chooserP).setFiles({
        name: "zu-wenige-spalten.csv",
        mimeType: "text/csv",
        buffer: Buffer.from(m.csv.join("\n") + "\n", "utf8"),
      });

      const response = await uploaded;
      expect(response.status()).toBe(200);
      const body = await response.json();
      expect(body.file).toBeNull();
      expect(body.initialParseResult.errors).toEqual([
        minColumnsError(m.requiredGroups),
      ]);

      // the screen has taken the answer: the error is listed
      await expect(page.getByText("Errors", { exact: true })).toBeVisible();
      await expect(
        page
          .getByRole("listitem")
          .filter({ hasText: minColumnsError(m.requiredGroups) })
      ).toBeVisible();

      // no mapping table, Schedule disabled, the drop zone is offered again
      await expect(
        page.getByText("CSV column(s) to database columns mapping")
      ).toHaveCount(0);
      await expect(page.getByRole("combobox", { name: "CSV 1" })).toHaveCount(
        0
      );
      await expect(
        page.getByRole("button", { name: "Schedule import" })
      ).toBeDisabled();
      await expect(
        page.getByText("Drag & drop an file here, or click to select one")
      ).toBeVisible();

      // the import row is unchanged: CREATED, no file
      const imp = await e2eDb().dataImport.findUnique({
        where: { id: importId },
      });
      expect(imp).toMatchObject({
        type: m.type,
        status: DataImportStatus.CREATED,
        fileId: null,
      });
    });
  }
});
