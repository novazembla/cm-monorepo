/**
 * Term Create and Update (modules/Taxonomies/CreateTerm.tsx, UpdateTerm.tsx): what a save sends and the success
 * path that follows (navigation to the taxonomy's terms on Create; "saved" toast and released leave guard on
 * Update). The mutations resolve with their success shape (`taxonomyHandlers()`).
 *
 * CreateTerm is checked on a taxonomy without icons and colours, and the icon key and colours it sends are not
 * asserted: CreateTerm ignores the taxonomy's icon and colour flags. UpdateTerm keeps a non-empty dark colour:
 * an empty one cannot be saved today.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import i18n from "i18next";
import { CreateTerm } from "~/modules/Taxonomies/CreateTerm";
import { UpdateTerm } from "~/modules/Taxonomies/UpdateTerm";
import type { GqlVariables } from "../../support/apollo";
import { renderWithProviders } from "../../support/render";
import {
  taxonomyFixture,
  taxonomyHandlers,
  termCreateRoute,
  termFixture,
  termUpdateRoute,
} from "../../support/data";
import {
  BUG_ASSERT,
  savedToasts,
  savedToastsAddedSince,
} from "../events/fixtures";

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

const renderCreateTerm = (language: "en" | "de" = "en") =>
  renderWithProviders(<CreateTerm />, {
    ...termCreateRoute(11),
    user: "administrator",
    language,
    handlers: {
      ...taxonomyHandlers(),
      taxonomy: {
        data: { taxonomy: taxonomyFixture(11, { hasReducedVisibility: true }) },
      },
    },
  });

describe("Term Create save", () => {
  it("a valid term sends the route's taxonomyId, name, slug and the visibility flag, then opens the taxonomy's terms AG-TX3", async () => {
    const r = renderCreateTerm();
    await expect
      .element(
        page.getByRole("checkbox", { name: "Term has reduced Visibility" })
      )
      .not.toBeChecked();
    await userEvent.type(textbox("Name (de)"), "Senioren");
    await userEvent.type(textbox("Name (en)"), "Seniors");
    await userEvent.type(textbox("Slug (de)"), "senioren");
    await userEvent.type(textbox("Slug (en)"), "seniors");
    await page
      .getByText("Term has reduced Visibility", { exact: true })
      .click();

    await button("Save").click();

    await expect.poll(() => r.apollo.callsOf("termCreate").length).toBe(1);
    expect(r.apollo.lastCall("termCreate")?.variables).toMatchObject({
      data: {
        taxonomyId: 11,
        name: { de: "Senioren", en: "Seniors" },
        slug: { de: "senioren", en: "seniors" },
        hasReducedVisibility: true,
      },
    });
    await expect
      .poll(() => r.history.location.pathname)
      .toBe("/taxonomies/11/terms");
  });

  it("German UI: the term visibility switch is labelled in German AG-TX3", async () => {
    renderCreateTerm("de");
    expect(i18n.language).toBe("de");
    const visibility = page.getByRole("checkbox");
    await expect.element(textbox("Name (de)")).toBeVisible();
    await expect.element(visibility).toHaveAccessibleName(/\S/);

    await expect
      .element(visibility, BUG_ASSERT)
      .not.toHaveAccessibleName(/term has reduced visibility/i);
  });
});

describe("Term Update save", () => {
  it("a save sends the route's term id and the term fields, shows the toast and releases the leave guard AG-TX4", async () => {
    const term = termFixture(
      111,
      { iconKey: "icon-children", berlinDeKey: "7" },
      { hasIcons: true, hasReducedVisibility: true, hasColor: true }
    );
    const r = renderWithProviders(<UpdateTerm />, {
      ...termUpdateRoute(11, 111),
      user: "administrator",
      handlers: { ...taxonomyHandlers(), term: { data: { term } } },
    });
    await expect.element(textbox("Name (en)")).toHaveValue("Children");
    await expect.element(textbox("Icon key")).toHaveValue("icon-children");
    await expect.element(textbox("Color (dark)")).toHaveValue("#663344");

    await userEvent.fill(textbox("Name (en)"), "Kids");
    await userEvent.fill(textbox("Icon key"), "icon-kids");
    await userEvent.fill(textbox("Color (light)"), "#123abc");
    await page
      .getByText("Term has reduced Visibility", { exact: true })
      .click();
    await expect.poll(leaveGuardArmed).toBe(true);

    const before = savedToasts();
    await button("Update").click();

    await expect.poll(() => r.apollo.callsOf("termUpdate").length).toBe(1);
    expect(r.apollo.lastCall("termUpdate")?.variables).toEqual({
      id: 111,
      data: {
        name: { de: "Kinder", en: "Kids" },
        slug: { de: "kinder", en: "children" },
        iconKey: "icon-kids",
        berlinDeKey: "7",
        hasReducedVisibility: true,
        color: "#123abc",
        colorDark: "#663344",
      },
    });
    await expect.poll(savedToastsAddedSince(before)).toBeGreaterThan(0);
    await expect.poll(leaveGuardArmed).toBe(false);
    expect(r.history.location.pathname).toBe("/taxonomies/11/update/111/");
  });
});

describe("Term Update: the form after a save", () => {
  it("the typed values stay when the save answer, which returns every form field, re-emits the cached term, and the next save sends them", async () => {
    // The save answer carries every field the mutation selects, with __typename, so Apollo merges it.
    const term = termFixture(
      111,
      { __typename: "Term", iconKey: "icon-children", berlinDeKey: "7" },
      { hasIcons: true, hasReducedVisibility: true, hasColor: true }
    );
    const r = renderWithProviders(<UpdateTerm />, {
      ...termUpdateRoute(11, 111),
      user: "administrator",
      handlers: {
        ...taxonomyHandlers(),
        term: { data: { term } },
        termUpdate: (vars: GqlVariables) => ({
          data: {
            termUpdate: {
              __typename: "Term",
              id: vars.id,
              name: { de: "Kinder", en: "Kids" },
              slug: term.slug,
              iconKey: "icon-kids",
              berlinDeKey: "7",
              hasReducedVisibility: false,
              color: "#123abc",
              colorDark: term.colorDark,
            },
          },
        }),
      },
    });
    await expect.element(textbox("Name (en)")).toHaveValue("Children");

    await userEvent.fill(textbox("Name (en)"), "Kids");
    await userEvent.fill(textbox("Icon key"), "icon-kids");
    await userEvent.fill(textbox("Color (light)"), "#123abc");
    await button("Update").click();
    await expect.poll(() => r.apollo.callsOf("termUpdate")).toHaveLength(1);
    await expect
      .poll(() => JSON.stringify(r.apollo.client.cache.extract()))
      .toContain("icon-kids");

    await expect.element(textbox("Name (en)")).toHaveValue("Kids");
    await expect.element(textbox("Icon key")).toHaveValue("icon-kids");
    await expect.element(textbox("Color (light)")).toHaveValue("#123abc");

    await userEvent.fill(textbox("Name (en)"), "Kids 2");
    await button("Update").click();
    await expect.poll(() => r.apollo.callsOf("termUpdate")).toHaveLength(2);
    expect(r.apollo.lastCall("termUpdate")?.variables.data).toMatchObject({
      name: { de: "Kinder", en: "Kids 2" },
      iconKey: "icon-kids",
      color: "#123abc",
    });
  });
});
