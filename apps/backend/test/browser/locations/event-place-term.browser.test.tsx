/**
 * The term for event locations (setting `eventPlaceTermId`) is not offered on the location form: not as a
 * checkbox, not as a primary term choice (modules/Locations/forms/ModuleForm.tsx and
 * components/forms/FieldModuleTaxonomies.tsx). A location that already carries it keeps it on save.
 */
import { describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { LocationsCreate } from "~/modules/Locations/Create";
import { LocationsUpdate } from "~/modules/Locations/Update";
import { present } from "../../support/narrow";
import { mockWindowFetch, renderWithProviders } from "../../support/render";
import {
  LOCATION_CREATE_ROUTE,
  locationFixture,
  locationHandlers,
  locationTaxonomies,
  locationUpdateRoute,
  settingsState,
} from "../../support/data";
import { NO_MAP } from "./helpers";

const EVENT_PLACE_TERM = {
  id: 190,
  name: { de: "Veranstaltungsort", en: "Event location" },
  slug: { de: "veranstaltungsort", en: "event-location" },
};

const taxonomies = () => {
  const [type, audience] = locationTaxonomies();
  return [
    { ...type, terms: [...(type.terms as unknown[]), EVENT_PLACE_TERM] },
    audience,
  ];
};

const settings = settingsState({ eventPlaceTermId: "190" });

describe("Locations: the term for event locations", () => {
  it("the create form offers neither a checkbox nor a primary term for it", async () => {
    renderWithProviders(<LocationsCreate />, {
      ...LOCATION_CREATE_ROUTE,
      user: "editor",
      settings,
      handlers: locationHandlers({ taxonomies: taxonomies() }),
      config: NO_MAP,
    });
    await expect
      .element(page.getByRole("checkbox", { name: "Museum" }))
      .toBeVisible();
    await expect
      .element(page.getByRole("checkbox", { name: "Event location" }))
      .not.toBeInTheDocument();
    await page
      .getByRole("combobox", { name: "Type of institution (primary term)" })
      .click();
    await expect
      .element(page.getByRole("option", { name: "Gallery", exact: true }))
      .toBeVisible();
    await expect
      .element(page.getByRole("option", { name: "Event location" }))
      .not.toBeInTheDocument();
  });

  it("the update form does not offer it, and a location that carries it keeps it on save", async () => {
    if (!vi.isMockFunction(window.fetch)) mockWindowFetch();
    const location = locationFixture();
    const r = renderWithProviders(<LocationsUpdate />, {
      ...locationUpdateRoute(),
      user: "editor",
      settings,
      handlers: locationHandlers({
        location: {
          ...location,
          terms: [...(location.terms as unknown[]), EVENT_PLACE_TERM],
        },
        taxonomies: taxonomies(),
      }),
      config: NO_MAP,
    });
    await expect
      .element(page.getByRole("checkbox", { name: "Museum" }))
      .toBeVisible();
    await expect
      .element(page.getByRole("checkbox", { name: "Event location" }))
      .not.toBeInTheDocument();

    await userEvent.click(page.getByRole("button", { name: "Update" }));
    await expect.poll(() => r.apollo.lastCall("locationUpdate")).toBeDefined();
    const data = present(
      r.apollo.lastCall("locationUpdate"),
      "the locationUpdate call"
    ).variables.data;
    expect(data.terms.set).toContainEqual({ id: 190 });
  });
});
