/**
 * Field error messages of the Tours screens: Create, Update (modules/Tours/Create.tsx, Update.tsx
 * + forms/TourForm.tsx) and the tour stop screens (CreateTourStop.tsx, UpdateTourStop.tsx +
 * forms/TourStopForm.tsx); rules in forms/ValidationSchemas.ts.
 *
 * The rules for intro and description follow `defaultLanguage` of `~/config` (English in the test
 * env); the tests read it instead of assuming a language.
 */
import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { defaultLanguage } from "~/config/internationalization";
import { renderTourCreate as renderCreate, renderTourUpdate } from "./screens";
import {
  BUG_ASSERT,
  button,
  hasStar,
  longText,
  messageAt,
  textbox,
} from "./helpers";

const LANG = defaultLanguage.toUpperCase();
const _renderUpdate = () => renderTourUpdate();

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
  it("a tour slug that is taken says 'This value is not unique'", async () => {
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

describe("Tours: intro and description", () => {
  it("a required description that holds only a space says that the field is required and nothing is sent", async () => {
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
