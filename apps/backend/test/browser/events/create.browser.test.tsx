/**
 * WP6 browser: Events Create screen (modules/Events/Create.tsx, docs 04 §4.4 "Create").
 * Test plan Appendix F: UI-c1 … UI-c5.
 */
import i18n from "i18next";
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { PublishStatus } from "@culturemap/core";
import { EventsCreate } from "~/modules/Events/Create";
import { renderWithProviders } from "../../support/render";
import type { GqlHandler } from "../../support/apollo";
import {
  eventTypeTaxonomy,
  savedToasts,
  savedToastsAddedSince,
} from "./fixtures";
import { present } from "../../support/narrow";

const renderCreate = (
  eventCreate: GqlHandler = { data: { eventCreate: { id: 77 } } }
) =>
  renderWithProviders(<EventsCreate />, {
    route: "/events/create",
    path: "/events/create",
    user: "editor",
    // Create's taxonomy query is also named `event`
    handlers: {
      event: { data: { moduleTaxonomies: [eventTypeTaxonomy()] } },
      eventCreate,
    },
  });

const titleDe = () => page.getByRole("textbox", { name: "Title (de)" });
const slugDe = () => page.getByRole("textbox", { name: "Slug (de)" });
const descriptionDe = () =>
  page.getByRole("textbox", { name: "Description (DE)", exact: true });
const saveDraft = () => page.getByRole("button", { name: "Save draft" });

const fillRequired = async () => {
  await expect
    .element(page.getByRole("checkbox", { name: "Concert" }))
    .toBeVisible();
  await userEvent.fill(titleDe(), "Neues Konzert");
  await userEvent.fill(slugDe(), "neues-konzert");
  await userEvent.click(descriptionDe());
  await userEvent.keyboard("Ein Abend");
  await expect.element(descriptionDe()).toMatchTextContent("Ein Abend");
};

describe("Events Create", () => {
  it("UI-c1 submitting the empty form shows errors on Title (DE), Slug (DE) and Description", async () => {
    const r = renderCreate();
    await expect
      .element(page.getByRole("checkbox", { name: "Concert" }))
      .toBeVisible();

    await saveDraft().click();

    await expect.element(titleDe()).toBeInvalid();
    await expect.element(slugDe()).toBeInvalid();
    await expect.element(titleDe()).toHaveAccessibleDescription(/required/i);
    await expect.element(slugDe()).toHaveAccessibleDescription(/required/i);
    // the tiptap editor carries no aria-invalid; its message is the third "required" text on the page
    await expect
      .poll(() => page.getByText(/This field is a required field/).all().length)
      .toBe(3);
    expect(r.apollo.callsOf("eventCreate")).toHaveLength(0);
  });

  it("UI-c2 a filled form sends one eventCreate with owner, dates.create, forced English slug, Draft status and terms", async () => {
    const r = renderCreate();
    await fillRequired();
    await page.getByText("Theatre", { exact: true }).click();

    await saveDraft().click();
    await expect.poll(() => r.apollo.callsOf("eventCreate").length).toBe(1);

    const data = present(
      r.apollo.lastCall("eventCreate"),
      "the eventCreate call"
    ).variables.data;
    const { dates, ...rest } = data;
    expect(rest).toEqual({
      owner: { connect: { id: 2 } },
      address: "",
      organiser: "",
      isFree: false,
      ticketFee: "",
      isImported: false,
      fullAddress: {},
      directions: null,
      hasOwnPlace: false,
      lat: null,
      lng: null,
      status: PublishStatus.DRAFT,
      terms: { connect: [{ id: 2 }] },
      socialMedia: { facebook: "", instagram: "", website: "" },
      title: { de: "Neues Konzert" },
      slug: { de: "neues-konzert", en: "neues-konzert-en" },
      description: { de: "<p>Ein Abend</p>" },
      metaDesc: { de: "" },
    });
    // default row: today 10:00–18:00 local time (Berlin)
    expect(dates.create).toHaveLength(1);
    const [row] = dates.create;
    expect([
      new Date(row.begin).getHours(),
      new Date(row.begin).getMinutes(),
    ]).toEqual([10, 0]);
    expect([
      new Date(row.end).getHours(),
      new Date(row.end).getMinutes(),
    ]).toEqual([18, 0]);
    expect(new Date(row.date).toDateString()).toBe(new Date().toDateString());
  });

  it("the city of the full address opens with the default city, in English and German", async () => {
    renderCreate();
    const cityField = page.getByRole("textbox", { name: "City", exact: true });
    await expect.element(cityField).toHaveValue("Berlin");

    await i18n.changeLanguage("de");

    await expect
      .element(page.getByRole("textbox", { name: "Stadt", exact: true }))
      .toHaveValue("Berlin");
  });

  it("a full address with street, house number and postcode sends all four fields with the default city", async () => {
    const r = renderCreate();
    await fillRequired();
    await userEvent.fill(
      page.getByRole("textbox", { name: "Street (1)" }),
      "Hauptstrasse"
    );
    await userEvent.fill(
      page.getByRole("textbox", { name: "House Number" }),
      "12a"
    );
    await userEvent.fill(
      page.getByRole("textbox", { name: "Post Code" }),
      "10115"
    );

    await saveDraft().click();
    await expect.poll(() => r.apollo.callsOf("eventCreate").length).toBe(1);

    expect(
      r.apollo.lastCall("eventCreate")?.variables.data.fullAddress
    ).toEqual({
      street1: "Hauptstrasse",
      houseNumber: "12a",
      postCode: "10115",
      city: "Berlin",
    });
  });

  it("UI-c3 a 'Slug is not unique' error is shown at the slug field", async () => {
    const r = renderCreate({
      errors: [{ message: "Slug is not unique in [de]" }],
    });
    await fillRequired();

    await saveDraft().click();
    await expect.poll(() => r.apollo.callsOf("eventCreate").length).toBe(1);

    await expect.element(slugDe()).toBeInvalid();
    await expect.element(slugDe()).toHaveAccessibleDescription(/not unique/);
    await expect
      .element(
        page.getByText(
          /Something went wrong and the needed information could not be processed/
        )
      )
      .not.toBeInTheDocument();
    expect(r.history.location.pathname).toBe("/events/create");
  });

  it("UI-c4 any other error shows the write-error message and stays on the page", async () => {
    const r = renderCreate({ errors: [{ message: "Internal server error" }] });
    await fillRequired();

    await saveDraft().click();
    await expect
      .element(
        page.getByText(
          "Something went wrong and the needed information could not be processed. Please try again later"
        )
      )
      .toBeVisible();
    await expect.element(slugDe()).not.toBeInvalid();
    expect(r.history.location.pathname).toBe("/events/create");
  });

  it("UI-c5 success shows the saved toast and navigates to /events/update/<id>", async () => {
    const r = renderCreate({ data: { eventCreate: { id: 77 } } });
    await fillRequired();

    const toastsBefore = savedToasts();
    await saveDraft().click();
    await expect
      .poll(() => r.history.location.pathname)
      .toBe("/events/update/77");
    await expect.poll(savedToastsAddedSince(toastsBefore)).toBe(1);
  });
});
