/**
 * Tours Create screen (modules/Tours/Create.tsx + forms/TourForm.tsx): validation, the
 * `tourCreate` input, the slug error, and the Cancel button per role.
 *
 * Already pinned by the smoke `apps/backend/test/browser/smoke/tours-map.browser.test.tsx`
 * ("Create renders and its submit is answered by tourCreate"): a successful save navigates to
 * `/tours/update/<id>/`.
 *
 * Intro and description are required in the default language of `~/config` (English in the test
 * env), so the tests fill all four rich-text fields when they need a save.
 */
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { PublishStatus } from "@culturemap/core";
import { ToursCreate } from "~/modules/Tours/Create";
import { present } from "../../support/narrow";
import { renderWithProviders } from "../../support/render";
import type { GqlHandlers } from "../../support/apollo";
import type { Role } from "../../support/data";
import { TOUR_CREATE_ROUTE, tourHandlers } from "../../support/data";
import { BUG_ASSERT, button, cancelEntry, textbox } from "./helpers";

const renderCreate = (opts: { user?: Role; extra?: GqlHandlers } = {}) =>
  renderWithProviders(<ToursCreate />, {
    ...TOUR_CREATE_ROUTE,
    user: opts.user ?? "editor",
    handlers: { ...tourHandlers(), ...(opts.extra ?? {}) },
  });

const fillTour = async () => {
  await userEvent.type(textbox("Title (de)"), "Neue Tour");
  await userEvent.type(textbox("Title (en)"), "New tour");
  await userEvent.type(textbox("Slug (de)"), "neue-tour");
  await userEvent.type(textbox("Slug (en)"), "new-tour");
  await userEvent.type(textbox("Order number"), "4");
  for (const [name, text] of [
    ["Intro (DE)", "Anriss"],
    ["Intro (EN)", "Teaser"],
    ["Description (DE)", "Beschreibung"],
    ["Description (EN)", "Description"],
  ])
    await userEvent.type(textbox(name), text);
};

/** The form control (Chakra `role="group"`) that holds the textbox `name`. */
const fieldOf = (name: string) =>
  page.elementLocator(
    textbox(name).element().closest('[role="group"]') as HTMLElement
  );

describe("Tours Create", () => {
  it("an empty submit shows the required errors and sends nothing (T-UI5)", async () => {
    const r = renderCreate();
    await expect.element(textbox("Title (de)")).toBeVisible();

    await button("Save").click();

    for (const name of [
      "Title (de)",
      "Title (en)",
      "Slug (de)",
      "Slug (en)",
      "Order number",
    ])
      await expect.element(textbox(name)).toBeInvalid();
    await expect
      .element(
        fieldOf("Title (de)").getByText("This field is a required field")
      )
      .toBeVisible();
    expect(r.apollo.callsOf("tourCreate")).toHaveLength(0);
  });

  it("a filled form sends tourCreate owned by the user, as Draft, with an empty path (T-UI5)", async () => {
    const r = renderCreate();
    await fillTour();

    await button("Save").click();

    await expect.poll(() => r.apollo.callsOf("tourCreate").length).toBe(1);
    const { data } = present(
      r.apollo.lastCall("tourCreate"),
      "the tourCreate call"
    ).variables;
    expect(data).toMatchObject({
      owner: { connect: { id: 2 } },
      status: PublishStatus.DRAFT,
      orderNumber: 4,
      path: {},
      title: { de: "Neue Tour", en: "New tour" },
      slug: { de: "neue-tour", en: "new-tour" },
    });
    expect(data.teaser.en).toMatch(/Teaser/);
    expect(data.description.de).toMatch(/Beschreibung/);
  });

  it("a slug that is not unique is reported at that slug field (T-UI5)", async () => {
    const r = renderCreate({
      extra: {
        tourCreate: () => ({
          errors: [{ message: "Slug is not unique in [en]" }],
        }),
      },
    });
    await fillTour();

    await button("Save").click();

    await expect.poll(() => r.apollo.callsOf("tourCreate").length).toBe(1);
    await expect.element(textbox("Slug (en)")).toBeInvalid();
    await expect
      .element(fieldOf("Slug (en)").getByText(/not unique/))
      .toBeVisible();
    await expect.element(textbox("Slug (de)")).not.toBeInvalid();
    expect(r.history.location.pathname).toBe("/tours/create");
  });

  it("an editor gets the Cancel button (control for T-UI10)", async () => {
    renderCreate({ user: "editor" });
    await expect.element(textbox("Title (de)")).toBeVisible();

    await expect.element(cancelEntry()).toBeVisible();
  });

  it("a contributor gets the Cancel button on the Create screen (T-UI10)", async () => {
    renderCreate({ user: "contributor" });
    await expect.element(textbox("Title (de)")).toBeVisible();
    await expect.element(button("Save")).toBeVisible();

    await expect.element(cancelEntry(), BUG_ASSERT).toBeVisible();
  });
});
