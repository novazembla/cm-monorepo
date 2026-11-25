/**
 * The length limit of the rich-text fields: a text over the limit says how many characters the
 * field allows, on every form that has such a field. One row per field.
 */
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { defaultLanguage } from "~/config/internationalization";
import {
  eventCreateLoaded,
  locationCreateLoaded,
  renderEventCreate,
  renderLocationCreate,
  renderTourCreate,
  renderTourStopCreate,
} from "./screens";
import { renderDashBoard } from "../form-messages-other/screens";
import { button, longText, messageAt, textbox } from "./helpers";

const LANG = defaultLanguage.toUpperCase();

type Row = {
  title: string;
  render: () => unknown;
  ready: () => Promise<void>;
  editor: string;
  length: number;
  submit: () => ReturnType<typeof button>;
  expected: string;
};

const titleVisible = () => expect.element(textbox("Title (de)")).toBeVisible();
const saveDraft = () => page.getByRole("button", { name: "Save draft" });
const homepageSave = () =>
  page.elementLocator(
    document.querySelector('form button[type="submit"]') as HTMLElement
  );

const ROWS: Row[] = [
  {
    title:
      "Events Create: an event description over 2000 characters says 'This field must be at most 2000 characters long'",
    render: () => renderEventCreate(),
    ready: eventCreateLoaded,
    editor: "Description (DE)",
    length: 2001,
    submit: () => button("Save draft"),
    expected: "This field must be at most 2000 characters long",
  },
  {
    title:
      "Locations Create: a description over 2000 characters says 'This field must be at most 2000 characters long'",
    render: () => renderLocationCreate(),
    ready: locationCreateLoaded,
    editor: "Description (DE)",
    length: 2001,
    submit: saveDraft,
    expected: "This field must be at most 2000 characters long",
  },
  {
    title:
      "Tours Create: a tour intro over 200 characters says 'This field must be at most 200 characters long'",
    render: () => renderTourCreate(),
    ready: titleVisible,
    editor: "Intro (DE)",
    length: 201,
    submit: () => button("Save"),
    expected: "This field must be at most 200 characters long",
  },
  {
    title:
      "Tour stop Create: a tour stop intro over 200 characters says 'This field must be at most 200 characters long'",
    render: () => renderTourStopCreate(),
    ready: titleVisible,
    editor: `Intro (${LANG})`,
    length: 201,
    submit: () => button("Save"),
    expected: "This field must be at most 200 characters long",
  },
  {
    title:
      "Locations Create: an offers text over 750 characters says 'This field must be at most 750 characters long'",
    render: () => renderLocationCreate(),
    ready: locationCreateLoaded,
    editor: "Offers (DE)",
    length: 751,
    submit: saveDraft,
    expected: "This field must be at most 750 characters long",
  },
  {
    title:
      "Locations Create: an accessibility text over 750 characters says 'This field must be at most 750 characters long'",
    render: () => renderLocationCreate(),
    ready: locationCreateLoaded,
    editor: "Accessibility Information (DE)",
    length: 751,
    submit: saveDraft,
    expected: "This field must be at most 750 characters long",
  },
  {
    title:
      "DashBoard: a mission statement over 250 characters says 'This field must be at most 250 characters long'",
    render: () => renderDashBoard(),
    ready: () => expect.element(page.getByText("Jazzabend")).toBeVisible(),
    editor: `Mission statement (${LANG})`,
    length: 251,
    submit: homepageSave,
    expected: "This field must be at most 250 characters long",
  },
];

describe("rich-text limit", () => {
  it.each(ROWS)("$title", async (row) => {
    row.render();
    await row.ready();
    await userEvent.fill(textbox(row.editor), longText(row.length));

    await row.submit().click();

    await expect.poll(() => messageAt(textbox(row.editor))).not.toBe("");
    await expect.poll(() => messageAt(textbox(row.editor))).toBe(row.expected);
  });
});
