/**
 * Small shared pieces for the field error message tests of the content forms (events, locations,
 * tours and tour stops). Not a test file: the browser project collects only *.browser.test.tsx.
 * Fixtures and Apollo handlers live in ../../support/data.ts and ../events/fixtures.ts.
 */
import { page } from "vitest/browser";

export { BUG_ASSERT } from "../events/fixtures";

/** Render option that makes LocationPicker return early (no Leaflet/maplibre map). */
export const NO_MAP = { mapStyleUrl: "" };

export const textbox = (name: string) => page.getByRole("textbox", { name, exact: true });
export const spin = (name: "Latitude" | "Longitude") => page.getByRole("spinbutton", { name });
export const button = (name: string) => page.getByRole("button", { name, exact: true });

/** The form control (Chakra FormControl, `role="group"`) that holds the element of `locator`. */
export const fieldOf = (locator: { element(): Element }) =>
  page.elementLocator(locator.element().closest('[role="group"]') as HTMLElement);

/** The checkbox group of a taxonomy: the form control around the fieldset named `name`. */
export const taxonomyField = (name: string) =>
  page.elementLocator(page.getByRole("group", { name, exact: true }).element().parentElement?.closest('[role="group"]') as HTMLElement);

/**
 * True when the label of the form control around `locator` carries the required star. Chakra's
 * required indicator is the text "*" inside the label (hidden from assistive technology).
 */
export const hasStar = (locator: { element(): Element }) => {
  const group = locator.element().closest('[role="group"]');
  const label = group?.querySelector("label");
  return !!label && /\*\s*$/.test(label.textContent ?? "");
};

/**
 * The text of the error message inside the form control around `locator` ("" when none).
 * Chakra 1 renders the message with the class `chakra-form__error-message` and no role, so the
 * lookup goes by that class (and `hasStar` by the label's "*"). After the Chakra upgrade both must
 * be checked first: a renamed class would make every "no message" assertion pass falsely.
 */
export const messageAt = (locator: { element(): Element }) => {
  const group = locator.element().closest('[role="group"]');
  return group?.querySelector(".chakra-form__error-message")?.textContent ?? "";
};

/** A text of `n` characters (no spaces, so the editors do not collapse anything). */
export const longText = (n: number) => "x".repeat(n);
