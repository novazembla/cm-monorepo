/**
 * Field error messages of the Taxonomies forms: taxonomy Create and Update, term Create and
 * Update (modules/Taxonomies/*.tsx, forms/TaxonomyForm.tsx, forms/ValidationSchemas.ts).
 *
 * The mutations never answer, so a save that is sent although it should not be keeps the form on
 * the screen and the field assertions still run against it; each test checks the recorded calls.
 */
import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import {
  fillNameAndSlug,
  renderTermCreate as renderCreateTerm,
  renderTermUpdate as renderUpdateTerm,
} from "./screens";
import { BUG_ASSERT, REQUIRED, button, hasStar, textbox } from "./helpers";

const NOT_A_HEX_COLOR = /valid HEX color/;

describe("Term Create", () => {
  it("a new term of a taxonomy with icons is not saved with an empty icon key and shows the required message", async () => {
    const r = renderCreateTerm({ hasIcons: true });
    await fillNameAndSlug();
    await expect.element(textbox("Icon key")).toBeVisible();

    await button("Save").click();

    await expect
      .element(textbox("Icon key"), BUG_ASSERT)
      .toHaveAccessibleDescription(REQUIRED);
    expect(r.apollo.callsOf("termCreate")).toHaveLength(0);
  });

  it("a new term of a taxonomy with colours is not saved with an empty colour and shows the required message", async () => {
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

  it("a cleared colour of a taxonomy with colours shows the required message, not the HEX rule", async () => {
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

  it("a term with a colour and an empty optional dark colour is saved", async () => {
    const r = renderUpdateTerm({ colorDark: null }, { hasColor: true });
    await expect.element(textbox("Color (light)")).toHaveValue("#aa5566");
    expect(hasStar("colorDark")).toBe(false);

    await button("Update").click();

    await expect.element(textbox("Color (dark)"), BUG_ASSERT).not.toBeInvalid();
    await expect
      .poll(() => r.apollo.callsOf("termUpdate").length, BUG_ASSERT)
      .toBe(1);
  });

  it("name and slug carry the required star", async () => {
    renderUpdateTerm();
    await expect.element(textbox("Slug (en)")).toHaveValue("music");

    expect(hasStar("slug_en")).toBe(true);
    expect(hasStar("name_de")).toBe(true);
  });
});
