/**
 * Field error messages of the Taxonomies forms: taxonomy Create and Update, term Create and
 * Update (modules/Taxonomies/*.tsx, forms/TaxonomyForm.tsx, forms/ValidationSchemas.ts).
 *
 * The mutations never answer, so a save that is sent although it should not be keeps the form on
 * the screen and the field assertions still run against it; each test checks the recorded calls.
 */
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { TaxonomiesCreate } from "~/modules/Taxonomies/Create";
import { TaxonomiesUpdate } from "~/modules/Taxonomies/Update";
import { CreateTerm } from "~/modules/Taxonomies/CreateTerm";
import { UpdateTerm } from "~/modules/Taxonomies/UpdateTerm";
import { renderWithProviders } from "../../support/render";
import { BUG_ASSERT, REQUIRED, button, hasStar, textbox } from "./helpers";

const never = () => new Promise<never>(() => undefined);
const MIN_ONE_ITEM = "Please select at least one item";
const NOT_A_HEX_COLOR = /valid HEX color/;

const taxonomyFixture = (overrides: Record<string, unknown> = {}) => ({
  id: 5,
  name: { de: "Sparte", en: "Genre" },
  slug: { de: "sparte", en: "genre" },
  hasIcons: false,
  hasReducedVisibility: false,
  hasColor: false,
  isRequired: false,
  collectPrimaryTerm: false,
  termCount: 1,
  modules: [{ id: 1, key: "location" }],
  createdAt: "2030-01-01T00:00:00.000Z",
  updatedAt: "2030-01-01T00:00:00.000Z",
  ...overrides,
});

const termFixture = (
  overrides: Record<string, unknown> = {},
  taxonomy: Record<string, unknown> = {}
) => ({
  id: 51,
  name: { de: "Musik", en: "Music" },
  slug: { de: "musik", en: "music" },
  iconKey: "icon-music",
  berlinDeKey: null,
  hasReducedVisibility: false,
  color: "#aa5566",
  colorDark: "#663344",
  createdAt: "2030-01-01T00:00:00.000Z",
  updatedAt: "2030-01-01T00:00:00.000Z",
  ...overrides,
  taxonomy: {
    id: 5,
    name: { de: "Sparte", en: "Genre" },
    slug: { de: "sparte", en: "genre" },
    hasIcons: false,
    hasReducedVisibility: false,
    hasColor: false,
    createdAt: "2030-01-01T00:00:00.000Z",
    updatedAt: "2030-01-01T00:00:00.000Z",
    ...taxonomy,
  },
});

const renderCreate = () =>
  renderWithProviders(<TaxonomiesCreate />, {
    route: "/taxonomies/create",
    path: "/taxonomies/create",
    user: "administrator",
    handlers: { taxonomyCreate: never },
  });

const renderUpdate = () =>
  renderWithProviders(<TaxonomiesUpdate />, {
    route: "/taxonomies/update/5",
    path: "/taxonomies/update/:id",
    user: "administrator",
    handlers: {
      taxonomy: { data: { taxonomy: taxonomyFixture() } },
      taxonomyUpdate: never,
    },
  });

const renderCreateTerm = (taxonomy: Record<string, unknown> = {}) =>
  renderWithProviders(<CreateTerm />, {
    route: "/taxonomies/5/create",
    path: "/taxonomies/:taxId/create",
    user: "administrator",
    handlers: {
      taxonomy: { data: { taxonomy: taxonomyFixture(taxonomy) } },
      termCreate: never,
    },
  });

const renderUpdateTerm = (
  term: Record<string, unknown> = {},
  taxonomy: Record<string, unknown> = {}
) =>
  renderWithProviders(<UpdateTerm />, {
    route: "/taxonomies/5/update/51/",
    path: "/taxonomies/:taxId/update/:id/",
    user: "administrator",
    handlers: {
      term: { data: { term: termFixture(term, taxonomy) } },
      termUpdate: never,
    },
  });

const fillNameAndSlug = async (skip: string[] = []) => {
  const fields: [string, string][] = [
    ["Name (de)", "Sparte"],
    ["Name (en)", "Genre"],
    ["Slug (de)", "sparte"],
    ["Slug (en)", "genre"],
  ];
  for (const [name, text] of fields)
    if (!skip.includes(name)) await userEvent.type(textbox(name), text);
};

describe("Taxonomy Create", () => {
  it("[BUG] KB-10440 an empty taxonomy slug shows the required message, not the character rule", async () => {
    const r = renderCreate();
    await fillNameAndSlug(["Slug (en)"]);
    await page.getByText("Locations", { exact: true }).click();

    await button("Save").click();

    await expect.element(textbox("Slug (en)")).toBeInvalid();
    await expect
      .element(textbox("Slug (en)"), BUG_ASSERT)
      .toHaveAccessibleDescription(REQUIRED);
    expect(r.apollo.callsOf("taxonomyCreate")).toHaveLength(0);
  });

  it("a taxonomy without a module shows 'Please select at least one item'", async () => {
    const r = renderCreate();
    await fillNameAndSlug();

    await button("Save").click();

    await expect.element(page.getByText(MIN_ONE_ITEM)).toBeVisible();
    expect(r.apollo.callsOf("taxonomyCreate")).toHaveLength(0);
  });
});

