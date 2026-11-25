/**
 * Field error messages of the Events screens: Create and Update (modules/Events/Create.tsx,
 * Update.tsx + forms/ModuleForm.tsx, forms/ModuleEventValidationSchema.ts) and the CSV import
 * screen (ImportUpdate.tsx + forms/ModuleImportUpdateForm.tsx).
 *
 * The event form renders the German fields only (`activeLanguages={["de"]}`).
 */
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { DataImportStatus } from "@culturemap/core";
import { EventsCreate } from "~/modules/Events/Create";
import { EventsUpdate } from "~/modules/Events/Update";
import { EventsImportUpdate } from "~/modules/Events/ImportUpdate";
import { mockWindowFetch, renderWithProviders } from "../../support/render";
import type { GqlHandler } from "../../support/apollo";
import { locationImage } from "../../support/data";
import {
  eventFixture,
  eventTypeTaxonomy,
  updateQueryResult,
  updateRoute,
} from "../events/fixtures";
import {
  BUG_ASSERT,
  button,
  hasStar,
  longText,
  messageAt,
  taxonomyField,
  textbox,
} from "./helpers";

const WRITE_ERROR =
  "Something went wrong and the needed information could not be processed. Please try again later";

const renderCreate = (
  o: { required?: boolean; eventCreate?: GqlHandler } = {}
) =>
  renderWithProviders(<EventsCreate />, {
    route: "/events/create",
    path: "/events/create",
    user: "editor",
    // Create's taxonomy query is also named `event`
    handlers: {
      event: {
        data: {
          moduleTaxonomies: [eventTypeTaxonomy({ isRequired: !!o.required })],
        },
      },
      eventCreate: o.eventCreate ?? { data: { eventCreate: { id: 77 } } },
    },
  });

const renderUpdate = (
  o: {
    event?: Record<string, unknown>;
    required?: boolean;
    eventUpdate?: GqlHandler;
  } = {}
) => {
  // saving a published event fires cache-warming fetches; keep them off the network
  mockWindowFetch();
  return renderWithProviders(<EventsUpdate />, {
    ...updateRoute(),
    user: "editor",
    handlers: {
      event: updateQueryResult(o.event ?? eventFixture(), [
        eventTypeTaxonomy({ isRequired: !!o.required }),
      ]),
      eventUpdate:
        o.eventUpdate ?? ((v) => ({ data: { eventUpdate: { id: v.id } } })),
    },
  });
};

const createLoaded = () =>
  expect.element(page.getByRole("checkbox", { name: "Concert" })).toBeVisible();
const updateLoaded = () =>
  expect.element(textbox("Title (de)")).toHaveValue("Jazzabend");

const fillRequired = async () => {
  await createLoaded();
  await userEvent.fill(textbox("Title (de)"), "Neues Konzert");
  await userEvent.fill(textbox("Slug (de)"), "neues-konzert");
  await userEvent.click(textbox("Description (DE)"));
  await userEvent.keyboard("Ein Abend");
  await expect
    .element(textbox("Description (DE)"))
    .toMatchTextContent("Ein Abend");
};

describe("Events: required taxonomy", () => {
  it("[BUG] KB-10409 a required taxonomy without a choice on the create form says 'Please select at least one item'", async () => {
    renderCreate({ required: true });
    await createLoaded();

    await button("Save draft").click();

    await expect.element(textbox("Title (de)")).toBeInvalid();
    await expect
      .poll(() => messageAt(page.getByRole("checkbox", { name: "Concert" })))
      .not.toBe("");
    await expect
      .element(
        taxonomyField("Event type").getByText(
          "Please select at least one item"
        ),
        BUG_ASSERT
      )
      .toBeVisible();
  });

  it("[BUG] KB-10409 a required taxonomy without a choice on the update form says 'Please select at least one item'", async () => {
    const r = renderUpdate({
      event: eventFixture({ terms: [] }),
      required: true,
    });
    await updateLoaded();

    await button("Update").click();

    await expect
      .poll(() => messageAt(page.getByRole("checkbox", { name: "Concert" })))
      .not.toBe("");
    expect(r.apollo.callsOf("eventUpdate")).toHaveLength(0);
    await expect
      .element(
        taxonomyField("Event type").getByText(
          "Please select at least one item"
        ),
        BUG_ASSERT
      )
      .toBeVisible();
  });
});

