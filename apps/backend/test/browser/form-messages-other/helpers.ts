/**
 * Small shared pieces for the field error message tests of the public pages, Profile, Users,
 * Pages, Taxonomies, Settings and DashBoard forms (not a test file: the browser project collects
 * only *.browser.test.tsx).
 *
 * A field's error message is Chakra's FormErrorMessage; FormControl links it to the input through
 * `aria-describedby`, so `toHaveAccessibleDescription` reads the message shown at that field.
 * The required star is the marker at the end of the label's text ("*").
 */
import { page, type Locator } from "vitest/browser";

export { BUG_ASSERT } from "../events/fixtures";

export const textbox = (name: string) =>
  page.getByRole("textbox", { name, exact: true });
export const button = (name: string) =>
  page.getByRole("button", { name, exact: true });

export const WRITE_ERROR =
  "Something went wrong and the needed information could not be processed. Please try again later";
export const REQUIRED = "This field is a required field";
export const INVALID_SLUG = "You can only use A-Z, -, and numbers";

/** The form control (Chakra `role="group"`) around the element `locator` points to. */
export const fieldOf = (locator: Locator) =>
  page.elementLocator(
    locator.element().closest('[role="group"]') as HTMLElement
  );

const endsWithStar = (label: Element) => /\*\s*$/.test(label.textContent ?? "");

/** Whether the label `for` the field with this id shows the required star. */
export const hasStar = (id: string) => {
  const label = document.querySelector(`label[for="${id}"]`);
  return !!label && endsWithStar(label);
};

/** Whether the label whose text contains `text` shows the required star (for fields without a `for`). */
export const labelHasStar = (text: string) =>
  [...document.querySelectorAll("label")].some(
    (l) => (l.textContent ?? "").includes(text) && endsWithStar(l)
  );

export const ADMIN_USERS = [
  { id: 1, firstName: "Administrator", lastName: "Test" },
  { id: 2, firstName: "Editor", lastName: "Test" },
  { id: 3, firstName: "Contributor", lastName: "Test" },
];
