/**
 * Round `chakra`: the date field of an event date row (modules/Events/forms/ModuleForm.tsx) from the keyboard.
 * The calendar opens when the field gets the focus; ArrowDown moves into the day grid; Escape closes it;
 * Tab leaves for the Begin field. Typed text is kept only when it is a date. German writes dd.MM.yy and
 * names months, weekdays and day buttons in German; English writes dd/MM/yy.
 */
import { afterEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import i18n from "i18next";
import { EventsUpdate } from "~/modules/Events/Update";
import { mockWindowFetch, renderWithProviders } from "../../support/render";
import {
  eventFixture,
  updateQueryResult,
  updateRoute,
} from "../events/fixtures";

let dateLabel = "Date";
const dateInput = () =>
  page.getByRole("textbox", { name: dateLabel, exact: true });
const beginInput = () =>
  page.getByRole("textbox", { name: "Begin", exact: true });
const dayButton = (name: string) =>
  page.getByRole("button", { name, exact: true });

const renderUpdate = async (shown = "01/05/30") => {
  mockWindowFetch();
  renderWithProviders(<EventsUpdate />, {
    ...updateRoute(),
    user: "editor",
    handlers: {
      event: updateQueryResult(eventFixture()),
      eventUpdate: (v) => ({ data: { eventUpdate: { id: v.id } } }),
    },
  });
  await expect.element(dateInput()).toHaveValue(shown);
};

afterEach(() => {
  dateLabel = "Date";
});

describe("Event date row: the date field from the keyboard", () => {
  it("opens the calendar when the field gets the focus, and Escape closes it", async () => {
    await renderUpdate();
    await expect
      .element(dayButton("Choose Friday, 3 May 2030"))
      .not.toBeInTheDocument();
    (dateInput().element() as HTMLElement).focus();
    await expect.element(dayButton("Choose Friday, 3 May 2030")).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect
      .element(dayButton("Choose Friday, 3 May 2030"))
      .not.toBeInTheDocument();
    await expect.element(dateInput()).toHaveFocus();
  });

  it("ArrowDown moves into the day grid, the arrow keys move the day and Enter picks it", async () => {
    await renderUpdate();
    (dateInput().element() as HTMLElement).focus();
    await userEvent.keyboard("{ArrowDown}");
    await expect
      .element(dayButton("Selected date. Wednesday, 1 May 2030"))
      .toHaveFocus();
    await userEvent.keyboard("{ArrowRight}{ArrowRight}{Enter}");
    await expect.element(dateInput()).toHaveValue("03/05/30");
    await expect
      .element(dayButton("Choose Friday, 3 May 2030"))
      .not.toBeInTheDocument();
    await expect.element(dateInput()).toHaveFocus();
  });

  it("Tab leaves the date field for the Begin field", async () => {
    await renderUpdate();
    (dateInput().element() as HTMLElement).focus();
    await userEvent.tab();
    await expect.element(beginInput()).toHaveFocus();
  });

  it("typed text is a date or it is dropped: a date is kept, anything else restores the previous date", async () => {
    await renderUpdate();
    await userEvent.fill(dateInput(), "04/05/30");
    await userEvent.tab();
    await expect.element(dateInput()).toHaveValue("04/05/30");
    await userEvent.fill(dateInput(), "garbage");
    await userEvent.tab();
    await expect.element(dateInput()).toHaveValue("04/05/30");
  });

  it("in German the date is typed and shown as dd.MM.yy, month, weekday and day-button names are German", async () => {
    await i18n.changeLanguage("de");
    dateLabel = "Datum";
    await renderUpdate("01.05.30");
    await userEvent.fill(dateInput(), "05.05.30");
    await userEvent.tab();
    await expect.element(dateInput()).toHaveValue("05.05.30");
    await userEvent.click(dateInput());
    await expect
      .element(page.getByText("Mai 2030", { exact: true }))
      .toBeVisible();
    await expect.element(page.getByText(/^Mo\.?$/)).toBeVisible();
    await expect
      .element(dayButton("Ausgewähltes Datum: Sonntag, 5. Mai 2030"))
      .toBeVisible();
    await expect
      .element(dayButton("Freitag, 3. Mai 2030 auswählen"))
      .toBeVisible();
    await expect.element(dayButton("Vorheriger Monat")).toBeVisible();
    await expect.element(dayButton("Nächster Monat")).toBeVisible();
  });

  it("in English the previous and next buttons keep their English names", async () => {
    await renderUpdate();
    (dateInput().element() as HTMLElement).focus();
    await expect.element(dayButton("Switch to previous month")).toBeVisible();
    await expect.element(dayButton("Switch to next month")).toBeVisible();
  });
});
