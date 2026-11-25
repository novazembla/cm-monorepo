/**
 * Field error messages of the Pages Create and Update forms (modules/Pages/Create.tsx,
 * Update.tsx, forms/PageForm.tsx, forms/ValidationSchemas.ts).
 *
 * The rich-text fields are filled in both languages where a save is needed, so the tests do not
 * depend on which language the default-language rules and stars use.
 */
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { PublishStatus } from "@culturemap/core";
import { PagesCreate } from "~/modules/Pages/Create";
import { PagesUpdate } from "~/modules/Pages/Update";
import { mockWindowFetch, renderWithProviders } from "../../support/render";
import {
  ADMIN_USERS,
  BUG_ASSERT,
  INVALID_SLUG,
  REQUIRED,
  button,
  fieldOf,
  hasStar,
  labelHasStar,
  textbox,
} from "./helpers";

const pageFixture = (overrides: Record<string, unknown> = {}) => ({
  id: 8,
  title: { de: "Impressum", en: "Imprint" },
  slug: { de: "impressum", en: "imprint" },
  intro: { de: "<p>Anriss</p>", en: "<p>Intro</p>" },
  content: { de: "<p>Inhalt</p>", en: "<p>Content</p>" },
  metaDesc: { de: "", en: "" },
  status: PublishStatus.DRAFT,
  ownerId: 2,
  heroImage: null,
  createdAt: "2030-01-01T00:00:00.000Z",
  updatedAt: "2030-01-01T00:00:00.000Z",
  ...overrides,
});

// pageCreate never answers, so a save that is sent although it should not be keeps the form on
// the screen (no navigation to the new page) and the field assertions run against it
const renderCreate = () =>
  renderWithProviders(<PagesCreate />, {
    route: "/pages/create",
    path: "/pages/create",
    user: "editor",
    handlers: { pageCreate: () => new Promise(() => undefined) },
  });

const renderUpdate = () => {
  mockWindowFetch();
  return renderWithProviders(<PagesUpdate />, {
    route: "/pages/update/8",
    path: "/pages/update/:id",
    user: "editor",
    handlers: {
      page: { data: { page: pageFixture(), adminUsers: ADMIN_USERS } },
      pageUpdate: { data: { pageUpdate: { id: 8 } } },
    },
  });
};

const fillCreate = async (skip: string[] = []) => {
  const fields: [string, string][] = [
    ["Title (de)", "Neue Seite"],
    ["Title (en)", "New page"],
    ["Slug (de)", "neue-seite"],
    ["Slug (en)", "new-page"],
    ["Intro (DE)", "Anriss"],
    ["Intro (EN)", "Intro"],
    ["Content (DE)", "Inhalt"],
    ["Content (EN)", "Content"],
  ];
  for (const [name, text] of fields)
    if (!skip.includes(name)) await userEvent.type(textbox(name), text);
};

describe("Pages Create: slug", () => {
  it("[BUG] KB-10440 an empty slug shows the required message, not the character rule", async () => {
    const r = renderCreate();
    await fillCreate(["Slug (en)"]);

    await button("Save draft").click();

    await expect.element(textbox("Slug (en)")).toBeInvalid();
    await expect
      .element(textbox("Slug (en)"), BUG_ASSERT)
      .toHaveAccessibleDescription(REQUIRED);
    expect(r.apollo.callsOf("pageCreate")).toHaveLength(0);
  });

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

describe("Pages Update: slug", () => {
  it("[BUG] KB-10440 a cleared slug on the update form shows the required message, not the character rule", async () => {
    const r = renderUpdate();
    await expect.element(textbox("Slug (en)")).toHaveValue("imprint");

    await userEvent.clear(textbox("Slug (en)"));
    await button("Update").click();

    await expect.element(textbox("Slug (en)")).toBeInvalid();
    await expect
      .element(textbox("Slug (en)"), BUG_ASSERT)
      .toHaveAccessibleDescription(REQUIRED);
    expect(r.apollo.callsOf("pageUpdate")).toHaveLength(0);
  });
});

describe("Pages Create: intro", () => {
  it("title and slug carry the required star", async () => {
    renderCreate();
    await expect.element(textbox("Title (en)")).toBeVisible();

    expect(hasStar("title_en")).toBe(true);
    expect(hasStar("slug_de")).toBe(true);
  });

  it("[BUG] KB-10441 an empty Intro, which carries the required star, gets a required message and the page is not saved", async () => {
    const r = renderCreate();
    await fillCreate(["Intro (DE)", "Intro (EN)"]);
    expect(labelHasStar("Intro (")).toBe(true);
    // the star and the rule may follow different default-language settings, so the message may
    // appear under either Intro field
    const intros = [
      fieldOf(textbox("Intro (DE)")),
      fieldOf(textbox("Intro (EN)")),
    ];

    await button("Save draft").click();

    await expect
      .poll(
        () =>
          intros.some((g) =>
            (g.element().textContent ?? "").includes(REQUIRED)
          ),
        BUG_ASSERT
      )
      .toBe(true);
    expect(r.apollo.callsOf("pageCreate")).toHaveLength(0);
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
