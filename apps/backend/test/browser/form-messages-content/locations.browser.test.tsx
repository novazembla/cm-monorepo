/**
 * Field error messages of the Locations Create and Update screens (modules/Locations/Create.tsx,
 * Update.tsx + forms/ModuleForm.tsx, forms/ModuleLocationValidationSchema.ts), rendered without
 * the map (LocationPicker returns early; lat/lng come from the number inputs).
 *
 * Each test submits the form and reads the message the user sees under the field.
 */
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { DataImportStatus } from "@culturemap/core";
import { LocationsImportUpdate } from "~/modules/Locations/ImportUpdate";
import { renderWithProviders } from "../../support/render";
import { locationFixture } from "../../support/data";
import {
  locationCreateLoaded as createLoaded,
  locationUpdateLoaded as updateLoaded,
  renderLocationCreate as renderCreate,
  renderLocationUpdate as renderUpdate,
} from "./screens";
import {
  BUG_ASSERT,
  button,
  fieldOf,
  hasStar,
  longText,
  messageAt,
  spin,
  textbox,
} from "./helpers";
import { sentVariables } from "../../support/sent";

const saveDraft = () => page.getByRole("button", { name: "Save draft" });
const updateButton = () =>
  page.getByRole("button", { name: "Update", exact: true });

const fillRequired = async (slugs = { de: "neuer-ort", en: "new-place" }) => {
  await createLoaded();
  await userEvent.fill(textbox("Title (de)"), "Neuer Ort");
  await userEvent.fill(textbox("Title (en)"), "New place");
  await userEvent.fill(textbox("Slug (de)"), slugs.de);
  await userEvent.fill(textbox("Slug (en)"), slugs.en);
  await userEvent.fill(textbox("Street (1)"), "Unter den Linden");
  await userEvent.fill(textbox("House Number"), "7");
  await userEvent.fill(textbox("Post Code"), "10117");
  await userEvent.fill(textbox("City"), "Berlin");
  await userEvent.fill(spin("Latitude"), "52.51");
  await userEvent.fill(spin("Longitude"), "13.39");
};

describe("Locations: required taxonomy and gallery image", () => {
  it("a new gallery row without an uploaded image says 'Please upload an image' and nothing is saved", async () => {
    const r = renderUpdate();
    await updateLoaded();
    await expect
      .element(
        page.getByRole("textbox", { name: "Alternative text (de)" }).nth(2)
      )
      .toHaveValue("Bild 303");

    // a new, empty row below the first gallery image (302), above 303
    await page
      .getByRole("button", { name: "Add a new image below the current one" })
      .first()
      .click();
    await expect
      .poll(
        () =>
          page
            .getByRole("button", {
              name: "Add a new image below the current one",
            })
            .all().length
      )
      .toBe(3);
    await updateButton().click();

    // either the form stops with a message or it sends the save; wait for one of them
    await expect
      .poll(
        () =>
          r.apollo.callsOf("locationUpdate").length > 0 ||
          page.getByText("Please upload an image").all().length > 0
      )
      .toBe(true);
    expect(
      r.apollo
        .callsOf("locationUpdate")
        .map((c) => c.variables.data.images?.set)
    ).toEqual([]);
    await expect
      .element(page.getByText("Please upload an image"), BUG_ASSERT)
      .toBeVisible();
  });
});

describe("Locations: slugs", () => {
  it("a slug that is taken says 'This value is not unique'", async () => {
    const r = renderCreate({
      locationCreate: { errors: [{ message: "Slug is not unique in [de]" }] },
    });
    await fillRequired();

    await saveDraft().click();
    await expect.poll(() => r.apollo.callsOf("locationCreate").length).toBe(1);

    await expect.element(textbox("Slug (de)")).toBeInvalid();
    await expect
      .element(textbox("Slug (de)"), BUG_ASSERT)
      .toHaveAccessibleDescription("This value is not unique");
  });

  it("the same slug in German and English says that the slugs must differ, not that the slug is taken", async () => {
    // The API answers equal slugs of one record with this text (packages/api/src/dao/shared.ts ›
    // daoSharedCheckSlugUnique flags both languages, the location DAO throws the joined list).
    const r = renderCreate({
      locationCreate: {
        errors: [
          {
            message:
              "Slug is not unique in [de,en] (the slugs of one record must differ between languages)",
          },
        ],
      },
    });
    await fillRequired({ de: "haus", en: "haus" });

    await saveDraft().click();
    await expect.poll(() => r.apollo.callsOf("locationCreate").length).toBe(1);

    await expect.element(textbox("Slug (de)")).toBeInvalid();
    await expect
      .poll(() => messageAt(textbox("Slug (de)")), BUG_ASSERT)
      .toMatch(/differ|same slug/i);
  });
});

