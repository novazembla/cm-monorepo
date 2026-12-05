/**
 * WP6 browser: Events Update screen (modules/Events/Update.tsx + forms/ModuleForm.tsx).
 * Test plan Appendix F: UI-c6, UI-c7, UI-c8, UI-c9, UI-c9b, UI-c10, UI-c11, UI-c33.
 * Selector names: packages/api/test/support/README.md "Selector names (Events form)".
 */
import { describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { PublishStatus } from "@culturemap/core";
import { EventsUpdate } from "~/modules/Events/Update";
import type { GqlHandler, GqlVariables } from "../../support/apollo";
import { mockWindowFetch, renderWithProviders } from "../../support/render";
import {
  BUG_ASSERT,
  eventFixture,
  getSwitch,
  savedToasts,
  savedToastsAddedSince,
  toggleSwitch,
  updateQueryResult,
  updateRoute,
} from "./fixtures";

const okUpdate = (vars: GqlVariables) => ({
  data: { eventUpdate: { id: vars.id } },
});

// saving a published event fires 8 cache-warming fetches; keep them off the network
const renderUpdate = (
  opts: {
    user?: "editor" | "contributor" | "administrator";
    event?: Record<string, unknown>;
    eventUpdate?: GqlHandler;
  } = {}
) => {
  mockWindowFetch();
  return renderWithProviders(<EventsUpdate />, {
    ...updateRoute(),
    user: opts.user ?? "editor",
    handlers: {
      event: updateQueryResult(opts.event ?? eventFixture()),
      eventUpdate: opts.eventUpdate ?? okUpdate,
    },
  });
};

const titleDe = () => page.getByRole("textbox", { name: "Title (de)" });

describe("Events Update: load and submit", () => {
  it("UI-c6 populates the form from the event query, including the dates rows", async () => {
    const r = renderUpdate();

    await expect.element(titleDe()).toHaveValue("Jazzabend");
    expect(r.apollo.lastCall("event")?.variables).toEqual({ id: 12 });

    await expect
      .element(page.getByRole("textbox", { name: "Slug (de)" }))
      .toHaveValue("jazzabend");
    await expect
      .element(page.getByRole("textbox", { name: "Admission Fee" }))
      .toHaveValue("10 Euro");
    await expect
      .element(page.getByRole("textbox", { name: "Website" }))
      .toHaveValue("https://example.org");
    await expect
      .element(page.getByRole("textbox", { name: "Meta Description (de)" }))
      .toHaveValue("Meta");
    await expect
      .element(
        page.getByRole("textbox", { name: "Description (DE)", exact: true })
      )
      .toHaveTextContent("Beschreibung");
    await expect
      .element(page.getByRole("textbox", { name: "Address", exact: true }))
      .toHaveTextContent("Adresse 1");
    await expect
      .element(page.getByRole("checkbox", { name: "Concert" }))
      .toBeChecked();
    await expect
      .element(page.getByRole("checkbox", { name: "Theatre" }))
      .not.toBeChecked();
    await expect.element(getSwitch("This event is free")).not.toBeChecked();

    // select values: the combobox shows the chosen option's label
    await expect
      .poll(
        () =>
          page.getByRole("combobox", { name: "Publish status" }).element()
            .textContent
      )
      .toBe("Published");
    await expect
      .element(page.getByRole("combobox", { name: "Owner" }))
      .toHaveValue("Editor Test");

    // dates table: one row, 2030-05-01 10:00–18:00 Berlin
    await expect
      .element(page.getByRole("textbox", { name: "Date", exact: true }))
      .toHaveValue("01/05/30");
    await expect
      .element(page.getByRole("textbox", { name: "Begin", exact: true }))
      .toHaveValue("10:00");
    await expect
      .element(page.getByRole("textbox", { name: "End", exact: true }))
      .toHaveValue("18:00");
  });

  it("an event stored with an empty full address opens with an empty city", async () => {
    renderUpdate();
    await expect.element(titleDe()).toHaveValue("Jazzabend");

    await expect
      .element(page.getByRole("textbox", { name: "City", exact: true }))
      .toHaveValue("");
  });

  it("UI-c7 submits eventUpdate with locations.set, dates with ids, terms.set and no heroImage", async () => {
    const r = renderUpdate();
    await expect.element(titleDe()).toHaveValue("Jazzabend");

    const toastsBefore = savedToasts();
    await page.getByRole("button", { name: "Update" }).click();
    await expect.poll(() => r.apollo.lastCall("eventUpdate")).toBeDefined();

    expect(r.apollo.lastCall("eventUpdate")?.variables).toEqual({
      id: 12,
      data: {
        owner: { connect: { id: 2 } },
        locations: { set: [] },
        address: "<p>Adresse 1</p>",
        organiser: "<p>Veranstalter</p>",
        isFree: false,
        ticketFee: "10 Euro",
        isImported: false,
        fullAddress: {},
        directions: null,
        hasOwnPlace: false,
        lat: null,
        lng: null,
        placeTerms: { set: [] },
        dates: [
          {
            id: 101,
            date: "2030-04-30T22:00:00.000Z",
            begin: "2030-05-01T08:00:00.000Z",
            end: "2030-05-01T16:00:00.000Z",
          },
        ],
        status: PublishStatus.PUBLISHED,
        socialMedia: {
          website: "https://example.org",
          facebook: "",
          instagram: "",
        },
        terms: { set: [{ id: 1 }] },
        title: { de: "Jazzabend", en: "Jazz night" },
        slug: { de: "jazzabend", en: "jazz-night" },
        description: { de: "<p>Beschreibung</p>", en: "<p>Description</p>" },
        metaDesc: { de: "Meta" },
      },
    });
    await expect.poll(savedToastsAddedSince(toastsBefore)).toBe(1);
  });
});

describe("Events Update: fields by state and role", () => {
  it("UI-c8 hides the Ticket Fee field while 'This event is free' is on and shows it again when off", async () => {
    renderUpdate();
    const fee = page.getByRole("textbox", { name: "Admission Fee" });
    await expect.element(fee).toBeVisible();

    await toggleSwitch("This event is free");
    await expect.element(getSwitch("This event is free")).toBeChecked();
    await expect.element(fee).not.toBeInTheDocument();

    await toggleSwitch("This event is free");
    await expect.element(fee).toBeVisible();
  });
});

const statusSelect = () =>
  page.getByRole("combobox", { name: "Publish status" });
const option = (name: string) =>
  page.getByRole("option", { name, exact: true });
const ALL_STATUS_OPTIONS = [
  "Suggestion",
  "Imported",
  "Imported with warning(s)",
  "Draft",
  "For review",
  "Rejected",
  "Published",
  "Trashed",
];

describe("Events Update: status options and owner by role", () => {
  it("UI-c9 (control) an editor can choose every publish status", async () => {
    renderUpdate({
      user: "editor",
      event: eventFixture({ status: PublishStatus.DRAFT }),
    });
    await expect.element(titleDe()).toHaveValue("Jazzabend");

    await statusSelect().click();
    for (const name of ALL_STATUS_OPTIONS)
      await expect.element(option(name)).toBeEnabled();
  });

  // UI-c9: the options Published and Rejected are disabled items of the status combobox for a contributor.
  it("a contributor cannot choose Published or Rejected", async () => {
    renderUpdate({
      user: "contributor",
      event: eventFixture({ ownerId: 3, status: PublishStatus.DRAFT }),
    });
    await expect.element(titleDe()).toHaveValue("Jazzabend");

    await statusSelect().click();
    await expect.element(option("Draft")).toBeVisible();
    await expect.element(option("Published"), BUG_ASSERT).toBeDisabled();
    await expect.element(option("Rejected"), BUG_ASSERT).toBeDisabled();
  });

  it("a contributor on their own event can choose only Draft, For review and Trashed", async () => {
    renderUpdate({
      user: "contributor",
      event: eventFixture({ ownerId: 3, status: PublishStatus.DRAFT }),
    });
    await expect.element(titleDe()).toHaveValue("Jazzabend");

    await statusSelect().click();
    for (const name of ["Draft", "For review", "Trashed"])
      await expect.element(option(name)).toBeEnabled();
    for (const name of ["Suggestion", "Imported", "Imported with warning(s)"])
      await expect.element(option(name), BUG_ASSERT).toBeDisabled();
  });

  // UI-c10: the owner combobox is disabled when the user may not change the owner.
  it("the owner select is disabled for a contributor on another user's event", async () => {
    renderUpdate({ user: "contributor", event: eventFixture({ ownerId: 2 }) });
    await expect.element(titleDe()).toHaveValue("Jazzabend");
    await expect
      .element(page.getByRole("combobox", { name: "Owner" }))
      .toBeVisible();

    await expect
      .element(page.getByRole("combobox", { name: "Owner" }), BUG_ASSERT)
      .toBeDisabled();
  });

  it("UI-c10 (control) the owner select is enabled for an editor", async () => {
    renderUpdate({ user: "editor", event: eventFixture({ ownerId: 3 }) });
    await expect.element(titleDe()).toHaveValue("Jazzabend");

    await expect
      .element(page.getByRole("combobox", { name: "Owner" }))
      .toBeEnabled();
  });
});

describe("Events Update: contributor", () => {
  it("a contributor sees the Update button on their own event", async () => {
    renderUpdate({
      user: "contributor",
      event: eventFixture({ ownerId: 3, status: PublishStatus.DRAFT }),
    });
    await expect.element(titleDe()).toHaveValue("Jazzabend");

    await expect
      .element(page.getByRole("button", { name: "Update" }), BUG_ASSERT)
      .toBeVisible();
  });

  it("an editor can change the 'automatically imported' switch (control)", async () => {
    renderUpdate({
      user: "editor",
      event: eventFixture({ ownerId: 3, status: PublishStatus.DRAFT }),
    });
    await expect.element(titleDe()).toHaveValue("Jazzabend");

    await expect
      .element(getSwitch("This event is automatically imported and updated"))
      .toBeEnabled();
  });

  it("a contributor opening an event they may not read sees no Update button", async () => {
    mockWindowFetch();
    renderWithProviders(<EventsUpdate />, {
      ...updateRoute(),
      user: "contributor",
      handlers: {
        event: {
          errors: [{ message: "Access Denied" }],
          data: { event: null, adminUsers: [], moduleTaxonomies: [] },
        },
      },
    });
    await expect
      .element(page.getByRole("link", { name: "Cancel" }))
      .toBeVisible();

    await expect
      .element(page.getByRole("button", { name: "Update" }))
      .not.toBeInTheDocument();
  });

  it("a contributor cannot change the 'automatically imported' switch on their own event", async () => {
    renderUpdate({
      user: "contributor",
      event: eventFixture({ ownerId: 3, status: PublishStatus.DRAFT }),
    });
    await expect.element(titleDe()).toHaveValue("Jazzabend");

    const isImported = getSwitch(
      "This event is automatically imported and updated"
    );
    await expect
      .poll(() => {
        const el = isImported.query() as HTMLInputElement | null;
        return el === null ? "absent" : el.disabled ? "disabled" : "enabled";
      }, BUG_ASSERT)
      .not.toBe("enabled");
  });
});

describe("Events Update: the status after a save", () => {
  const answerFORREVIEW = (vars: GqlVariables) => ({
    data: {
      eventUpdate: {
        id: vars.id,
        ownerId: 2,
        title: { de: "Jazzabend", en: "Jazz night" },
        slug: { de: "jazzabend", en: "jazz-night" },
        status: PublishStatus.FORREVIEW,
        description: { de: "", en: "" },
        socialMedia: {},
      },
    },
  });

  it("the next save sends the status the API answered to the first one, not the one that was sent (a save of a published event can go back to review)", async () => {
    const r = renderUpdate({
      event: eventFixture({ status: PublishStatus.PUBLISHED }),
      eventUpdate: answerFORREVIEW,
    });
    await expect.element(titleDe()).toHaveValue("Jazzabend");

    await page.getByRole("button", { name: "Update" }).click();
    await expect.poll(() => r.apollo.callsOf("eventUpdate")).toHaveLength(1);
    expect(r.apollo.lastCall("eventUpdate")?.variables.data.status).toBe(
      PublishStatus.PUBLISHED
    );

    await expect
      .element(page.getByRole("button", { name: "Update" }))
      .toBeEnabled();
    await page.getByRole("button", { name: "Update" }).click();
    await expect.poll(() => r.apollo.callsOf("eventUpdate")).toHaveLength(2);
    expect(r.apollo.lastCall("eventUpdate")?.variables.data.status).toBe(
      PublishStatus.FORREVIEW
    );
  });

  it("the Publish status select shows the status the API answered after a save", async () => {
    const r = renderUpdate({
      event: eventFixture({ status: PublishStatus.PUBLISHED }),
      eventUpdate: answerFORREVIEW,
    });
    await expect.element(titleDe()).toHaveValue("Jazzabend");

    await page.getByRole("button", { name: "Update" }).click();
    await expect.poll(() => r.apollo.lastCall("eventUpdate")).toBeDefined();

    await expect
      .poll(
        () =>
          page.getByRole("combobox", { name: "Publish status" }).element()
            .textContent
      )
      .toBe("For review");
  });
});
