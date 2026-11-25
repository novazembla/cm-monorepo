/**
 * Required numbers and required choices: an empty choice says what to choose ("Please choose a
 * location", "Please select at least one item"), an empty number says that the field is required,
 * a text that is no number says "Please enter a number". One row per screen.
 */
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { eventFixture } from "../events/fixtures";
import { locationFixture, locationTaxonomies } from "../../support/data";
import {
  eventCreateLoaded,
  eventUpdateLoaded,
  locationCreateLoaded,
  locationUpdateLoaded,
  renderEventCreate,
  renderEventUpdate,
  renderLocationCreate,
  renderLocationUpdate,
  renderTourCreate,
  renderTourStopCreate,
} from "./screens";
import {
  fillNameAndSlug,
  renderTaxonomyCreate,
  renderTaxonomyUpdate,
} from "../form-messages-other/screens";
import { button, messageAt, taxonomyField, textbox } from "./helpers";

type Result = { apollo: { callsOf(name: string): unknown[] } };

type Row = {
  title: string;
  render: () => Result;
  /** waits for the screen and puts it into the state of the row */
  prepare: () => Promise<void>;
  submit: () => ReturnType<typeof button>;
  /** runs after the submit */
  assert: (r: Result) => Promise<void>;
};

const MIN_ONE_ITEM = "Please select at least one item";
const REQUIRED = "This field is a required field";
const saveDraft = () => page.getByRole("button", { name: "Save draft" });
const titleVisible = () => expect.element(textbox("Title (de)")).toBeVisible();

const ROWS: Row[] = [
  {
    title:
      "Tour stop Create: a tour stop without a location says 'Please choose a location'",
    render: () => renderTourStopCreate(),
    prepare: titleVisible,
    submit: () => button("Save"),
    assert: async () => {
      const location = page.getByRole("combobox", {
        name: "Location",
        exact: true,
      });
      await expect.poll(() => messageAt(location)).not.toBe("");
      await expect
        .poll(() => messageAt(location))
        .toBe("Please choose a location");
    },
  },
  {
    title:
      "Events Create: a required taxonomy without a choice on the create form says 'Please select at least one item'",
    render: () => renderEventCreate({ required: true }),
    prepare: eventCreateLoaded,
    submit: () => button("Save draft"),
    assert: async () => {
      await expect.element(textbox("Title (de)")).toBeInvalid();
      await expect
        .poll(() => messageAt(page.getByRole("checkbox", { name: "Concert" })))
        .not.toBe("");
      await expect
        .element(taxonomyField("Event type").getByText(MIN_ONE_ITEM))
        .toBeVisible();
    },
  },
  {
    title:
      "Events Update: a required taxonomy without a choice on the update form says 'Please select at least one item'",
    render: () =>
      renderEventUpdate({ event: eventFixture({ terms: [] }), required: true }),
    prepare: eventUpdateLoaded,
    submit: () => button("Update"),
    assert: async (r) => {
      await expect
        .poll(() => messageAt(page.getByRole("checkbox", { name: "Concert" })))
        .not.toBe("");
      expect(r.apollo.callsOf("eventUpdate")).toHaveLength(0);
      await expect
        .element(taxonomyField("Event type").getByText(MIN_ONE_ITEM))
        .toBeVisible();
    },
  },
  {
    title:
      "Locations Create: a required taxonomy without a choice says 'Please select at least one item'",
    render: () =>
      renderLocationCreate({
        taxonomies: locationTaxonomies({ type: { isRequired: true } }),
      }),
    prepare: locationCreateLoaded,
    submit: saveDraft,
    assert: async () => {
      await expect.element(textbox("Title (de)")).toBeInvalid();
      await expect
        .poll(() => messageAt(page.getByRole("checkbox", { name: "Museum" })))
        .not.toBe("");
      await expect
        .element(taxonomyField("Type of institution").getByText(MIN_ONE_ITEM))
        .toBeVisible();
    },
  },
  {
    title:
      "Locations Update: a required taxonomy without a choice says 'Please select at least one item'",
    render: () =>
      renderLocationUpdate(
        locationFixture({
          terms: [
            {
              id: 111,
              name: { de: "Kinder", en: "Children" },
              slug: { de: "kinder", en: "children" },
            },
          ],
          primaryTerms: [],
        }),
        locationTaxonomies({ type: { isRequired: true } })
      ),
    prepare: locationUpdateLoaded,
    submit: () => page.getByRole("button", { name: "Update", exact: true }),
    assert: async (r) => {
      await expect
        .poll(() => messageAt(page.getByRole("checkbox", { name: "Museum" })))
        .not.toBe("");
      expect(r.apollo.callsOf("locationUpdate")).toHaveLength(0);
      await expect
        .element(taxonomyField("Type of institution").getByText(MIN_ONE_ITEM))
        .toBeVisible();
    },
  },
  {
    title:
      "Tours Create: an empty order number says that the field is required",
    render: () => renderTourCreate(),
    prepare: titleVisible,
    submit: () => button("Save"),
    assert: async () => {
      await expect.element(textbox("Order number")).toBeInvalid();
      await expect
        .element(textbox("Order number"))
        .toHaveAccessibleDescription(REQUIRED);
    },
  },
  {
    title:
      "Tours Create: an order number that is not a number does not show yup's type name",
    render: () => renderTourCreate(),
    prepare: async () => {
      await titleVisible();
      await userEvent.fill(textbox("Order number"), "abc");
    },
    submit: () => button("Save"),
    assert: async () => {
      await expect.element(textbox("Order number")).toBeInvalid();
      await expect
        .poll(() => messageAt(textbox("Order number")))
        .toBe("Please enter a number");
    },
  },
  {
    // control, moved from form-messages-other/taxonomies: green before and after the fix
    title:
      "Taxonomy Create: a taxonomy without a module shows 'Please select at least one item'",
    render: () => renderTaxonomyCreate(),
    prepare: () => fillNameAndSlug(),
    submit: () => button("Save"),
    assert: async (r) => {
      await expect.element(page.getByText(MIN_ONE_ITEM)).toBeVisible();
      expect(r.apollo.callsOf("taxonomyCreate")).toHaveLength(0);
    },
  },
  {
    // control, moved from form-messages-other/taxonomies: Update resets `modules: false`, which yup
    // casts to NaN, so the specific text already showed before the fix
    title:
      "Taxonomy Update: a taxonomy whose modules are all unchecked shows 'Please select at least one item', as on Create",
    render: () => renderTaxonomyUpdate(),
    prepare: async () => {
      await expect.element(textbox("Slug (en)")).toHaveValue("genre");
      await expect
        .element(page.getByRole("checkbox", { name: "Locations" }))
        .toBeChecked();
      await page.getByText("Locations", { exact: true }).click();
    },
    submit: () => button("Update"),
    assert: async (r) => {
      await expect.element(page.getByText(MIN_ONE_ITEM)).toBeVisible();
      await expect.element(page.getByText(REQUIRED)).not.toBeInTheDocument();
      expect(r.apollo.callsOf("taxonomyUpdate")).toHaveLength(0);
    },
  },
];

describe("required numbers and choices", () => {
  it.each(ROWS)("$title", async (row) => {
    const r = row.render();
    await row.prepare();

    await row.submit().click();

    await row.assert(r);
  });
});
