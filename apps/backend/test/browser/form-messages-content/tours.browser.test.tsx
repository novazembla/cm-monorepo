/**
 * Field error messages of the Tours screens: Create, Update (modules/Tours/Create.tsx, Update.tsx
 * + forms/TourForm.tsx) and the tour stop screens (CreateTourStop.tsx, UpdateTourStop.tsx +
 * forms/TourStopForm.tsx); rules in forms/ValidationSchemas.ts.
 *
 * The rules for intro and description follow `defaultLanguage` of `~/config` (English in the test
 * env); the tests read it instead of assuming a language.
 */
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { ToursCreate } from "~/modules/Tours/Create";
import { ToursUpdate } from "~/modules/Tours/Update";
import { CreateTourStop } from "~/modules/Tours/CreateTourStop";
import { UpdateTourStop } from "~/modules/Tours/UpdateTourStop";
import { defaultLanguage } from "~/config";
import { mockWindowFetch, renderWithProviders } from "../../support/render";
import type { GqlHandlers } from "../../support/apollo";
import {
  TOUR_CREATE_ROUTE,
  locationImage,
  tourHandlers,
  tourStopCreateRoute,
  tourStopFixture,
  tourStopUpdateRoute,
  tourUpdateRoute,
  tourWithoutStopsFixture,
} from "../../support/data";
import {
  BUG_ASSERT,
  button,
  hasStar,
  longText,
  messageAt,
  textbox,
} from "./helpers";

const LANG = defaultLanguage.toUpperCase();

const renderCreate = (extra: GqlHandlers = {}) =>
  renderWithProviders(<ToursCreate />, {
    ...TOUR_CREATE_ROUTE,
    user: "editor",
    handlers: { ...tourHandlers(), ...extra },
  });

const renderUpdate = () => {
  // saving a published tour fires cache-warming fetches; keep them off the network
  mockWindowFetch();
  // a tour without stops: the path editor has nothing to draw
  return renderWithProviders(<ToursUpdate />, {
    ...tourUpdateRoute(32),
    user: "editor",
    handlers: tourHandlers({ tour: tourWithoutStopsFixture() }),
  });
};

const renderCreateStop = () =>
  renderWithProviders(<CreateTourStop />, {
    ...tourStopCreateRoute(),
    user: "editor",
    handlers: tourHandlers(),
  });

const renderUpdateStop = (tourStop: Record<string, unknown>) =>
  renderWithProviders(<UpdateTourStop />, {
    ...tourStopUpdateRoute(),
    user: "editor",
    handlers: tourHandlers({ tourStop }),
  });

const RICH_TEXT = [
  ["Intro (DE)", "Anriss"],
  ["Intro (EN)", "Teaser"],
  ["Description (DE)", "Beschreibung"],
  ["Description (EN)", "Description"],
] as const;

const fillTour = async (skip: string[] = []) => {
  await userEvent.fill(textbox("Title (de)"), "Neue Tour");
  await userEvent.fill(textbox("Title (en)"), "New tour");
  await userEvent.fill(textbox("Slug (de)"), "neue-tour");
  await userEvent.fill(textbox("Slug (en)"), "new-tour");
  await userEvent.fill(textbox("Order number"), "4");
  for (const [name, text] of RICH_TEXT)
    if (!skip.includes(name)) await userEvent.type(textbox(name), text);
};

/*
 * Guard for the helpers: `messageAt` reads a field's error message through the input's
 * `aria-describedby`, and `hasStar` finds the required star as a trailing "*" in the label. If a
 * Chakra upgrade stops linking the message to the input or moves the star out of the label, every
 * "no message" or "no star" assertion in this folder would pass without any fix and the bugs would
 * look fixed (the editor case covers the live-region fallback). This test fails first in that case: update the helpers before trusting the other
 * results.
 */
