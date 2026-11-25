/**
 * Pages Update screen: which hero image fields carry the required star and which show the required
 * message (modules/Pages/forms/PageForm.tsx with FieldSingleImage, forms/ValidationSchemas.ts).
 * Same check as the Locations hero image in form-messages-content/locations.browser.test.tsx.
 */
import { describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { PublishStatus } from "@culturemap/core";
import { PagesUpdate } from "~/modules/Pages/Update";
import { mockWindowFetch, renderWithProviders } from "../../support/render";
import {
  locationImage,
  pageFixture,
  pageHandlers,
  pageUpdateRoute,
} from "../../support/data";
import { hasStar, messageAt } from "../form-messages-content/helpers";
import { BUG_ASSERT, button, heroGroup, textbox } from "./helpers";

describe("Pages Update: hero image alt text and credits", () => {
  it("[BUG] KB-10420 the hero image alt text and credits with the required star are the fields that show the required message AG-PG5", async () => {
    mockWindowFetch();
    const empty = { de: "", en: "" };
    const r = renderWithProviders(<PagesUpdate />, {
      ...pageUpdateRoute(),
      user: "editor",
      handlers: pageHandlers({
        page: pageFixture({
          status: PublishStatus.DRAFT,
          heroImage: locationImage(801, {
            alt: empty,
            credits: empty,
            cropPosition: 1,
          }),
        }),
      }),
    });
    await expect.element(textbox("Title (de)")).toHaveValue("Impressum");
    await expect
      .element(page.getByRole("img", { name: "Featured image" }))
      .toBeVisible();
    const fields = [
      heroGroup().getByRole("textbox", {
        name: "Alternative text (de)",
        exact: true,
      }),
      heroGroup().getByRole("textbox", {
        name: "Alternative text (en)",
        exact: true,
      }),
      heroGroup().getByRole("textbox", {
        name: "Copyright information (de)",
        exact: true,
      }),
      heroGroup().getByRole("textbox", {
        name: "Copyright information (en)",
        exact: true,
      }),
    ];
    const stars = fields.map((f) => hasStar(f));
    expect(stars.some(Boolean)).toBe(true);

    await button("Update").click();

    await expect.poll(() => fields.some((f) => messageAt(f) !== "")).toBe(true);
    expect(r.apollo.callsOf("pageUpdate")).toHaveLength(0);
    await expect
      .poll(() => fields.map((f) => messageAt(f) !== ""), BUG_ASSERT)
      .toEqual(stars);
  });
});
