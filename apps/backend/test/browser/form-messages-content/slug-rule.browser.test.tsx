/**
 * The slug rule of every content form: an empty slug says that the field is required, a slug with
 * other characters says "You can only use A-Z, -, and numbers". One row per screen; the Event row
 * pair covers the event slug, which follows the same rule as the other forms.
 */
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import {
  eventCreateLoaded,
  renderEventCreate,
  renderLocationCreate,
  renderLocationUpdate,
  renderTourCreate,
  renderTourUpdate,
  locationCreateLoaded,
  locationUpdateLoaded,
} from "./screens";
import {
  fillNameAndSlug,
  fillPageCreate,
  renderPageCreate,
  renderPageUpdate,
  renderTaxonomyCreate,
  renderTaxonomyUpdate,
  renderTermCreate,
  renderTermUpdate,
} from "../form-messages-other/screens";
import { never } from "../form-messages-other/screens";
import { button, textbox } from "./helpers";

const REQUIRED = "This field is a required field";
const INVALID_SLUG = "You can only use A-Z, -, and numbers";

type Row = {
  title: string;
  render: () => { apollo: { callsOf(name: string): unknown[] } };
  /** waits for the screen and puts it into the state of the row */
  prepare: () => Promise<void>;
  field: () => ReturnType<typeof textbox>;
  submit: () => ReturnType<typeof button>;
  expected: string;
  mutation: string;
};

const eventDescription = async () => {
  await userEvent.fill(textbox("Title (de)"), "Neues Konzert");
  await userEvent.click(textbox("Description (DE)"));
  await userEvent.keyboard("Ein Abend");
  await expect
    .element(textbox("Description (DE)"))
    .toMatchTextContent("Ein Abend");
};

const ROWS: Row[] = [
  {
    title:
      "Locations Create: an empty slug on the create form says that the field is required",
    render: () => renderLocationCreate(),
    prepare: () => locationCreateLoaded(),
    field: () => textbox("Slug (de)"),
    submit: () => page.getByRole("button", { name: "Save draft" }),
    expected: REQUIRED,
    mutation: "locationCreate",
  },
  {
    title:
      "Locations Update: an emptied slug on the update form says that the field is required",
    render: () => renderLocationUpdate(),
    prepare: async () => {
      await locationUpdateLoaded();
      await userEvent.clear(textbox("Slug (en)"));
    },
    field: () => textbox("Slug (en)"),
    submit: () => page.getByRole("button", { name: "Update", exact: true }),
    expected: REQUIRED,
    mutation: "locationUpdate",
  },
  {
    title:
      "Tours Create: an empty slug on the tour create form says that the field is required",
    render: () => renderTourCreate(),
    prepare: () => expect.element(textbox("Title (de)")).toBeVisible(),
    field: () => textbox("Slug (en)"),
    submit: () => button("Save"),
    expected: REQUIRED,
    mutation: "tourCreate",
  },
  {
    title:
      "Tours Update: an emptied slug on the tour update form says that the field is required",
    render: () => renderTourUpdate(),
    prepare: async () => {
      await expect.element(textbox("Slug (de)")).toHaveValue("leere-tour");
      await userEvent.clear(textbox("Slug (de)"));
    },
    field: () => textbox("Slug (de)"),
    submit: () => button("Update"),
    expected: REQUIRED,
    mutation: "tourUpdate",
  },
  {
    title:
      "Pages Create: an empty slug shows the required message, not the character rule",
    render: () => renderPageCreate(),
    prepare: () => fillPageCreate(["Slug (en)"]),
    field: () => textbox("Slug (en)"),
    submit: () => button("Save draft"),
    expected: REQUIRED,
    mutation: "pageCreate",
  },
  {
    title:
      "Pages Update: a cleared slug on the update form shows the required message, not the character rule",
    render: () => renderPageUpdate(),
    prepare: async () => {
      await expect.element(textbox("Slug (en)")).toHaveValue("imprint");
      await userEvent.clear(textbox("Slug (en)"));
    },
    field: () => textbox("Slug (en)"),
    submit: () => button("Update"),
    expected: REQUIRED,
    mutation: "pageUpdate",
  },
  {
    title:
      "Taxonomy Create: an empty taxonomy slug shows the required message, not the character rule",
    render: () => renderTaxonomyCreate(),
    prepare: async () => {
      await fillNameAndSlug(["Slug (en)"]);
      await page.getByText("Locations", { exact: true }).click();
    },
    field: () => textbox("Slug (en)"),
    submit: () => button("Save"),
    expected: REQUIRED,
    mutation: "taxonomyCreate",
  },
  {
    title:
      "Taxonomy Update: a cleared taxonomy slug shows the required message, not the character rule",
    render: () => renderTaxonomyUpdate(),
    prepare: async () => {
      await expect.element(textbox("Slug (en)")).toHaveValue("genre");
      await userEvent.clear(textbox("Slug (en)"));
    },
    field: () => textbox("Slug (en)"),
    submit: () => button("Update"),
    expected: REQUIRED,
    mutation: "taxonomyUpdate",
  },
  {
    title:
      "Term Create: an empty term slug shows the required message, not the character rule",
    render: () => renderTermCreate(),
    prepare: () => fillNameAndSlug(["Slug (en)"]),
    field: () => textbox("Slug (en)"),
    submit: () => button("Save"),
    expected: REQUIRED,
    mutation: "termCreate",
  },
  {
    title:
      "Term Update: a cleared term slug shows the required message, not the character rule",
    render: () => renderTermUpdate(),
    prepare: async () => {
      await expect.element(textbox("Slug (en)")).toHaveValue("music");
      await userEvent.clear(textbox("Slug (en)"));
    },
    field: () => textbox("Slug (en)"),
    submit: () => button("Update"),
    expected: REQUIRED,
    mutation: "termUpdate",
  },
  {
    title:
      "Events Create: an event slug with spaces and capitals says 'You can only use A-Z, -, and numbers', as on the other content forms",
    // eventCreate never answers: a save that is sent although it should not be keeps the form on screen
    render: () => renderEventCreate({ eventCreate: never }),
    prepare: async () => {
      await eventCreateLoaded();
      await eventDescription();
      await userEvent.fill(textbox("Slug (de)"), "Mein Konzert");
    },
    field: () => textbox("Slug (de)"),
    submit: () => button("Save draft"),
    expected: INVALID_SLUG,
    mutation: "eventCreate",
  },
  {
    // control: green before and after the fix
    title: "Events Create: an empty event slug says that the field is required",
    // eventCreate never answers: a save that is sent although it should not be keeps the form on screen
    render: () => renderEventCreate({ eventCreate: never }),
    prepare: async () => {
      await eventCreateLoaded();
      await eventDescription();
    },
    field: () => textbox("Slug (de)"),
    submit: () => button("Save draft"),
    expected: REQUIRED,
    mutation: "eventCreate",
  },
];

describe("slug rule", () => {
  it.each(ROWS)("$title", async (row) => {
    const r = row.render();
    await row.prepare();

    await row.submit().click();

    await expect.element(row.field()).toBeInvalid();
    await expect.element(row.field()).toHaveAccessibleDescription(row.expected);
    expect(r.apollo.callsOf(row.mutation)).toHaveLength(0);
  });
});
