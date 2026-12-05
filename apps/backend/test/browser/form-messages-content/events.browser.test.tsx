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
import { EventsImportUpdate } from "~/modules/Events/ImportUpdate";
import { renderWithProviders } from "../../support/render";
import { locationImage } from "../../support/data";
import { eventFixture } from "../events/fixtures";
import {
  eventCreateLoaded as createLoaded,
  eventUpdateLoaded as updateLoaded,
  renderEventCreate as renderCreate,
  renderEventUpdate as renderUpdate,
} from "./screens";
import { BUG_ASSERT, button, hasStar, messageAt, textbox } from "./helpers";
import { sentVariables } from "../../support/sent";

const WRITE_ERROR =
  "Something went wrong and the needed information could not be processed. Please try again later";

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

  it("an event whose hero image has German alt text and credits only can be saved (or names the missing field)", async () => {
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

  it("the starred 'CSV File' field of an import without a file shows a message on save (or carries no star)", async () => {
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
