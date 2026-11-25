/**
 * The shared delete flow of the admin lists: hooks/useDeleteByIdButton.tsx with
 * components/ui/DangerZoneAlertDialog.tsx, used by the module list screens.
 *
 * A failed delete: the list should stay on screen and a delete error should be shown. The text the
 * tests expect is the general write error, the one Tours/Update.tsx already shows (without hiding
 * the screen) when the hook reports a failed tour-stop delete.
 *
 * The typed confirmation: Cancel, then the delete of another row.
 *
 * Already pinned elsewhere (not repeated): the typed confirmation and the sent id on the Locations
 * list (`locations/index.browser.test.tsx`, L-UI24), the refetch-after-delete tests in
 * `admin/lists.browser.test.tsx` and the module index tests.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { Index as LocationsIndex } from "~/modules/Locations/Index";
import { Index as ToursIndex } from "~/modules/Tours/Index";
import { Index as PagesIndex } from "~/modules/Pages/Index";
import { renderWithProviders } from "../../support/render";
import {
  LOCATION_INDEX_ROUTE,
  PAGE_INDEX_ROUTE,
  TOUR_INDEX_ROUTE,
  locationHandlers,
  locationListItem,
  pageHandlers,
  pageListItem,
  tourHandlers,
  tourListItem,
} from "../../support/data";
import {
  BUG_ASSERT,
  READ_ERROR,
  WRITE_ERROR,
  gqlError,
  reserveHeaderSpace,
} from "./helpers";

const dialog = () => page.getByRole("alertdialog");
const confirmationInput = () =>
  dialog().getByRole("textbox", { name: "Written delete confirmation." });
const dialogButton = (name: string) =>
  dialog().getByRole("button", { name, exact: true });

/** Opens the row's delete dialog, types the confirmation and confirms. */
const deleteRow = async (rowName: RegExp, buttonName: string) => {
  await page
    .getByRole("row", { name: rowName })
    .getByRole("button", { name: buttonName })
    .click();
  await userEvent.type(confirmationInput(), "DELETE");
  await dialogButton("Delete").click();
};

describe("Admin list: a failed delete", () => {
  beforeEach(() => reserveHeaderSpace());

  const cases = [
    {
      list: "Locations",
      render: () =>
        renderWithProviders(<LocationsIndex />, {
          ...LOCATION_INDEX_ROUTE,
          handlers: {
            ...locationHandlers({ list: [locationListItem()] }),
            locationDelete: gqlError(),
          },
        }),
      row: /House by the lake/,
      deleteButton: "Delete location",
      op: "locationDelete",
    },
    {
      list: "Tours",
      render: () =>
        renderWithProviders(<ToursIndex />, {
          ...TOUR_INDEX_ROUTE,
          // a tour with stops offers no usable delete action
          handlers: {
            ...tourHandlers({ list: [tourListItem({ tourStopCount: 0 })] }),
            tourDelete: gqlError(),
          },
        }),
      row: /Walk Mitte/,
      deleteButton: "Delete tour",
      op: "tourDelete",
    },
    {
      list: "Pages",
      render: () =>
        renderWithProviders(<PagesIndex />, {
          ...PAGE_INDEX_ROUTE,
          handlers: {
            ...pageHandlers({ list: [pageListItem()] }),
            pageDelete: gqlError(),
          },
        }),
      row: /Imprint/,
      deleteButton: "Delete page",
      op: "pageDelete",
    },
  ];

  for (const c of cases) {
    it(`[BUG] KB-12101 a failed delete on the ${c.list} list keeps the list visible and shows a delete error (AG-CM3)`, async () => {
      const r = c.render();
      await expect
        .element(page.getByRole("row", { name: c.row }))
        .toBeVisible();

      await deleteRow(c.row, c.deleteButton);
      await expect.poll(() => r.apollo.callsOf(c.op).length).toBe(1);
      await expect.element(dialog()).not.toBeInTheDocument();

      await expect
        .element(page.getByRole("row", { name: c.row }), BUG_ASSERT)
        .toBeVisible();
      await expect
        .element(page.getByText(WRITE_ERROR, { exact: false }), BUG_ASSERT)
        .toBeVisible();
      expect(document.body.textContent).not.toContain(READ_ERROR);
    });
  }
});

describe("Admin list: the typed delete confirmation", () => {
  beforeEach(() => reserveHeaderSpace());

  const renderTwoLocations = () =>
    renderWithProviders(<LocationsIndex />, {
      ...LOCATION_INDEX_ROUTE,
      handlers: locationHandlers({
        list: [
          locationListItem(),
          locationListItem({
            id: 22,
            title: { de: "Zweiter Ort", en: "Second place" },
          }),
        ],
      }),
    });

  it("after Cancel, the next row's delete sends that row's id (AG-CM4)", async () => {
    const r = renderTwoLocations();
    await expect
      .element(page.getByRole("row", { name: /Second place/ }))
      .toBeVisible();

    await page
      .getByRole("row", { name: /House by the lake/ })
      .getByRole("button", { name: "Delete location" })
      .click();
    await userEvent.type(confirmationInput(), "DELETE");
    await dialogButton("Cancel").click();
    await expect.element(dialog()).not.toBeInTheDocument();
    expect(r.apollo.callsOf("locationDelete")).toHaveLength(0);

    await deleteRow(/Second place/, "Delete location");

    await expect.poll(() => r.apollo.callsOf("locationDelete").length).toBe(1);
    expect(r.apollo.lastCall("locationDelete")?.variables).toEqual({
      id: 22,
      scope: "backend",
    });
  });

  it("[BUG] KB-12104 after Cancel, the next row's delete asks for the typed confirmation again (AG-CM4)", async () => {
    renderTwoLocations();
    await expect
      .element(page.getByRole("row", { name: /Second place/ }))
      .toBeVisible();

    await page
      .getByRole("row", { name: /House by the lake/ })
      .getByRole("button", { name: "Delete location" })
      .click();
    await userEvent.type(confirmationInput(), "DELETE");
    await expect.element(dialogButton("Delete")).toBeEnabled();
    await dialogButton("Cancel").click();
    await expect.element(dialog()).not.toBeInTheDocument();

    await page
      .getByRole("row", { name: /Second place/ })
      .getByRole("button", { name: "Delete location" })
      .click();
    await expect.element(confirmationInput()).toHaveValue("");

    await expect.element(dialogButton("Delete"), BUG_ASSERT).toBeDisabled();
  });
});