describe("Events: description and slug", () => {
  it("[BUG] KB-10414 an event description over 2000 characters says 'This field must be at most 2000 characters long'", async () => {
    renderCreate();
    await createLoaded();
    await userEvent.fill(textbox("Description (DE)"), longText(2001));

    await button("Save draft").click();

    await expect
      .poll(() => messageAt(textbox("Description (DE)")))
      .not.toBe("");
    await expect
      .poll(() => messageAt(textbox("Description (DE)")), BUG_ASSERT)
      .toBe("This field must be at most 2000 characters long");
  });

  it("[BUG] KB-10421 an event slug with spaces and capitals says 'You can only use A-Z, -, and numbers', as on the other content forms", async () => {
    const r = renderCreate();
    await fillRequired();
    await userEvent.fill(textbox("Slug (de)"), "Mein Konzert");

    await button("Save draft").click();

    // either the form stops with a message or it sends eventCreate; wait for one of them
    await expect
      .poll(
        () =>
          r.apollo.callsOf("eventCreate").length > 0 ||
          messageAt(textbox("Slug (de)")) !== ""
      )
      .toBe(true);
    expect(
      r.apollo.callsOf("eventCreate").map((c) => c.variables.data.slug)
    ).toEqual([]);
    await expect
      .element(textbox("Slug (de)"), BUG_ASSERT)
      .toHaveAccessibleDescription("You can only use A-Z, -, and numbers");
  });
});

describe("Events: the generated English slug", () => {
  it("when the generated English slug is taken, the create form shows a message", async () => {
    const r = renderCreate({
      eventCreate: { errors: [{ message: "Slug is not unique in [en]" }] },
    });
    await fillRequired();

    await button("Save draft").click();
    await expect.poll(() => r.apollo.callsOf("eventCreate").length).toBe(1);
    expect(r.history.location.pathname).toBe("/events/create");

    await expect
      .poll(
        () =>
          messageAt(textbox("Slug (de)")) !== "" ||
          page.getByText(WRITE_ERROR).all().length > 0,
        BUG_ASSERT
      )
      .toBe(true);
  });

  it("when the stored English slug is taken, the update form shows a message", async () => {
    const r = renderUpdate({
      eventUpdate: { errors: [{ message: "Slug is not unique in [en]" }] },
    });
    await updateLoaded();

    await button("Update").click();
    await expect.poll(() => r.apollo.callsOf("eventUpdate").length).toBe(1);

    await expect
      .poll(
        () =>
          messageAt(textbox("Slug (de)")) !== "" ||
          page.getByText(WRITE_ERROR).all().length > 0,
        BUG_ASSERT
      )
      .toBe(true);
  });
});

describe("Events: hero image", () => {
  it("an event whose hero image has alt text and credits in German and English is saved (control for the German-only case)", async () => {
    const r = renderUpdate({
      event: eventFixture({
        heroImage: locationImage(301, {
          alt: { de: "Bild", en: "Image" },
          credits: { de: "Foto", en: "Photo" },
          cropPosition: 0,
        }),
      }),
    });
    await updateLoaded();
    await expect
      .element(page.getByRole("textbox", { name: "Alternative text (de)" }))
      .toHaveValue("Bild");

    await button("Update").click();

    await expect.poll(() => r.apollo.callsOf("eventUpdate").length).toBe(1);
  });

  it("[BUG] KB-10423 an event whose hero image has German alt text and credits only can be saved (or names the missing field)", async () => {
    const r = renderUpdate({
      event: eventFixture({
        heroImage: locationImage(301, {
          alt: { de: "Bild", en: "" },
          credits: { de: "Foto", en: "" },
          cropPosition: 0,
        }),
      }),
    });
    await updateLoaded();
    await expect
      .element(page.getByRole("textbox", { name: "Alternative text (de)" }))
      .toHaveValue("Bild");

    await button("Update").click();

    // a save, or a message at a field the form renders
    await expect
      .poll(
        () =>
          r.apollo.callsOf("eventUpdate").length > 0 ||
          [...document.querySelectorAll('[aria-invalid="true"]')].some(
            (el) => messageAt({ element: () => el }) !== ""
          ),
        BUG_ASSERT
      )
      .toBe(true);
  });
});

describe("Events: CSV import", () => {
  const importRead = {
    data: {
      dataImportRead: {
        id: 7,
        title: "CSV Mai",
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
  };

  it("[BUG] KB-10429 the starred 'CSV File' field of an import without a file shows a message on save (or carries no star)", async () => {
    const r = renderWithProviders(<EventsImportUpdate />, {
      route: "/events/import/7",
      path: "/events/import/:id",
      user: "editor",
      handlers: {
        dataImportRead: importRead,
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
    await expect.element(textbox("Title")).toHaveValue("CSV Mai");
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
