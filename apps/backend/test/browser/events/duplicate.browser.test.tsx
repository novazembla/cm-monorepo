/**
 * The Duplicate action of the Events list (modules/Events/Index.tsx, components/ui/ConfirmDialog.tsx
 * and the optional action of components/ui/AdminTable.tsx).
 *
 * Who may use it (as Edit), the dialog naming the event in both languages, Cancel, Yes (the mutation
 * with the id, the toast, the copy's edit route), a failed answer (the error above the list, the list
 * stays) and a double click (one call).
 */
import { beforeEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { PublishStatus } from "@culturemap/core";
import { EventsIndex } from "~/modules/Events/Index";
import { renderWithProviders } from "../../support/render";
import type { GqlHandler } from "../../support/apollo";
import { eventTypeTaxonomy } from "./fixtures";
import {
  WRITE_ERROR,
  gqlError,
  reserveHeaderSpace,
} from "../components/helpers";

const CONTRIBUTOR_ID = 3;
const OTHER_ID = 2;

const eventRow = (id: number, title: string, ownerId: number) => ({
  id,
  ownerId,
  owner: { id: ownerId, firstName: "Some", lastName: "Owner" },
  heroImage: null,
  firstEventDate: null,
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

const renderList = (
  opts: {
    user?: "editor" | "contributor";
    language?: "en" | "de";
    eventDuplicate?: GqlHandler;
    eventDelete?: GqlHandler;
  } = {}
) =>
  renderWithProviders(<EventsIndex />, {
    route: "/events",
    path: "/events",
    user: opts.user ?? "editor",
    language: opts.language,
    handlers: {
      events: {
        data: {
          events: {
            events: [
              eventRow(1, "Own jazz", CONTRIBUTOR_ID),
              eventRow(2, "Other theatre", OTHER_ID),
            ],
            totalCount: 2,
          },
          moduleTaxonomies: [eventTypeTaxonomy()],
        },
      },
      ...(opts.eventDelete ? { eventDelete: opts.eventDelete } : {}),
      eventDuplicate: opts.eventDuplicate ?? {
        data: { eventDuplicate: { id: 77 } },
      },
    },
  });

const row = (name: RegExp) => page.getByRole("row", { name });
const dialog = () => page.getByRole("alertdialog");
const openDialog = async (name: RegExp, button = "Duplicate event") => {
  await row(name).getByRole("button", { name: button }).click();
};
const yes = () => dialog().getByRole("button", { name: "Yes", exact: true });
const cancel = () =>
  dialog().getByRole("button", { name: "Cancel", exact: true });

/** The outermost toast elements that carry the text (the live region repeats it inside). */
const toastsWith = (text: string) =>
  [...document.querySelectorAll('[role="status"], [role="alert"]')].filter(
    (el) =>
      el.textContent?.includes(text) &&
      !el.parentElement?.closest('[role="status"], [role="alert"]')
  );

describe("Events list: duplicate", () => {
  beforeEach(() => reserveHeaderSpace());

  it("an editor can duplicate every row", async () => {
    renderList({ user: "editor" });
    await expect.element(row(/Own jazz/)).toBeVisible();
    for (const name of [/Own jazz/, /Other theatre/]) {
      await expect
        .element(row(name).getByRole("button", { name: "Duplicate event" }))
        .toBeEnabled();
    }
  });

  it("a contributor can duplicate their own row, not another's", async () => {
    renderList({ user: "contributor" });
    await expect.element(row(/Own jazz/)).toBeVisible();
    await expect
      .element(row(/Own jazz/).getByRole("button", { name: "Duplicate event" }))
      .toBeEnabled();
    await expect
      .element(
        row(/Other theatre/).getByRole("button", { name: "Duplicate event" })
      )
      .toBeDisabled();
  });

  it("the dialog names the event in English and asks Yes or Cancel", async () => {
    renderList();
    await openDialog(/Own jazz/);
    await expect
      .element(dialog().getByText("Duplicate „Own jazz“?"))
      .toBeVisible();
    await expect.element(yes()).toBeVisible();
    await expect.element(cancel()).toBeVisible();
    // not a delete dialog: no typed confirmation
    await expect.element(dialog().getByRole("textbox")).not.toBeInTheDocument();
  });

  it("the dialog names the event in German", async () => {
    renderList({ language: "de" });
    await openDialog(/Own jazz \(de\)/, "Veranstaltung duplizieren");
    await expect
      .element(dialog().getByText("„Own jazz (de)“ duplizieren?"))
      .toBeVisible();
    await expect
      .element(dialog().getByRole("button", { name: "Ja", exact: true }))
      .toBeVisible();
  });

  it("Cancel closes the dialog and sends nothing", async () => {
    const r = renderList();
    await openDialog(/Own jazz/);
    await cancel().click();
    await expect.element(dialog()).not.toBeInTheDocument();
    expect(r.apollo.callsOf("eventDuplicate")).toHaveLength(0);
    expect(r.history.location.pathname).toBe("/events");
  });

  it("Yes sends eventDuplicate with the id, shows the toast and opens the copy's edit form", async () => {
    const r = renderList();
    await openDialog(/Other theatre/);
    const before = toastsWith("Event duplicated");
    await yes().click();
    await expect
      .poll(() => r.history.location.pathname)
      .toBe("/events/update/77");
    expect(r.apollo.callsOf("eventDuplicate")).toHaveLength(1);
    expect(r.apollo.lastCall("eventDuplicate")?.variables).toEqual({ id: 2 });
    await expect
      .poll(
        () =>
          toastsWith("Event duplicated").filter((e) => !before.includes(e))
            .length
      )
      .toBe(1);
  });

  it("an error answer shows the write error above the list and stays on the list", async () => {
    const r = renderList({ eventDuplicate: gqlError() });
    await openDialog(/Own jazz/);
    await yes().click();
    await expect
      .element(page.getByText(WRITE_ERROR, { exact: false }))
      .toBeVisible();
    await expect.element(dialog()).not.toBeInTheDocument();
    await expect.element(row(/Own jazz/)).toBeVisible();
    expect(r.history.location.pathname).toBe("/events");
    expect(toastsWith("Event duplicated")).toHaveLength(0);
  });

  it("a double click on Yes sends one call", async () => {
    const hold = Promise.withResolvers<void>();
    const r = renderList({
      eventDuplicate: async () => {
        await hold.promise;
        return { data: { eventDuplicate: { id: 77 } } };
      },
    });
    await openDialog(/Own jazz/);
    await yes().dblClick();
    await expect.element(yes()).toBeDisabled();
    expect(r.apollo.callsOf("eventDuplicate")).toHaveLength(1);
    hold.resolve();
    await expect
      .poll(() => r.history.location.pathname)
      .toBe("/events/update/77");
    expect(r.apollo.callsOf("eventDuplicate")).toHaveLength(1);
  });

  it("Cancel is disabled while the copy is made", async () => {
    const hold = Promise.withResolvers<void>();
    const r = renderList({
      eventDuplicate: async () => {
        await hold.promise;
        return { data: { eventDuplicate: { id: 77 } } };
      },
    });
    await openDialog(/Own jazz/);
    await yes().click();
    await expect.element(cancel()).toBeDisabled();
    await userEvent.keyboard("{Escape}");
    await expect.element(dialog()).toBeVisible();
    hold.resolve();
    await expect
      .poll(() => r.history.location.pathname)
      .toBe("/events/update/77");
  });

  it("a failed duplicate followed by a failed delete shows the write error once", async () => {
    renderList({ eventDuplicate: gqlError(), eventDelete: gqlError() });
    await openDialog(/Own jazz/);
    await yes().click();
    await expect
      .element(page.getByText(WRITE_ERROR, { exact: false }))
      .toBeVisible();

    await row(/Own jazz/)
      .getByRole("button", { name: "Delete event" })
      .click();
    await userEvent.type(
      dialog().getByRole("textbox", { name: "Written delete confirmation." }),
      "DELETE"
    );
    await dialog().getByRole("button", { name: "Delete", exact: true }).click();
    await expect.element(dialog()).not.toBeInTheDocument();
    await expect
      .element(page.getByText(WRITE_ERROR, { exact: false }))
      .toBeVisible();
    expect(
      page.getByText(WRITE_ERROR, { exact: false }).elements()
    ).toHaveLength(1);
  });
});
