// fallow-ignore-file duplicate-export -- hasStar reads the star of a field in the content forms; the other helpers file has a different lookup for the other forms
/**
 * Small shared pieces for the field error message tests of the content forms (events, locations,
 * tours and tour stops). Not a test file: the browser project collects only *.browser.test.tsx.
 * Fixtures and Apollo handlers live in ../../support/data.ts and ../events/fixtures.ts.
 */
import { page } from "vitest/browser";

export { BUG_ASSERT } from "../events/fixtures";
export { button, textbox } from "../pages/helpers";

/** Render option that makes LocationPicker return early (no Leaflet/maplibre map). */
export const NO_MAP = { mapStyleUrl: "" };

export const spin = (name: "Latitude" | "Longitude") =>
  page.getByRole("spinbutton", { name });

/** The form control (Chakra FormControl, `role="group"`) that holds the element of `locator`. */
export const fieldOf = (locator: { element(): Element }) =>
  page.elementLocator(
    locator.element().closest('[role="group"]') as HTMLElement
  );

/** The checkbox group of a taxonomy: the form control around the fieldset named `name`. */
export const taxonomyField = (name: string) =>
  page.elementLocator(
    page
      .getByRole("group", { name, exact: true })
      .element()
      .parentElement?.closest('[role="group"]') as HTMLElement
  );

/**
 * True when the label of the form control around `locator` carries the required star: the label's
 * text ends in "*" (the marker is a child of the label, hidden from assistive technology).
 */
export const hasStar = (locator: { element(): Element }) => {
  const group = locator.element().closest('[role="group"]');
  const label = group?.querySelector("label");
  return !!label && /\*\s*$/.test(label.textContent ?? "");
};

/**
 * The text of the message shown at `locator` ("" when none). It returns any accessible description of
 * the field, not only an error: callers use it only on fields without helper text or a
 * placeholder-style description. A native field points to its message through `aria-describedby`.
 * The rich-text editors do not carry that link (their `role="textbox"` is a contenteditable the form
 * control cannot reach), so for them the message is the live-region text in the field's form control.
 * A "no message" assertion is only as strong as these two paths; `tours.browser.test.tsx` guards both.
 */
export const messageAt = (locator: { element(): Element }) => {
  const el = locator.element();
  const ids = (el.getAttribute("aria-describedby") ?? "")
    .split(/\s+/)
    .filter(Boolean);
  const described = ids
    .map((id) => document.getElementById(id)?.textContent ?? "")
    .join(" ")
    .trim();
  if (described !== "" || ids.length > 0) return described;
  const live = [
    ...(el.closest('[role="group"]')?.querySelectorAll("[aria-live]") ?? []),
  ];
  return live
    .map((n) => n.textContent ?? "")
    .join(" ")
    .trim();
};

/** A text of `n` characters (no spaces, so the editors do not collapse anything). */
export const longText = (n: number) => "x".repeat(n);