describe("Locations: rich-text limits", () => {
  it("an offers text as long as the counter allows is accepted", async () => {
    renderCreate();
    await createLoaded();
    const editor = textbox("Offers (DE)");
    const counter = () =>
      fieldOf(editor)
        .element()
        .textContent?.match(/(\d+)\/(\d+) characters/);
    await expect.poll(() => counter()?.[2]).toMatch(/^\d+$/);
    const limit = Number(counter()?.[2]);

    await userEvent.fill(editor, longText(limit));
    await expect.poll(() => counter()?.[1]).toBe(String(limit));
    await saveDraft().click();

    await expect.element(textbox("Title (de)")).toBeInvalid();
    await expect.poll(() => messageAt(editor), BUG_ASSERT).toBe("");
  });

  it("an accessibility text as long as the counter allows is accepted", async () => {
    renderCreate();
    await createLoaded();
    const editor = textbox("Accessibility Information (DE)");
    const counter = () =>
      fieldOf(editor)
        .element()
        .textContent?.match(/(\d+)\/(\d+) characters/);
    await expect.poll(() => counter()?.[2]).toMatch(/^\d+$/);
    const limit = Number(counter()?.[2]);

    await userEvent.fill(editor, longText(limit));
    await expect.poll(() => counter()?.[1]).toBe(String(limit));
    await saveDraft().click();

    await expect.element(textbox("Title (de)")).toBeInvalid();
    await expect.poll(() => messageAt(editor), BUG_ASSERT).toBe("");
  });

  it("a location whose offers and accessibility columns are NULL can be saved", async () => {
    // the API maps a NULL column to null inside the translated object (dao/shared.ts ›
    // daoSharedMapTranslatedColumnsInRowToJson); offers_* and accessibilityInformation_* are nullable
    const r = renderUpdate(
      locationFixture({
        offers: { de: null, en: null },
        accessibilityInformation: { de: null, en: null },
      })
    );
    await updateLoaded();

    await updateButton().click();

    await expect.poll(() => r.apollo.callsOf("locationUpdate").length).toBe(1);
  });
});

describe("Locations: CSV import", () => {
  it("the starred 'CSV File' field of a location import without a file shows a message on save (or carries no star)", async () => {
    const r = renderWithProviders(<LocationsImportUpdate />, {
      route: "/locations/import/7",
      path: "/locations/import/:id",
      user: "editor",
      handlers: {
        dataImportRead: {
          data: {
            dataImportRead: {
              id: 7,
              title: "CSV Orte",
              log: [],
              errors: [],
              warnings: [],
              status: DataImportStatus.CREATED,
              mapping: [],
              file: null,
              createdAt: "2030-01-01T00:00:00.000Z",
              updatedAt: "2030-01-01T00:00:00.000Z",
            },
          },
        },
        dataImportUpdate: (v) => ({
          data: {
            dataImportUpdate: {
              id: v.id,
              title: sentVariables(v).data.title,
              log: [],
              errors: [],
              mapping: [],
              status: sentVariables(v).data.status,
            },
          },
        }),
      },
    });
    const label = page.getByText(/^CSV File\*?$/);
    await expect.element(label).toBeVisible();
    await expect.element(textbox("Title")).toHaveValue("CSV Orte");
    const starred = hasStar(label);

    await button("Update").click();

    // either the form stops with a message or it sends the update; wait for one of them
    await expect
      .poll(
        () =>
          r.apollo.callsOf("dataImportUpdate").length > 0 ||
          messageAt(label) !== ""
      )
      .toBe(true);
    expect(messageAt(label) !== "").toBe(starred);
  });
});

describe("Locations: clearing a translation", () => {
  it("emptying the English meta description sends an empty English text, so the stored one is cleared", async () => {
    const r = renderUpdate(
      locationFixture({ metaDesc: { de: "Beschreibung", en: "Description" } })
    );
    await updateLoaded();

    await userEvent.clear(
      page.getByRole("textbox", { name: "Meta Description (en)" })
    );
    await updateButton().click();
    await expect.poll(() => r.apollo.callsOf("locationUpdate").length).toBe(1);

    expect(
      r.apollo.callsOf("locationUpdate")[0].variables.data.metaDesc
    ).toEqual({ de: "Beschreibung", en: "" });
  });
});