describe("Taxonomy Update", () => {
  it("a taxonomy whose modules are all unchecked shows 'Please select at least one item', as on Create", async () => {
    const r = renderUpdate();
    await expect.element(textbox("Slug (en)")).toHaveValue("genre");
    await expect
      .element(page.getByRole("checkbox", { name: "Locations" }))
      .toBeChecked();

    await page.getByText("Locations", { exact: true }).click();
    await button("Update").click();

    await expect.element(page.getByText(MIN_ONE_ITEM)).toBeVisible();
    await expect.element(page.getByText(REQUIRED)).not.toBeInTheDocument();
    expect(r.apollo.callsOf("taxonomyUpdate")).toHaveLength(0);
  });
});

describe("Term Create", () => {
  it("[BUG] KB-10440 an empty term slug shows the required message, not the character rule", async () => {
    const r = renderCreateTerm();
    await fillNameAndSlug(["Slug (en)"]);

    await button("Save").click();

    await expect.element(textbox("Slug (en)")).toBeInvalid();
    await expect
      .element(textbox("Slug (en)"), BUG_ASSERT)
      .toHaveAccessibleDescription(REQUIRED);
    expect(r.apollo.callsOf("termCreate")).toHaveLength(0);
  });

  it("[BUG] KB-10445 a new term of a taxonomy with icons is not saved with an empty icon key and shows the required message", async () => {
    const r = renderCreateTerm({ hasIcons: true });
    await fillNameAndSlug();
    await expect.element(textbox("Icon key")).toBeVisible();

    await button("Save").click();

    await expect
      .element(textbox("Icon key"), BUG_ASSERT)
      .toHaveAccessibleDescription(REQUIRED);
    expect(r.apollo.callsOf("termCreate")).toHaveLength(0);
  });

  it("[BUG] KB-10445 a new term of a taxonomy with colours is not saved with an empty colour and shows the required message", async () => {
    const r = renderCreateTerm({ hasColor: true });
    await fillNameAndSlug();
    await expect.element(textbox("Color (light)")).toBeVisible();

    await button("Save").click();

    await expect
      .element(textbox("Color (light)"), BUG_ASSERT)
      .toHaveAccessibleDescription(REQUIRED);
    expect(r.apollo.callsOf("termCreate")).toHaveLength(0);
  });
});

describe("Term Update", () => {
  it("a cleared icon key of a taxonomy with icons shows the required message", async () => {
    const r = renderUpdateTerm({}, { hasIcons: true });
    await expect.element(textbox("Icon key")).toHaveValue("icon-music");

    await userEvent.clear(textbox("Icon key"));
    await button("Update").click();

    await expect
      .element(textbox("Icon key"))
      .toHaveAccessibleDescription(REQUIRED);
    expect(r.apollo.callsOf("termUpdate")).toHaveLength(0);
  });

  it("[BUG] KB-10442 a cleared colour of a taxonomy with colours shows the required message, not the HEX rule", async () => {
    const r = renderUpdateTerm({}, { hasColor: true });
    await expect.element(textbox("Color (light)")).toHaveValue("#aa5566");

    await userEvent.clear(textbox("Color (light)"));
    await button("Update").click();

    await expect.element(textbox("Color (light)")).toBeInvalid();
    await expect
      .element(textbox("Color (light)"), BUG_ASSERT)
      .toHaveAccessibleDescription(REQUIRED);
    expect(r.apollo.callsOf("termUpdate")).toHaveLength(0);
  });

  it("a colour that is not a HEX colour shows the HEX rule", async () => {
    const r = renderUpdateTerm({}, { hasColor: true });
    await expect.element(textbox("Color (light)")).toHaveValue("#aa5566");

    await userEvent.fill(textbox("Color (light)"), "red");
    await button("Update").click();

    await expect
      .element(textbox("Color (light)"))
      .toHaveAccessibleDescription(NOT_A_HEX_COLOR);
    expect(r.apollo.callsOf("termUpdate")).toHaveLength(0);
  });

  it("[BUG] KB-10443 a term with a colour and an empty optional dark colour is saved", async () => {
    const r = renderUpdateTerm({ colorDark: null }, { hasColor: true });
    await expect.element(textbox("Color (light)")).toHaveValue("#aa5566");
    expect(hasStar("colorDark")).toBe(false);

    await button("Update").click();

    await expect.element(textbox("Color (dark)"), BUG_ASSERT).not.toBeInvalid();
    await expect
      .poll(() => r.apollo.callsOf("termUpdate").length, BUG_ASSERT)
      .toBe(1);
  });

  it("[BUG] KB-10444 the icon key of a taxonomy with icons carries the required star", async () => {
    renderUpdateTerm({}, { hasIcons: true });
    await expect.element(textbox("Icon key")).toHaveValue("icon-music");

    await expect.element(textbox("Icon key"), BUG_ASSERT).toBeRequired();
    expect(hasStar("iconKey")).toBe(true);
  });

  it("[BUG] KB-10444 the colour of a taxonomy with colours carries the required star", async () => {
    renderUpdateTerm({}, { hasColor: true });
    await expect.element(textbox("Color (light)")).toHaveValue("#aa5566");

    await expect.element(textbox("Color (light)"), BUG_ASSERT).toBeRequired();
    expect(hasStar("color")).toBe(true);
  });

  it("name and slug carry the required star", async () => {
    renderUpdateTerm();
    await expect.element(textbox("Slug (en)")).toHaveValue("music");

    expect(hasStar("slug_en")).toBe(true);
    expect(hasStar("name_de")).toBe(true);
  });
});
