/**
 * Round `admin`: picking a new day for an event date row (modules/Events/forms/ModuleForm.tsx, the row's date picker)
 * on Update and on Create. Begin and End must move to the picked day and keep their times.
 * Times are Europe/Berlin. The times are not edited here (an edited time changes the row's date value in place,
 * an open bug), and no date near a clock change is used.
 */
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { EventsUpdate } from "~/modules/Events/Update";
import { EventsCreate } from "~/modules/Events/Create";
import { mockWindowFetch, renderWithProviders } from "../../support/render";
import {
  eventFixture,
  eventTypeTaxonomy,
  updateQueryResult,
  updateRoute,
} from "../events/fixtures";

const dateInput = () =>
  page.getByRole("textbox", { name: "Date", exact: true });
const beginInput = () =>
  page.getByRole("textbox", { name: "Begin", exact: true });
const endInput = () => page.getByRole("textbox", { name: "End", exact: true });
/** The date picker's day button; the calendar opens when the row's Date field gets the focus. */
const dayButton = (day: Date) => {
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    new Intl.DateTimeFormat("en-GB", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    })
      .formatToParts(day)
      .find((p) => p.type === type)?.value ?? "";
  return page.getByRole("button", {
    name: `Choose ${part("weekday")}, ${part("day")} ${part("month")} ${part("year")}`,
    exact: true,
  });
};

const pickDay = async (day: Date) => {
  await dateInput().click();
  await dayButton(day).click();
};

const ddMMyy = (d: Date) =>
  [d.getDate(), d.getMonth() + 1, d.getFullYear() % 100]
    .map((n) => String(n).padStart(2, "0"))
    .join("/");

/** Day and wall-clock time of an ISO timestamp as the browser (Europe/Berlin) reads it. */
const dayAndTime = (iso: string) => {
  const d = new Date(iso);
  return {
    day: d.toDateString(),
    time: `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`,
  };
};

describe("Event date row: picking a new day", () => {
  it("[BUG] KB-11903 on Update, picking a new day sends begin and end on that day with their times kept AG-ED1", async () => {
    mockWindowFetch();
    // one row: Wednesday 2030-05-01, 10:00–18:00 CEST
    const r = renderWithProviders(<EventsUpdate />, {
      ...updateRoute(),
      user: "editor",
      handlers: {
        event: updateQueryResult(eventFixture()),
        eventUpdate: (v) => ({ data: { eventUpdate: { id: v.id } } }),
      },
    });
    await expect.element(beginInput()).toHaveValue("10:00");
    await expect.element(dateInput()).toHaveValue("01/05/30");

    await pickDay(new Date(2030, 4, 3));
    await expect.element(dateInput()).toHaveValue("03/05/30");
    await expect.element(beginInput()).toHaveValue("10:00");
    await expect.element(endInput()).toHaveValue("18:00");

    await page.getByRole("button", { name: "Update" }).click();
    await expect.poll(() => r.apollo.callsOf("eventUpdate").length).toBe(1);
    // Friday 2030-05-03 00:00 CEST; 10:00 and 18:00 CEST
    expect(r.apollo.lastCall("eventUpdate")?.variables.data.dates).toEqual([
      {
        id: 101,
        date: "2030-05-02T22:00:00.000Z",
        begin: "2030-05-03T08:00:00.000Z",
        end: "2030-05-03T16:00:00.000Z",
      },
    ]);
  });

  it("[BUG] KB-11903 on Create, picking a new day for the default row sends begin and end on that day with their times kept AG-ED2", async () => {
    const r = renderWithProviders(<EventsCreate />, {
      route: "/events/create",
      path: "/events/create",
      user: "editor",
      // Create's taxonomy query is also named `event`
      handlers: {
        event: { data: { moduleTaxonomies: [eventTypeTaxonomy()] } },
        eventCreate: { data: { eventCreate: { id: 77 } } },
      },
    });
    const today = new Date();
    // another day of the month the picker opens on (today's month)
    const picked = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate() === 1 ? 2 : 1
    );
    await expect
      .element(page.getByRole("checkbox", { name: "Concert" }))
      .toBeVisible();
    await expect.element(dateInput()).toHaveValue(ddMMyy(today));

    await userEvent.fill(
      page.getByRole("textbox", { name: "Title (de)" }),
      "Neues Konzert"
    );
    await userEvent.fill(
      page.getByRole("textbox", { name: "Slug (de)" }),
      "neues-konzert"
    );
    const description = page.getByRole("textbox", {
      name: "Description (DE)",
      exact: true,
    });
    await userEvent.click(description);
    await userEvent.keyboard("Ein Abend");
    await expect.element(description).toMatchTextContent("Ein Abend");

    await pickDay(picked);
    await expect.element(dateInput()).toHaveValue(ddMMyy(picked));
    await expect.element(beginInput()).toHaveValue("10:00");
    await expect.element(endInput()).toHaveValue("18:00");

    await page.getByRole("button", { name: "Save draft" }).click();
    await expect.poll(() => r.apollo.callsOf("eventCreate").length).toBe(1);
    const rows = r.apollo.lastCall("eventCreate")?.variables.data.dates.create;
    expect(rows).toHaveLength(1);
    expect(new Date(rows[0].date).toDateString()).toBe(picked.toDateString());
    expect({
      begin: dayAndTime(rows[0].begin),
      end: dayAndTime(rows[0].end),
    }).toEqual({
      begin: { day: picked.toDateString(), time: "10:00" },
      end: { day: picked.toDateString(), time: "18:00" },
    });
  });
});
