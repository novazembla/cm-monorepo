/**
 * Round two, admin SPA: list screens (components/ui/AdminTable.tsx and the module lists).
 * Refetch after delete, the "own record" actions of contributors, the keyword search's
 * accessible name, and English texts of the filter panel and the delete dialog.
 *
 * Action buttons: Delete is a <button> (toBeEnabled is meaningful); Edit and View are router
 * links that carry a `disabled` attribute when access is denied, so they are checked with
 * toHaveAttribute("disabled").
 */
import { beforeEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import i18n from "i18next";
import { DataExportStatus, PublishStatus } from "@culturemap/core";
import { Index as EventsIndex } from "~/modules/Events/Index";
import { DataExports as EventDataExports } from "~/modules/Events/DataExports";
import { Index as ToursIndex } from "~/modules/Tours/Index";
import { Index as PagesIndex } from "~/modules/Pages/Index";
import { renderWithProviders } from "../../support/render";
import { BUG_ASSERT, eventTypeTaxonomy } from "../events/fixtures";

const CONTRIBUTOR_ID = 3;

const eventRow = (id: number, title: string, ownerId = 2) => ({
  id,
  ownerId,
  title: { de: `${title} (de)`, en: title },
  slug: { de: `slug-${id}`, en: `slug-${id}-en` },
  status: PublishStatus.DRAFT,
  description: { de: "", en: "" },
  isFree: false,
  isImported: false,
  meta: {},
  updatedAt: `2030-01-0${id}T10:00:00.000Z`,
  dates: [],
});

const renderEvents = (extra: Record<string, any> = {}) =>
  renderWithProviders(<EventsIndex />, {
    route: "/events",
    path: "/events",
    user: "editor",
    handlers: {
      events: {
        data: {
          events: {
            events: [eventRow(1, "Jazz night"), eventRow(2, "Theatre evening")],
            totalCount: 2,
          },
          moduleTaxonomies: [eventTypeTaxonomy()],
        },
      },
      ...extra,
    },
  });

const keywordSearch = () =>
  page.getByRole("textbox", { name: "Keyword search" });

describe("Admin lists", () => {
  // The sticky sub-navigation expects the app header above it; reserve that space so it does
  // not cover the filter bar.
  beforeEach(() => {
    window.scrollTo(0, 0);
    document.body.style.paddingTop = "80px";
    return () => {
      document.body.style.paddingTop = "";
    };
  });

  describe("refetch after delete", () => {
    it("[BUG] A8 after a delete the events list is refetched with the list query's variables only", async () => {
      const r = renderEvents({
        eventDelete: { data: { eventDelete: { result: true } } },
      });
      await expect
        .element(page.getByRole("row", { name: /Theatre evening/ }))
        .toBeVisible();
      const listVariables = r.apollo.lastCall("events")?.variables;
      expect(listVariables).toEqual({
        pageIndex: 0,
        pageSize: 30,
        orderBy: { updatedAt: "desc" },
      });

      await page
        .getByRole("row", { name: /Theatre evening/ })
        .getByRole("button", { name: "Delete event" })
        .click();
      const dialog = page.getByRole("alertdialog");
      await userEvent.type(
        dialog.getByRole("textbox", { name: "Written delete confirmation." }),
        "DELETE"
      );
      await dialog.getByRole("button", { name: "Delete" }).click();
      await expect
        .poll(() => r.apollo.lastCall("eventDelete")?.variables)
        .toEqual({ id: 2, scope: "backend" });

      const deleteAt = r.apollo.calls.findIndex(
        (c) => c.operationName === "eventDelete"
      );
      const refetchAfterDelete = () =>
        r.apollo.calls
          .slice(deleteAt + 1)
          .find((c) => c.operationName === "events");
      await expect.poll(refetchAfterDelete).toBeDefined();
      expect(refetchAfterDelete()?.variables).toEqual(listVariables);
    });
  });

  describe("a contributor's own records", () => {
    it("[BUG] A8 a contributor can delete their own export on the events exports list", async () => {
      renderWithProviders(<EventDataExports />, {
        route: "/events/exports",
        path: "/events/exports",
        user: "contributor",
        handlers: {
          dataExports: {
            data: {
              dataExports: {
                dataExports: [
                  {
                    id: 5,
                    ownerId: CONTRIBUTOR_ID,
                    title: "My export",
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
      const row = page.getByRole("row", { name: /My export/ });
      await expect
        .element(row.getByText("Processed", { exact: true }))
        .toBeVisible();

      await expect
        .element(row.getByRole("button", { name: "Delete import" }), BUG_ASSERT)
        .toBeEnabled();
    });

    it('[BUG] A8 "View import" on a contributor\'s own export is disabled and is not a link', async () => {
      renderWithProviders(<EventDataExports />, {
        route: "/events/exports",
        path: "/events/exports",
        user: "contributor",
        handlers: {
          dataExports: {
            data: {
              dataExports: {
                dataExports: [
                  {
                    id: 5,
                    ownerId: CONTRIBUTOR_ID,
                    title: "My export",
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
      const row = page.getByRole("row", { name: /My export/ });
      await expect
        .element(row.getByText("Processed", { exact: true }))
        .toBeVisible();

      // owner: the action looks disabled and does not navigate (it is not an active router link)
      const view = row.getByLabelText("View import");
      await expect.element(view).toHaveAttribute("disabled");
      await expect.element(view, BUG_ASSERT).not.toHaveAttribute("href");
    });

    it("a contributor can edit and delete their own tour on the tours list", async () => {
      renderWithProviders(<ToursIndex />, {
        route: "/tours",
        path: "/tours",
        user: "contributor",
        handlers: {
          tours: {
            data: {
              tours: {
                tours: [
                  {
                    id: 4,
                    ownerId: CONTRIBUTOR_ID,
                    title: { de: "Meine Tour", en: "My tour" },
                    slug: { de: "meine-tour", en: "my-tour" },
                    status: PublishStatus.DRAFT,
                    orderNumber: 1,
                    tourStopCount: 0,
                  },
                ],
                totalCount: 1,
              },
            },
          },
        },
      });
      const row = page.getByRole("row", { name: /My tour/ });
      await expect.element(row).toBeVisible();

      await expect
        .element(row.getByRole("button", { name: "Delete tour" }), BUG_ASSERT)
        .toBeEnabled();
      await expect
        .element(row.getByRole("link", { name: "Edit tour" }), BUG_ASSERT)
        .not.toHaveAttribute("disabled");
    });

    it("a contributor can edit and delete their own page on the pages list (control)", async () => {
      renderWithProviders(<PagesIndex />, {
        route: "/pages",
        path: "/pages",
        user: "contributor",
        handlers: {
          pages: {
            data: {
              pages: {
                pages: [
                  {
                    id: 8,
                    ownerId: CONTRIBUTOR_ID,
                    title: { de: "Impressum", en: "Imprint" },
                    slug: { de: "impressum", en: "imprint" },
                    status: PublishStatus.DRAFT,
                    intro: { de: "", en: "" },
                    content: { de: "", en: "" },
                  },
                ],
                totalCount: 1,
              },
            },
          },
        },
      });
      const row = page.getByRole("row", { name: /Imprint/ });
      await expect.element(row).toBeVisible();

      await expect
        .element(row.getByRole("button", { name: "Delete page" }))
        .toBeEnabled();
      await expect
        .element(row.getByRole("link", { name: "Edit page" }))
        .not.toHaveAttribute("disabled");
    });
  });

  describe("keyword search", () => {
    it("[BUG] KB-5 the keyword search keeps its accessible name after text is typed", async () => {
      renderEvents();
      await expect
        .element(page.getByRole("row", { name: /Jazz night/ }))
        .toBeVisible();
      await expect
        .element(keywordSearch())
        .toHaveAccessibleName("Keyword search");

      // hold on to the element itself: the name-based locator is what this test checks
      const search = page.elementLocator(keywordSearch().element());
      await userEvent.type(search, "jazz");
      await expect.element(search).toHaveValue("jazz");
      await expect
        .element(page.getByRole("button", { name: "Clear selected element" }))
        .toBeVisible();

      await expect
        .element(search, BUG_ASSERT)
        .toHaveAccessibleName("Keyword search");
    });
  });

  describe("English texts", () => {
    const openFilter = async () => {
      await expect
        .element(page.getByRole("row", { name: /Jazz night/ }))
        .toBeVisible();
      await page.getByRole("button", { name: "Filter", exact: true }).click();
      await expect
        .element(page.getByRole("group").filter({ hasText: "Draft" }).first())
        .toBeVisible();
    };

    it("[BUG] KB-602 the status filter group is labelled 'Publication status'", async () => {
      renderEvents();
      await openFilter();

      await expect
        .element(
          page.getByRole("group", { name: "Publication status", exact: true }),
          BUG_ASSERT
        )
        .toBeVisible();
    });

    it("[BUG] KB-602 the filter panel's apply button is not labelled with the German 'Filtern'", async () => {
      renderEvents();
      await openFilter();
      await expect
        .element(page.getByRole("button", { name: "Reset", exact: true }))
        .toBeVisible();

      await expect
        .element(
          page.getByRole("button", { name: "Filtern", exact: true }),
          BUG_ASSERT
        )
        .not.toBeInTheDocument();
    });

    it("[BUG] KB-602 the German status filter group is labelled 'Publikationsstatus'", async () => {
      await i18n.changeLanguage("de");
      renderWithProviders(<EventsIndex />, {
        route: "/events",
        path: "/events",
        user: "editor",
        handlers: {
          events: {
            data: {
              events: { events: [eventRow(1, "Jazz night")], totalCount: 1 },
              moduleTaxonomies: [eventTypeTaxonomy()],
            },
          },
        },
      });
      await expect
        .element(page.getByRole("row", { name: /Jazz night/ }))
        .toBeVisible();
      await page.getByRole("button", { name: "Filter", exact: true }).click();
      await expect
        .element(page.getByRole("group").filter({ hasText: "Entwurf" }).first())
        .toBeVisible();

      await expect
        .element(
          page.getByRole("group", { name: "Publikationsstatus", exact: true }),
          BUG_ASSERT
        )
        .toBeVisible();
    });

    it("[BUG] KB-602 the delete dialog for an event does not ask about deleting 'the user'", async () => {
      renderEvents();
      await expect
        .element(page.getByRole("row", { name: /Theatre evening/ }))
        .toBeVisible();
      await page
        .getByRole("row", { name: /Theatre evening/ })
        .getByRole("button", { name: "Delete event" })
        .click();
      const dialog = page.getByRole("alertdialog");
      await expect.element(dialog).toBeVisible();
      await expect
        .element(dialog)
        .toMatchTextContent(/Do you really want to delete/);

      expect(dialog.element().textContent).not.toMatch(/the user/i);
    });
  });
});
