/**
 * WP0 smoke: runtime proof of seams U1–U5. Mounts the Events update screen
 * (modules/Events/Update.tsx) with mocked data and finds every seam control by
 * role + accessible name (English UI). The names are listed in
 * packages/api/test/support/README.md, "Selector names (Events form)".
 */
import { describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { EventsUpdate } from "~/modules/Events/Update";
import { renderWithProviders } from "../../support/render";

const eventResponse = {
  data: {
    event: {
      id: 12,
      title: { de: "Titel", en: "Title" },
      slug: { de: "titel", en: "title" },
      description: { de: "<p>Beschreibung</p>", en: "<p>Description</p>" },
      metaDesc: { de: "", en: "" },
      status: 4,
      address: "<p>Adresse</p>",
      organiser: "<p>Veranstalter</p>",
      isFree: false,
      ticketFee: "",
      isImported: false,
      meta: {},
      socialMedia: {},
      ownerId: 2,
      createdAt: "2030-01-01T00:00:00.000Z",
      updatedAt: "2030-01-01T00:00:00.000Z",
      terms: [],
      primaryTerms: [],
      // 2030-05-01 10:00–18:00 Berlin (CEST)
      dates: [
        {
          id: 1,
          date: "2030-04-30T22:00:00.000Z",
          begin: "2030-05-01T08:00:00.000Z",
          end: "2030-05-01T16:00:00.000Z",
        },
      ],
      locations: [],
      heroImage: null,
    },
    adminUsers: [
      { id: 1, firstName: "Administrator", lastName: "Test" },
      { id: 2, firstName: "Editor", lastName: "Test" },
      { id: 3, firstName: "Contributor", lastName: "Test" },
    ],
    moduleTaxonomies: [],
  },
};

describe("WP0 smoke: Events form seams U1–U5", () => {
  it("every seam control has a role and an accessible name", async () => {
    renderWithProviders(<EventsUpdate />, {
      route: "/events/update/12",
      path: "/events/update/:id",
      user: "editor",
      handlers: { event: eventResponse },
    });

    // U2 status select, U1 owner select (the combobox input carries the field id -> <label for>)
    await expect
      .element(page.getByRole("combobox", { name: "Publish status" }))
      .toBeVisible();
    await expect
      .element(page.getByRole("combobox", { name: "Owner" }))
      .toBeVisible();

    // U3 location autocomplete (downshift inputId + labelId -> Chakra FormLabel "locationId-label")
    await expect
      .element(page.getByRole("combobox", { name: "Location", exact: true }))
      .toBeVisible();

    // U4 tiptap editors (role textbox + aria-label)
    await expect
      .element(
        page.getByRole("textbox", { name: "Description (DE)", exact: true })
      )
      .toBeVisible();
    await expect
      .element(page.getByRole("textbox", { name: "Address", exact: true }))
      .toBeVisible();
    await expect
      .element(page.getByRole("textbox", { name: "Organiser", exact: true }))
      .toBeVisible();

    // U5 dates row: "Begin" now names the begin input, "End" the end input
    await expect
      .element(page.getByRole("textbox", { name: "Date", exact: true }))
      .toBeVisible();
    await expect
      .element(page.getByRole("textbox", { name: "Begin", exact: true }))
      .toHaveValue("10:00");
    await expect
      .element(page.getByRole("textbox", { name: "End", exact: true }))
      .toHaveValue("18:00");
  });

  it("the Place section's controls have a role and an accessible name", async () => {
    renderWithProviders(<EventsUpdate />, {
      route: "/events/update/12",
      path: "/events/update/:id",
      user: "editor",
      handlers: { event: eventResponse },
    });

    const place = page.getByRole("group", { name: "Place", exact: true });
    await expect.element(place).toBeVisible();
    // the venue select and the free-text address keep their names inside the section
    await expect
      .element(place.getByRole("combobox", { name: "Location", exact: true }))
      .toBeVisible();
    await expect
      .element(place.getByRole("textbox", { name: "Address", exact: true }))
      .toBeVisible();

    // the full address: a group of six textboxes
    const fullAddress = place.getByRole("group", { name: "Full address" });
    await expect.element(fullAddress).toBeVisible();
    for (const name of [
      "Street (1)",
      "House Number",
      "Street (2)",
      "C/O",
      "Post Code",
      "City",
    ])
      await expect
        .element(fullAddress.getByRole("textbox", { name }))
        .toBeVisible();

    // the switch, off: the point, the directions and the place terms are hidden
    const own = page
      .getByRole("checkbox", { name: "Own place on the map (event location)" })
      .or(
        page.getByRole("switch", {
          name: "Own place on the map (event location)",
        })
      );
    await expect.element(own).not.toBeChecked();
    await expect
      .element(page.getByRole("spinbutton", { name: "Latitude" }))
      .not.toBeInTheDocument();
    await expect
      .element(page.getByRole("textbox", { name: "Directions", exact: true }))
      .not.toBeInTheDocument();
  });
});
