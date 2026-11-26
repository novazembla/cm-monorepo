/**
 * Field error messages of the Pages Create and Update forms (modules/Pages/Create.tsx,
 * Update.tsx, forms/PageForm.tsx, forms/ValidationSchemas.ts).
 *
 * The rich-text fields are filled in both languages where a save is needed, so the tests do not
 * depend on which language the default-language rules and stars use.
 */
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { PagesCreate } from "~/modules/Pages/Create";
import { renderWithProviders } from "../../support/render";
import {
  fillPageCreate as fillCreate,
  renderPageCreate as renderCreate,
} from "./screens";
import { fieldOf } from "../form-messages-content/helpers";
import { INVALID_SLUG, REQUIRED, button, hasStar, textbox } from "./helpers";

describe("Pages Create: slug", () => {
  it("a slug with invalid characters shows the character rule", async () => {
    const r = renderCreate();
    await fillCreate(["Slug (en)"]);
    await userEvent.type(textbox("Slug (en)"), "new page!");

    await button("Save draft").click();

    await expect
      .element(textbox("Slug (en)"))
      .toHaveAccessibleDescription(INVALID_SLUG);
    expect(r.apollo.callsOf("pageCreate")).toHaveLength(0);
  });

  it("a slug the API reports as not unique is shown at that slug field", async () => {
    const r = renderWithProviders(<PagesCreate />, {
      route: "/pages/create",
      path: "/pages/create",
      user: "editor",
      handlers: {
        pageCreate: () => ({
          errors: [{ message: "Slug is not unique in [en]" }],
        }),
      },
    });
    await fillCreate();

    await button("Save draft").click();

    await expect.poll(() => r.apollo.callsOf("pageCreate").length).toBe(1);
    await expect
      .element(textbox("Slug (en)"))
      .toHaveAccessibleDescription(/not unique/);
    await expect.element(textbox("Slug (de)")).not.toBeInvalid();
  });

  it("an empty title shows the required message", async () => {
    renderCreate();
    await fillCreate(["Title (en)"]);

    await button("Save draft").click();

    await expect
      .element(textbox("Title (en)"))
      .toHaveAccessibleDescription(REQUIRED);
  });
});

describe("Pages Create: intro", () => {
  it("title and slug carry the required star", async () => {
    renderCreate();
    await expect.element(textbox("Title (en)")).toBeVisible();

    expect(hasStar("title_en")).toBe(true);
    expect(hasStar("slug_de")).toBe(true);
  });

  it("an empty Content gets the required message and the page is not saved", async () => {
    const r = renderCreate();
    await fillCreate(["Content (DE)", "Content (EN)"]);

    await button("Save draft").click();

    await expect
      .element(fieldOf(textbox("Content (EN)")).getByText(REQUIRED))
      .toBeVisible();
    expect(r.apollo.callsOf("pageCreate")).toHaveLength(0);
    // the form stays on the screen
    await expect
      .element(page.getByRole("button", { name: "Save draft" }))
      .toBeVisible();
  });
});
