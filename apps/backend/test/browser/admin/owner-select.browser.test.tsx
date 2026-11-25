/**
 * Round two, admin SPA: the owner select on the update forms of events, locations and pages.
 * A non-editor may not hand content to another user, so the select is disabled for every
 * non-editor, also on their own records (plan round two §4.2).
 *
 * The owner combobox is found by either label: today's English text "Tour author" or the
 * intended "Owner", so these tests keep working when the label is fixed.
 */
import { describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { PublishStatus } from "@culturemap/core";
import { Update as EventUpdate } from "~/modules/Events/Update";
import { Update as LocationUpdate } from "~/modules/Locations/Update";
import { Update as PageUpdate } from "~/modules/Pages/Update";
import { mockWindowFetch, renderWithProviders } from "../../support/render";
import {
  ADMIN_USERS,
  BUG_ASSERT,
  eventFixture,
  updateQueryResult,
  updateRoute,
} from "../events/fixtures";

const ownerSelect = () =>
  page.getByRole("combobox", { name: /^(Tour author|Owner)$/ });
const titleDe = () => page.getByRole("textbox", { name: "Title (de)" });

const CONTRIBUTOR_ID = 3;

const locationFixture = (overrides: Record<string, unknown> = {}) => ({
  id: 7,
  title: { de: "Kulturhaus", en: "Culture house" },
  slug: { de: "kulturhaus", en: "culture-house" },
  description: { de: "", en: "" },
  metaDesc: { de: "", en: "" },
  address: {},
  contactInfo: {},
  accessibilityInformation: { de: "", en: "" },
  socialMedia: {},
  geoCodingInfo: {},
  meta: {},
  offers: { de: "", en: "" },
  lat: 52.5,
  lng: 13.4,
  eventLocationId: "",
  agency: "",
  status: PublishStatus.DRAFT,
  ownerId: CONTRIBUTOR_ID,
  createdAt: "2030-01-01T00:00:00.000Z",
  updatedAt: "2030-01-01T00:00:00.000Z",
  terms: [],
  primaryTerms: [],
  events: [],
  images: [],
  heroImage: null,
  ...overrides,
});

const pageFixture = (overrides: Record<string, unknown> = {}) => ({
  id: 8,
  title: { de: "Impressum", en: "Imprint" },
  slug: { de: "impressum", en: "imprint" },
  intro: { de: "", en: "" },
  content: { de: "<p>Inhalt</p>", en: "<p>Content</p>" },
  metaDesc: { de: "", en: "" },
  status: PublishStatus.DRAFT,
  ownerId: CONTRIBUTOR_ID,
  heroImage: null,
  createdAt: "2030-01-01T00:00:00.000Z",
  updatedAt: "2030-01-01T00:00:00.000Z",
  ...overrides,
});

const renderEvent = (role: "editor" | "contributor", ownerId: number) => {
  mockWindowFetch();
  return renderWithProviders(<EventUpdate />, {
    ...updateRoute(),
    user: role,
    handlers: {
      event: updateQueryResult(
        eventFixture({ ownerId, status: PublishStatus.DRAFT })
      ),
    },
  });
};

const renderLocation = (role: "editor" | "contributor", ownerId: number) =>
  renderWithProviders(<LocationUpdate />, {
    route: "/locations/update/7",
    path: "/locations/update/:id",
    user: role,
    handlers: {
      location: {
        data: {
          location: locationFixture({ ownerId }),
          adminUsers: ADMIN_USERS,
          moduleTaxonomies: [],
        },
      },
    },
  });

const renderPage = (role: "editor" | "contributor", ownerId: number) =>
  renderWithProviders(<PageUpdate />, {
    route: "/pages/update/8",
    path: "/pages/update/:id",
    user: role,
    handlers: {
      page: {
        data: { page: pageFixture({ ownerId }), adminUsers: ADMIN_USERS },
      },
    },
  });

describe("Owner select: events", () => {
  it("the owner select is disabled for a contributor on their own event", async () => {
    renderEvent("contributor", CONTRIBUTOR_ID);
    await expect.element(titleDe()).toHaveValue("Jazzabend");
    await expect.element(ownerSelect()).toBeVisible();

    await expect.element(ownerSelect(), BUG_ASSERT).toBeDisabled();
  });

  it("[BUG] KB-601 the owner select on the event form is labelled 'Owner'", async () => {
    renderEvent("editor", 2);
    await expect.element(titleDe()).toHaveValue("Jazzabend");
    await expect.element(ownerSelect()).toBeVisible();

    await expect
      .element(
        page.getByRole("combobox", { name: "Owner", exact: true }),
        BUG_ASSERT
      )
      .toBeVisible();
  });
});

describe("Owner select: locations", () => {
  it("the owner select is disabled for a contributor on their own location", async () => {
    renderLocation("contributor", CONTRIBUTOR_ID);
    await expect.element(titleDe()).toHaveValue("Kulturhaus");
    await expect.element(ownerSelect()).toBeVisible();

    await expect.element(ownerSelect(), BUG_ASSERT).toBeDisabled();
  });

  it("the owner select is enabled for an editor on a location (control)", async () => {
    renderLocation("editor", CONTRIBUTOR_ID);
    await expect.element(titleDe()).toHaveValue("Kulturhaus");

    await expect.element(ownerSelect()).toBeEnabled();
  });
});

describe("Owner select: pages", () => {
  it("the owner select is disabled for a contributor on their own page", async () => {
    renderPage("contributor", CONTRIBUTOR_ID);
    await expect.element(titleDe()).toHaveValue("Impressum");
    await expect.element(ownerSelect()).toBeVisible();

    await expect.element(ownerSelect(), BUG_ASSERT).toBeDisabled();
  });

  it("the owner select is enabled for an editor on a page (control)", async () => {
    renderPage("editor", CONTRIBUTOR_ID);
    await expect.element(titleDe()).toHaveValue("Impressum");

    await expect.element(ownerSelect()).toBeEnabled();
  });
});
