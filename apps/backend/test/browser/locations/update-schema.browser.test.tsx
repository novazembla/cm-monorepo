/**
 * Locations Update screen: the validation follows the location the screen shows.
 * The screen stays mounted when the route's id changes (history back or forward between two
 * edit pages), so a required-taxonomy rule set for the first location must not stay in force
 * for the second one when its query answers the taxonomy as not required.
 */
import { describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { LocationsUpdate } from "~/modules/Locations/Update";
import { mockWindowFetch, renderWithProviders } from "../../support/render";
import {
  locationFixture,
  locationHandlers,
  locationTaxonomies,
  locationUpdateRoute,
} from "../../support/data";
import { NO_MAP } from "./helpers";

const FIRST = 21;
const SECOND = 22;

const renderUpdate = (secondTaxonomies: unknown[] | null) => {
  mockWindowFetch();
  const required = locationHandlers({
    location: locationFixture({ id: FIRST, terms: [] }),
    taxonomies: locationTaxonomies({ audience: { isRequired: true } }),
  });
  const notRequired = locationHandlers({
    location: locationFixture({
      id: SECOND,
      title: { de: "Haus am Fluss", en: "House by the river" },
      slug: { de: "haus-am-fluss", en: "house-by-the-river" },
      terms: [],
    }),
    taxonomies: locationTaxonomies({ audience: { isRequired: false } }),
  });
  const notRequiredData = {
    ...(notRequired.location as { data: object }).data,
    moduleTaxonomies: secondTaxonomies,
  };
  return renderWithProviders(<LocationsUpdate />, {
    ...locationUpdateRoute(FIRST),
    user: "editor",
    handlers: {
      ...notRequired,
      location: (vars) =>
        vars.id === SECOND
          ? { data: notRequiredData }
          : { data: (required.location as { data: unknown }).data },
    },
    config: NO_MAP,
  });
};

const audienceGroup = () => page.getByRole("group", { name: /Audience/ });
const requiredError = () =>
  audienceGroup().getByText(
    /This field is a required field|Please select at least one item/
  );

const saveSecondWithoutTerm = async (
  secondTaxonomies: unknown[] | null,
  groupStaysVisible: boolean
) => {
  const r = renderUpdate(secondTaxonomies);
  const titleDe = page.getByRole("textbox", { name: "Title (de)" });
  await expect.element(titleDe).toHaveValue("Haus am See");
  await expect.element(audienceGroup()).toBeVisible();

  // the first location's rule is in force
  await page.getByRole("button", { name: "Update" }).click();
  await expect.element(requiredError()).toBeVisible();
  expect(r.apollo.callsOf("locationUpdate")).toHaveLength(0);

  r.history.push(`/locations/update/${SECOND}`);
  await expect.element(titleDe).toHaveValue("Haus am Fluss");

  await page.getByRole("button", { name: "Update" }).click();

  await expect.poll(() => r.apollo.callsOf("locationUpdate")).toHaveLength(1);
  expect(r.apollo.lastCall("locationUpdate")?.variables.id).toBe(SECOND);
  if (groupStaysVisible)
    await expect.element(requiredError()).not.toBeInTheDocument();
};

describe("Locations Update: the validation after the route's id changes", () => {
  it("a taxonomy that is not required for the second location does not refuse its save", async () => {
    await saveSecondWithoutTerm(
      locationTaxonomies({ audience: { isRequired: false } }),
      true
    );
  });

  it("a second location whose query answers no module taxonomies does not refuse its save", async () => {
    await saveSecondWithoutTerm(null, false);
  });
});
