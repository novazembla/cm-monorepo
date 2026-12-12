/**
 * Taxonomy Create and Update (modules/Taxonomies/Create.tsx, Update.tsx): what a save sends and the success path
 * that follows (navigation to the list on Create; "saved" toast and released leave guard on Update). The
 * mutations resolve with their success shape (`taxonomyHandlers()`).
 */
import { beforeEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import i18n from "i18next";
import { TaxonomiesCreate } from "~/modules/Taxonomies/Create";
import { TaxonomiesUpdate } from "~/modules/Taxonomies/Update";
import type { GqlVariables } from "../../support/apollo";
import { renderWithProviders } from "../../support/render";
import {
  TAXONOMY_CREATE_ROUTE,
  taxonomyFixture,
  taxonomyHandlers,
  taxonomyUpdateRoute,
} from "../../support/data";
import {
  BUG_ASSERT,
  savedToasts,
  savedToastsAddedSince,
} from "../events/fixtures";
import { present } from "../../support/narrow";

const textbox = (name: string) =>
  page.getByRole("textbox", { name, exact: true });
const button = (name: string) =>
  page.getByRole("button", { name, exact: true });
const leaveGuardArmed = () => typeof window.onbeforeunload === "function";

// the sticky sub navigation (top: 70px) expects the app header above it
beforeEach(() => {
  window.scrollTo(0, 0);
  document.body.style.paddingTop = "80px";
  return () => {
    document.body.style.paddingTop = "";
  };
});

const renderCreate = () =>
  renderWithProviders(<TaxonomiesCreate />, {
    ...TAXONOMY_CREATE_ROUTE,
    user: "administrator",
    handlers: taxonomyHandlers(),
  });

describe("Taxonomy Create save", () => {
  it("a valid taxonomy sends name, slug, the flags and the checked modules, then opens the list AG-TX1", async () => {
    const r = renderCreate();
    await userEvent.type(textbox("Name (de)"), "Sparte");
    await userEvent.type(textbox("Name (en)"), "Genre");
    await userEvent.type(textbox("Slug (de)"), "sparte");
    await userEvent.type(textbox("Slug (en)"), "genre");
    await page.getByText("Locations", { exact: true }).click();
    await page.getByText("Show color fields", { exact: true }).click();
    await page
      .getByText("Selection of at least one term is required", { exact: true })
      .click();
    await expect
      .element(page.getByRole("checkbox", { name: "Events" }))
      .not.toBeChecked();

    await button("Save").click();

    await expect.poll(() => r.apollo.callsOf("taxonomyCreate").length).toBe(1);
    expect(r.apollo.lastCall("taxonomyCreate")?.variables).toEqual({
      data: {
        name: { de: "Sparte", en: "Genre" },
        slug: { de: "sparte", en: "genre" },
        hasIcons: false,
        hasReducedVisibility: false,
        hasColor: true,
        collectPrimaryTerm: false,
        isRequired: true,
        modules: { connect: [{ id: 1 }] },
      },
    });
    await expect.poll(() => r.history.location.pathname).toBe("/taxonomies");
  });

  it("the Create screen's breadcrumb reads 'Add new taxonomy' AG-TX1", async () => {
    renderCreate();
    const heading = page.getByRole("heading", { level: 2 });
    await expect
      .element(heading.getByRole("link", { name: "Taxonomies" }))
      .toBeVisible();
    await expect.element(textbox("Name (en)")).toBeVisible();

    await expect
      .element(heading, BUG_ASSERT)
      .toMatchTextContent(/Add new taxonomy$/);
  });

  it("German UI: the Create screen's breadcrumb reads 'Neue Taxonomie hinzufügen' AG-TX1", async () => {
    renderWithProviders(<TaxonomiesCreate />, {
      ...TAXONOMY_CREATE_ROUTE,
      user: "administrator",
      language: "de",
      handlers: taxonomyHandlers(),
    });
    expect(i18n.language).toBe("de");
    const heading = page.getByRole("heading", { level: 2 });
    await expect.element(heading.getByRole("link")).toBeVisible();
    await expect.element(textbox("Name (de)")).toBeVisible();

    await expect
      .element(heading, BUG_ASSERT)
      .toMatchTextContent(/Neue Taxonomie hinzufügen$/);
  });
});

describe("Taxonomy Update save", () => {
  it("unchecking a module removes it from modules.set; the flags are booleans and the id comes from the route AG-TX2", async () => {
    const r = renderWithProviders(<TaxonomiesUpdate />, {
      ...taxonomyUpdateRoute(13),
      user: "administrator",
      handlers: taxonomyHandlers(),
    });
    await expect.element(textbox("Name (en)")).toHaveValue("Accessibility");
    await expect
      .element(page.getByRole("checkbox", { name: "Locations" }))
      .toBeChecked();
    await expect
      .element(page.getByRole("checkbox", { name: "Events" }))
      .toBeChecked();

    await userEvent.fill(textbox("Name (en)"), "Accessibility features");
    await page.getByText("Locations", { exact: true }).click();
    await page.getByText("Show color fields", { exact: true }).click();
    await expect
      .element(page.getByRole("checkbox", { name: "Locations" }))
      .not.toBeChecked();
    await expect.poll(leaveGuardArmed).toBe(true);

    const before = savedToasts();
    await button("Update").click();

    await expect.poll(() => r.apollo.callsOf("taxonomyUpdate").length).toBe(1);
    expect(r.apollo.lastCall("taxonomyUpdate")?.variables).toEqual({
      id: 13,
      data: {
        name: { de: "Barrierefreiheit", en: "Accessibility features" },
        slug: { de: "barrierefreiheit", en: "accessibility" },
        hasIcons: false,
        hasReducedVisibility: false,
        hasColor: true,
        collectPrimaryTerm: false,
        isRequired: false,
        modules: { set: [{ id: 2 }] },
      },
    });
    await expect.poll(savedToastsAddedSince(before)).toBeGreaterThan(0);
    await expect.poll(leaveGuardArmed).toBe(false);
    expect(r.history.location.pathname).toBe("/taxonomies/update/13");
  });

  it("checking a further module adds it to modules.set AG-TX2", async () => {
    const r = renderWithProviders(<TaxonomiesUpdate />, {
      ...taxonomyUpdateRoute(12),
      user: "administrator",
      handlers: taxonomyHandlers(),
    });
    await expect
      .element(textbox("Name (en)"))
      .toHaveValue("Type of organisation");
    await expect
      .element(page.getByRole("checkbox", { name: "Locations" }))
      .toBeChecked();
    await expect
      .element(page.getByRole("checkbox", { name: "Events" }))
      .not.toBeChecked();

    await page.getByText("Events", { exact: true }).click();
    await expect
      .element(page.getByRole("checkbox", { name: "Events" }))
      .toBeChecked();
    await button("Update").click();

    await expect.poll(() => r.apollo.callsOf("taxonomyUpdate").length).toBe(1);
    const { id, data } = present(
      r.apollo.lastCall("taxonomyUpdate"),
      "the taxonomyUpdate call"
    ).variables;
    expect(id).toBe(12);
    expect(data.modules).toEqual({ set: [{ id: 1 }, { id: 2 }] });
  });
});

describe("Taxonomy Update: the form after a save", () => {
  it("an unchecked module saved together with the name stays unchecked when the save answer re-emits the cached taxonomy and the next save sends it", async () => {
    // The save answer carries every field the mutation selects, with __typename: without them Apollo
    // drops the answer and the cached taxonomy is never emitted again.
    const stored = taxonomyFixture(13, { __typename: "Taxonomy" });
    const r = renderWithProviders(<TaxonomiesUpdate />, {
      ...taxonomyUpdateRoute(13),
      user: "administrator",
      handlers: {
        ...taxonomyHandlers(),
        taxonomy: { data: { taxonomy: stored } },
        taxonomyUpdate: (vars: GqlVariables) => ({
          data: {
            taxonomyUpdate: {
              __typename: "Taxonomy",
              id: vars.id,
              name: { de: "Barrierefrei gespeichert", en: "Accessible" },
              slug: stored.slug,
              hasColor: stored.hasColor,
              collectPrimaryTerm: stored.collectPrimaryTerm,
              isRequired: stored.isRequired,
            },
          },
        }),
      },
    });
    const locations = () => page.getByRole("checkbox", { name: "Locations" });
    await expect.element(textbox("Name (en)")).toHaveValue("Accessibility");
    await expect.element(locations()).toBeChecked();

    await userEvent.fill(textbox("Name (en)"), "Accessible");
    await page.getByText("Locations", { exact: true }).click();
    await expect.element(locations()).not.toBeChecked();
    await button("Update").click();
    await expect.poll(() => r.apollo.callsOf("taxonomyUpdate")).toHaveLength(1);
    await expect
      .poll(() => JSON.stringify(r.apollo.client.cache.extract()))
      .toContain("Barrierefrei gespeichert");

    await expect.element(locations()).not.toBeChecked();

    await userEvent.fill(textbox("Name (en)"), "Accessible 2");
    await button("Update").click();
    await expect.poll(() => r.apollo.callsOf("taxonomyUpdate")).toHaveLength(2);
    expect(r.apollo.lastCall("taxonomyUpdate")?.variables.data.modules).toEqual(
      { set: [{ id: 2 }] }
    );
  });
});