describe("Form markup the message helpers rely on", () => {
  it("a required error is linked to its input and shown as its description, the star is a marker in the label, and an editor's message is found", async () => {
    renderCreate();
    await expect.element(textbox("Title (de)")).toBeVisible();

    await button("Save").click();

    await expect.element(textbox("Title (de)")).toBeInvalid();
    await expect
      .element(textbox("Title (de)"))
      .toHaveAccessibleDescription("This field is a required field");
    expect(messageAt(textbox("Title (de)"))).toBe(
      "This field is a required field"
    );
    expect(hasStar(textbox("Title (de)"))).toBe(true);

    // a rich-text editor carries no aria-describedby: its message is found through the live region of its form control
    await userEvent.fill(textbox("Intro (DE)"), longText(201));
    await button("Save").click();
    await expect.poll(() => messageAt(textbox("Intro (DE)"))).not.toBe("");
  });
});

describe("Tours: slugs", () => {
  it("[BUG] KB-10410 an empty slug on the tour create form says that the field is required", async () => {
    renderCreate();
    await expect.element(textbox("Title (de)")).toBeVisible();

    await button("Save").click();

    await expect.element(textbox("Slug (en)")).toBeInvalid();
    await expect
      .element(textbox("Slug (en)"), BUG_ASSERT)
      .toHaveAccessibleDescription("This field is a required field");
  });

  it("[BUG] KB-10410 an emptied slug on the tour update form says that the field is required", async () => {
    renderUpdate();
    await expect.element(textbox("Slug (de)")).toHaveValue("leere-tour");

    await userEvent.clear(textbox("Slug (de)"));
    await button("Update").click();

    await expect.element(textbox("Slug (de)")).toBeInvalid();
    await expect
      .element(textbox("Slug (de)"), BUG_ASSERT)
      .toHaveAccessibleDescription("This field is a required field");
  });

  it("[BUG] KB-10417 a tour slug that is taken says 'This value is not unique'", async () => {
    const r = renderCreate({
      tourCreate: () => ({
        errors: [{ message: "Slug is not unique in [en]" }],
      }),
    });
    await fillTour();

    await button("Save").click();
    await expect.poll(() => r.apollo.callsOf("tourCreate").length).toBe(1);

    await expect.element(textbox("Slug (en)")).toBeInvalid();
    await expect
      .element(textbox("Slug (en)"), BUG_ASSERT)
      .toHaveAccessibleDescription("This value is not unique");
  });
});

describe("Tours: order number", () => {
  it("[BUG] KB-10411 an empty order number says that the field is required", async () => {
    renderCreate();
    await expect.element(textbox("Title (de)")).toBeVisible();

    await button("Save").click();

    await expect.element(textbox("Order number")).toBeInvalid();
    await expect
      .element(textbox("Order number"), BUG_ASSERT)
      .toHaveAccessibleDescription("This field is a required field");
  });

  it("[BUG] KB-10411 an order number that is not a number does not show yup's type name", async () => {
    renderCreate();
    await expect.element(textbox("Title (de)")).toBeVisible();
    await userEvent.fill(textbox("Order number"), "abc");

    await button("Save").click();

    await expect.element(textbox("Order number")).toBeInvalid();
    await expect.poll(() => messageAt(textbox("Order number"))).not.toBe("");
    await expect
      .poll(() => messageAt(textbox("Order number")), BUG_ASSERT)
      .not.toMatch(/of the type/);
  });
});

