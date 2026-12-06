/**
 * The Preview button of the Events, Pages and Tours update screens asks to save first when the form
 * has unsaved changes, and "Save and preview" saves, then opens the preview of the saved record.
 * The Locations screen is covered in depth in `locations/update-preview.browser.test.tsx`.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { EventsUpdate } from "~/modules/Events/Update";
import { PagesUpdate } from "~/modules/Pages/Update";
import { ToursUpdate } from "~/modules/Tours/Update";
import type { GqlVariables } from "../../support/apollo";
import { mockWindowFetch, renderWithProviders } from "../../support/render";
import {
  pageFixture,
  pageHandlers,
  pageUpdateRoute,
  tourFixture,
  tourHandlers,
  tourUpdateRoute,
} from "../../support/data";
import {
  eventFixture,
  eventTypeTaxonomy,
  updateQueryResult,
  updateRoute,
} from "../events/fixtures";

const ticketAnswer = {
  data: {
    previewTicket: {
      __typename: "PreviewTicket",
      ticket: "v1.sealed",
      expires: "2030-01-01T00:00:00.000Z",
    },
  },
};

const stubTab = () => {
  const tab = {
    document: document.implementation.createHTMLDocument(""),
    opener: window as Window | null,
    close: vi.fn(),
  };
  vi.spyOn(window, "open").mockReturnValue(tab as unknown as Window);
  const posted: string[][] = [];
  vi.spyOn(HTMLFormElement.prototype, "submit").mockImplementation(function (
    this: HTMLFormElement
  ) {
    posted.push([...new FormData(this).values()].map(String));
  });
  return { tab, posted };
};

afterEach(() => {
  vi.restoreAllMocks();
});

const titleDe = () => page.getByRole("textbox", { name: "Title (de)" });

const screens = [
  {
    name: "Events",
    updateOperation: "eventUpdate",
    render: () =>
      renderWithProviders(<EventsUpdate />, {
        ...updateRoute(),
        user: "editor",
        config: { mapStyleUrl: "" },
        handlers: {
          event: updateQueryResult(eventFixture(), [eventTypeTaxonomy()]),
          eventUpdate: (v: GqlVariables) => ({
            data: { eventUpdate: { id: v.id } },
          }),
          previewTicket: ticketAnswer,
        },
      }),
  },
  {
    name: "Pages",
    updateOperation: "pageUpdate",
    render: () =>
      renderWithProviders(<PagesUpdate />, {
        ...pageUpdateRoute(),
        user: "editor",
        handlers: {
          ...pageHandlers({ page: pageFixture() }),
          previewTicket: ticketAnswer,
        },
      }),
  },
  {
    name: "Tours",
    updateOperation: "tourUpdate",
    render: () =>
      renderWithProviders(<ToursUpdate />, {
        ...tourUpdateRoute(31),
        user: "editor",
        handlers: {
          ...tourHandlers({ tour: tourFixture() }),
          previewTicket: ticketAnswer,
        },
      }),
  },
];

describe.each(screens)(
  "$name Update: Preview with unsaved changes",
  (screen) => {
    it("asks first; Cancel changes nothing; Save and preview saves and posts the ticket", async () => {
      mockWindowFetch();
      const { tab, posted } = stubTab();
      const r = screen.render();
      await expect.element(titleDe()).toBeVisible();
      await vi.waitFor(async () =>
        expect((titleDe().element() as HTMLInputElement).value).not.toBe("")
      );
      await userEvent.type(titleDe(), " Nord");

      await page.getByRole("button", { name: "Preview" }).click();
      await expect.element(page.getByRole("alertdialog")).toBeVisible();
      await page
        .getByRole("alertdialog")
        .getByRole("button", { name: "Cancel" })
        .click();
      await expect
        .poll(() => page.getByRole("alertdialog").elements().length)
        .toBe(0);
      expect(r.apollo.callsOf(screen.updateOperation)).toHaveLength(0);
      expect(r.apollo.callsOf("previewTicket")).toHaveLength(0);

      await page.getByRole("button", { name: "Preview" }).click();
      await page
        .getByRole("alertdialog")
        .getByRole("button", { name: "Save and preview" })
        .click();

      await vi.waitFor(() => expect(posted).toEqual([["v1.sealed"]]));
      expect(r.apollo.callsOf(screen.updateOperation)).toHaveLength(1);
      expect(tab.close).not.toHaveBeenCalled();
    });
  }
);
