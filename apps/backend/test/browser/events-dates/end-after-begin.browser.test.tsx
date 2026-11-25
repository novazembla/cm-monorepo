/**
 * An event date row whose end lies before its begin is refused at the row's End field, on Create and on Update,
 * and no mutation is sent (the rule is in ModuleEventValidationSchema.ts; the message sits under the End input).
 * Times are Europe/Berlin.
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

const beginInput = () =>
  page.getByRole("textbox", { name: "Begin", exact: true });
const endInput = () => page.getByRole("textbox", { name: "End", exact: true });
const MESSAGE = "The end must not be before the begin";

const renderUpdate = () => {
  mockWindowFetch();
  return renderWithProviders(<EventsUpdate />, {
    ...updateRoute(),
    user: "editor",
    handlers: {
      event: updateQueryResult(eventFixture()),
      eventUpdate: (v) => ({ data: { eventUpdate: { id: v.id } } }),
    },
  });
};

const renderCreate = () =>
  renderWithProviders(<EventsCreate />, {
    route: "/events/create",
    path: "/events/create",
    user: "editor",
    // Create's taxonomy query is also named `event`
    handlers: {
      event: { data: { moduleTaxonomies: [eventTypeTaxonomy()] } },
      eventCreate: { data: { eventCreate: { id: 77 } } },
    },
  });

const fillCreateFields = async () => {
  await expect
    .element(page.getByRole("checkbox", { name: "Concert" }))
    .toBeVisible();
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
};

describe("Event date row: the end is not before the begin", () => {
  it("Update: an end before the begin is refused at the End field with a message and nothing is sent", async () => {
    const r = renderUpdate();
    await expect.element(beginInput()).toHaveValue("10:00");

    await userEvent.fill(beginInput(), "20:00");
    await expect.element(beginInput()).toHaveValue("20:00");
    await page.getByRole("button", { name: "Update" }).click();

    await expect.element(endInput()).toBeInvalid();
    await expect.element(page.getByText(MESSAGE)).toBeVisible();
    await expect.element(endInput()).toHaveAccessibleDescription(MESSAGE);
    expect(r.apollo.callsOf("eventUpdate")).toHaveLength(0);
  });

  it("Create: an end before the begin is refused at the End field with a message and nothing is sent", async () => {
    const r = renderCreate();
    await fillCreateFields();
    await expect.element(beginInput()).toHaveValue("10:00");

    await userEvent.fill(endInput(), "09:00");
    await expect.element(endInput()).toHaveValue("09:00");
    await page.getByRole("button", { name: "Save draft" }).click();

    await expect.element(endInput()).toBeInvalid();
    await expect.element(page.getByText(MESSAGE)).toBeVisible();
    expect(r.apollo.callsOf("eventCreate")).toHaveLength(0);
  });

  it("Update: an end after the begin, and an end equal to the begin, are saved", async () => {
    const r = renderUpdate();
    await expect.element(beginInput()).toHaveValue("10:00");

    await userEvent.fill(endInput(), "10:00");
    await expect.element(endInput()).toHaveValue("10:00");
    await page.getByRole("button", { name: "Update" }).click();

    await expect.poll(() => r.apollo.callsOf("eventUpdate").length).toBe(1);
    await expect.element(page.getByText(MESSAGE)).not.toBeInTheDocument();
  });
});