describe("Tours: intro and description", () => {
  it("[BUG] KB-10414 a tour intro over 200 characters says 'This field must be at most 200 characters long'", async () => {
    renderCreate();
    await expect.element(textbox("Title (de)")).toBeVisible();
    await userEvent.fill(textbox("Intro (DE)"), longText(201));

    await button("Save").click();

    await expect.poll(() => messageAt(textbox("Intro (DE)"))).not.toBe("");
    await expect
      .poll(() => messageAt(textbox("Intro (DE)")), BUG_ASSERT)
      .toBe("This field must be at most 200 characters long");
  });

  it("[BUG] KB-10414 a tour stop intro over 200 characters says 'This field must be at most 200 characters long'", async () => {
    renderCreateStop();
    await expect.element(textbox("Title (de)")).toBeVisible();
    await userEvent.fill(textbox(`Intro (${LANG})`), longText(201));

    await button("Save").click();

    await expect.poll(() => messageAt(textbox(`Intro (${LANG})`))).not.toBe("");
    await expect
      .poll(() => messageAt(textbox(`Intro (${LANG})`)), BUG_ASSERT)
      .toBe("This field must be at most 200 characters long");
  });

  it("[BUG] KB-10420 on the tour create form the intro and description fields with the required star are the ones that show the required message", async () => {
    renderCreate();
    await expect.element(textbox("Title (de)")).toBeVisible();
    const fields = RICH_TEXT.map(([name]) => textbox(name));
    const stars = fields.map((f) => hasStar(f));
    expect(stars.some(Boolean)).toBe(true);

    await button("Save").click();

    await expect.poll(() => fields.some((f) => messageAt(f) !== "")).toBe(true);
    await expect
      .poll(() => fields.map((f) => messageAt(f) !== ""), BUG_ASSERT)
      .toEqual(stars);
  });

  it("[BUG] KB-10420 on the tour stop create form the intro and description fields with the required star are the ones that show the required message", async () => {
    renderCreateStop();
    await expect.element(textbox("Title (de)")).toBeVisible();
    const fields = RICH_TEXT.map(([name]) => textbox(name));
    const stars = fields.map((f) => hasStar(f));
    expect(stars.some(Boolean)).toBe(true);

    await button("Save").click();

    await expect.poll(() => fields.some((f) => messageAt(f) !== "")).toBe(true);
    await expect
      .poll(() => fields.map((f) => messageAt(f) !== ""), BUG_ASSERT)
      .toEqual(stars);
  });

  it("[BUG] KB-10428 a required description that holds only a space says that the field is required and nothing is sent", async () => {
    const r = renderCreate();
    await expect.element(textbox("Title (de)")).toBeVisible();
    const name = `Description (${LANG})`;
    await fillTour([name]);
    await userEvent.type(textbox(name), " ");

    await button("Save").click();

    // either the form stops with a message or it sends tourCreate; wait for one of them
    await expect
      .poll(
        () =>
          r.apollo.callsOf("tourCreate").length > 0 ||
          messageAt(textbox(name)) !== ""
      )
      .toBe(true);
    expect(
      r.apollo.callsOf("tourCreate").map((c) => c.variables.data.description)
    ).toEqual([]);
    await expect
      .poll(() => messageAt(textbox(name)), BUG_ASSERT)
      .toBe("This field is a required field");
  });
});

describe("Tour stops: location and gallery images", () => {
  it("[BUG] KB-10409 a tour stop without a location says 'Please choose a location'", async () => {
    renderCreateStop();
    await expect.element(textbox("Title (de)")).toBeVisible();

    await button("Save").click();

    const location = page.getByRole("combobox", {
      name: "Location",
      exact: true,
    });
    await expect.poll(() => messageAt(location)).not.toBe("");
    await expect
      .poll(() => messageAt(location), BUG_ASSERT)
      .toBe("Please choose a location");
  });

  it("[BUG] KB-10425 a starred, empty gallery alt text or credit on a tour stop blocks the save with a message", async () => {
    const r = renderUpdateStop(
      tourStopFixture({
        images: [
          locationImage(322, {
            alt: { de: "", en: "" },
            credits: { de: "", en: "" },
          }),
        ],
      })
    );
    await expect.element(textbox("Title (de)")).toHaveValue("Halt 1");
    // index 0: the hero image, index 1: the gallery image
    const fields = [
      page.getByRole("textbox", { name: "Alternative text (de)" }).nth(1),
      page.getByRole("textbox", { name: "Alternative text (en)" }).nth(1),
      page.getByRole("textbox", { name: "Copyright information (de)" }).nth(1),
      page.getByRole("textbox", { name: "Copyright information (en)" }).nth(1),
    ];
    await expect.element(fields[0]).toBeVisible();
    const stars = fields.map((f) => hasStar(f));

    await button("Update").click();

    // either the form stops with a message or it sends the save; wait for one of them
    await expect
      .poll(
        () =>
          r.apollo.callsOf("tourStopUpdate").length > 0 ||
          fields.some((f) => messageAt(f) !== "")
      )
      .toBe(true);
    expect(fields.map((f) => messageAt(f) !== "")).toEqual(stars);
  });
});
