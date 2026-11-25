/**
 * Field error messages of the Locations Create and Update screens (modules/Locations/Create.tsx,
 * Update.tsx + forms/ModuleForm.tsx, forms/ModuleLocationValidationSchema.ts), rendered without
 * the map (LocationPicker returns early; lat/lng come from the number inputs).
 *
 * Each test submits the form and reads the message the user sees under the field.
 */
import { describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { DataImportStatus } from "@culturemap/core";
import { LocationsCreate } from "~/modules/Locations/Create";
import { LocationsUpdate } from "~/modules/Locations/Update";
import { LocationsImportUpdate } from "~/modules/Locations/ImportUpdate";
import { mockWindowFetch, renderWithProviders } from "../../support/render";
import type { GqlHandler } from "../../support/apollo";
import {
  LOCATION_CREATE_ROUTE,
  locationFixture,
  locationHandlers,
  locationImage,
  locationTaxonomies,
  locationUpdateRoute,
} from "../../support/data";
import {
  BUG_ASSERT,
  NO_MAP,
  button,
  fieldOf,
  hasStar,
  longText,
  messageAt,
  spin,
  taxonomyField,
  textbox,
} from "./helpers";

const renderCreate = (
  o: { taxonomies?: unknown[]; locationCreate?: GqlHandler } = {}
) => {
  const handlers = locationHandlers({ taxonomies: o.taxonomies });
  return renderWithProviders(<LocationsCreate />, {
    ...LOCATION_CREATE_ROUTE,
    user: "editor",
    handlers: o.locationCreate
      ? { ...handlers, locationCreate: o.locationCreate }
      : handlers,
    config: NO_MAP,
  });
};

const renderUpdate = (
  location: Record<string, unknown> = locationFixture()
) => {
  // saving a published location fires cache-warming fetches; keep them off the network
  if (!vi.isMockFunction(window.fetch)) mockWindowFetch();
  return renderWithProviders(<LocationsUpdate />, {
    ...locationUpdateRoute(),
    user: "editor",
    handlers: locationHandlers({ location }),
    config: NO_MAP,
  });
};

const saveDraft = () => page.getByRole("button", { name: "Save draft" });
const updateButton = () =>
  page.getByRole("button", { name: "Update", exact: true });
const createLoaded = () =>
  expect
    .element(page.getByRole("checkbox", { name: "Children" }))
    .toBeVisible();
const updateLoaded = () =>
  expect.element(textbox("Title (de)")).toHaveValue("Haus am See");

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
  it("[BUG] KB-10409 a required taxonomy without a choice says 'Please select at least one item'", async () => {
    renderCreate({
      taxonomies: locationTaxonomies({ type: { isRequired: true } }),
    });
    await createLoaded();

    await saveDraft().click();

    const field = taxonomyField("Type of institution");
    await expect.element(textbox("Title (de)")).toBeInvalid();
    await expect
      .poll(() => messageAt(page.getByRole("checkbox", { name: "Museum" })))
      .not.toBe("");
    await expect
      .element(field.getByText("Please select at least one item"), BUG_ASSERT)
      .toBeVisible();
  });

  it("[BUG] KB-10427 a new gallery row without an uploaded image says 'Please upload an image' and nothing is saved", async () => {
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
  it("[BUG] KB-10410 an empty slug on the create form says that the field is required", async () => {
    renderCreate();
    await createLoaded();

    await saveDraft().click();

    await expect.element(textbox("Slug (de)")).toBeInvalid();
    await expect
      .element(textbox("Slug (de)"), BUG_ASSERT)
      .toHaveAccessibleDescription("This field is a required field");
  });

  it("[BUG] KB-10410 an emptied slug on the update form says that the field is required", async () => {
    renderUpdate();
    await updateLoaded();

    await userEvent.clear(textbox("Slug (en)"));
    await updateButton().click();

    await expect.element(textbox("Slug (en)")).toBeInvalid();
    await expect
      .element(textbox("Slug (en)"), BUG_ASSERT)
      .toHaveAccessibleDescription("This field is a required field");
  });

  it("[BUG] KB-10417 a slug that is taken says 'This value is not unique'", async () => {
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

describe("Locations: latitude and longitude", () => {
  it("[BUG] KB-10412 an empty longitude says that the field is required, like an empty latitude", async () => {
    renderCreate();
    await createLoaded();

    await saveDraft().click();

    await expect
      .element(spin("Latitude"))
      .toHaveAccessibleDescription("This field is a required field");
    await expect.element(spin("Longitude")).toBeInvalid();
    await expect
      .element(spin("Longitude"), BUG_ASSERT)
      .toHaveAccessibleDescription("This field is a required field");
  });

  it("[BUG] KB-10412 a latitude of 0 is accepted", async () => {
    renderCreate();
    await createLoaded();
    await userEvent.fill(spin("Latitude"), "0");
    await userEvent.fill(spin("Longitude"), "13.39");

    await saveDraft().click();

    await expect.element(textbox("Title (de)")).toBeInvalid();
    await expect.element(spin("Latitude"), BUG_ASSERT).not.toBeInvalid();
  });

  it("[BUG] KB-10412 a longitude of 0 is accepted", async () => {
    renderCreate();
    await createLoaded();
    await userEvent.fill(spin("Latitude"), "52.51");
    await userEvent.fill(spin("Longitude"), "0");

    await saveDraft().click();

    await expect.element(textbox("Title (de)")).toBeInvalid();
    await expect.element(spin("Longitude"), BUG_ASSERT).not.toBeInvalid();
  });

  it("[BUG] KB-10413 a latitude out of range says that latitudes lie between -90 and 90", async () => {
    renderCreate();
    await createLoaded();
    await userEvent.fill(spin("Latitude"), "95");
    await userEvent.fill(spin("Longitude"), "13.39");

    await saveDraft().click();

    await expect.element(spin("Latitude")).toBeInvalid();
    await expect
      .element(spin("Latitude"), BUG_ASSERT)
      .toHaveAccessibleDescription(
        "Latitudes are numbers between -90.00 and 90.00"
      );
  });
});

describe("Locations: rich-text limits", () => {
  it("[BUG] KB-10414 a description over 2000 characters says 'This field must be at most 2000 characters long'", async () => {
    renderCreate();
    await createLoaded();
    await userEvent.fill(textbox("Description (DE)"), longText(2001));

    await saveDraft().click();

    const editor = textbox("Description (DE)");
    await expect.poll(() => messageAt(editor)).not.toBe("");
    await expect
      .poll(() => messageAt(editor), BUG_ASSERT)
      .toBe("This field must be at most 2000 characters long");
  });

  it("[BUG] KB-10424 an offers text as long as the counter allows is accepted", async () => {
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

  it("[BUG] KB-10424 an accessibility text as long as the counter allows is accepted", async () => {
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

describe("Locations: gallery image alt text and credits", () => {
  it("[BUG] KB-10420 the gallery alt text and credits with the required star are the fields that show the required message", async () => {
    renderUpdate(
      locationFixture({
        images: [
          locationImage(302, {
            alt: { de: "", en: "" },
            credits: { de: "", en: "" },
          }),
        ],
      })
    );
    await updateLoaded();
    // index 0: the hero image, index 1: the gallery image
    const fields = [
      page.getByRole("textbox", { name: "Alternative text (de)" }).nth(1),
      page.getByRole("textbox", { name: "Alternative text (en)" }).nth(1),
      page.getByRole("textbox", { name: "Copyright information (de)" }).nth(1),
      page.getByRole("textbox", { name: "Copyright information (en)" }).nth(1),
    ];
    const stars = fields.map((f) => hasStar(f));
    expect(stars.some(Boolean)).toBe(true);

    await updateButton().click();

    await expect.poll(() => fields.some((f) => messageAt(f) !== "")).toBe(true);
    await expect
      .poll(() => fields.map((f) => messageAt(f) !== ""), BUG_ASSERT)
      .toEqual(stars);
  });
});

describe("Locations: hero image alt text and credits", () => {
  it("[BUG] KB-10420 the hero image alt text and credits with the required star are the fields that show the required message", async () => {
    renderUpdate(
      locationFixture({
        heroImage: locationImage(301, {
          alt: { de: "", en: "" },
          credits: { de: "", en: "" },
          cropPosition: 0,
        }),
      })
    );
    await updateLoaded();
    // index 0: the hero image
    const fields = [
      page.getByRole("textbox", { name: "Alternative text (de)" }).nth(0),
      page.getByRole("textbox", { name: "Alternative text (en)" }).nth(0),
      page.getByRole("textbox", { name: "Copyright information (de)" }).nth(0),
      page.getByRole("textbox", { name: "Copyright information (en)" }).nth(0),
    ];
    const stars = fields.map((f) => hasStar(f));
    expect(stars.some(Boolean)).toBe(true);

    await updateButton().click();

    await expect.poll(() => fields.some((f) => messageAt(f) !== "")).toBe(true);
    await expect
      .poll(() => fields.map((f) => messageAt(f) !== ""), BUG_ASSERT)
      .toEqual(stars);
  });
});

describe("Locations: CSV import", () => {
  it("[BUG] KB-10429 the starred 'CSV File' field of a location import without a file shows a message on save (or carries no star)", async () => {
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
              title: v.data.title,
              log: [],
              errors: [],
              mapping: [],
              status: v.data.status,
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
  it("[BUG] KB-13601 emptying the English meta description sends an empty English text, so the stored one is cleared", async () => {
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
