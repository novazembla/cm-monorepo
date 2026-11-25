/**
 * One default language for star and rule: the fields that carry the required star are the fields
 * that show the required message. One row per form with default-language fields.
 */
import { describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import {
  locationImage,
  locationFixture,
  tourStopFixture,
  tourWithoutStopsFixture,
} from "../../support/data";
import {
  locationUpdateLoaded,
  renderLocationUpdate,
  renderTourCreate,
  renderTourStopCreate,
  renderTourStopUpdate,
  renderTourUpdate,
} from "./screens";
import { renderDashBoard } from "../form-messages-other/screens";
import { button, hasStar, messageAt, textbox } from "./helpers";

type Locator = ReturnType<typeof textbox>;

type Row = {
  title: string;
  render: () => unknown;
  ready: () => Promise<void>;
  fields: () => Locator[];
  submit: () => ReturnType<typeof button>;
};

const RICH_TEXT = [
  "Intro (DE)",
  "Intro (EN)",
  "Description (DE)",
  "Description (EN)",
];
const imageFields = (index: number) => [
  page.getByRole("textbox", { name: "Alternative text (de)" }).nth(index),
  page.getByRole("textbox", { name: "Alternative text (en)" }).nth(index),
  page.getByRole("textbox", { name: "Copyright information (de)" }).nth(index),
  page.getByRole("textbox", { name: "Copyright information (en)" }).nth(index),
];
const emptyImage = (id: number) =>
  locationImage(id, {
    alt: { de: "", en: "" },
    credits: { de: "", en: "" },
    cropPosition: 0,
  });
const titleVisible = () => expect.element(textbox("Title (de)")).toBeVisible();
const updateButton = () =>
  page.getByRole("button", { name: "Update", exact: true });

const ROWS: Row[] = [
  {
    title:
      "Tours Create: on the tour create form the intro and description fields with the required star are the ones that show the required message",
    render: () => renderTourCreate(),
    ready: titleVisible,
    fields: () => RICH_TEXT.map((name) => textbox(name)),
    submit: () => button("Save"),
  },
  {
    title:
      "Tour stop Create: on the tour stop create form the intro and description fields with the required star are the ones that show the required message",
    render: () => renderTourStopCreate(),
    ready: titleVisible,
    fields: () => RICH_TEXT.map((name) => textbox(name)),
    submit: () => button("Save"),
  },
  {
    title:
      "Locations Update: the gallery alt text and credits with the required star are the fields that show the required message",
    render: () =>
      renderLocationUpdate(
        locationFixture({
          images: [
            locationImage(302, {
              alt: { de: "", en: "" },
              credits: { de: "", en: "" },
            }),
          ],
        })
      ),
    ready: locationUpdateLoaded,
    // index 0: the hero image, index 1: the gallery image
    fields: () => imageFields(1),
    submit: updateButton,
  },
  {
    title:
      "Locations Update: the hero image alt text and credits with the required star are the fields that show the required message",
    render: () =>
      renderLocationUpdate(locationFixture({ heroImage: emptyImage(301) })),
    ready: locationUpdateLoaded,
    fields: () => imageFields(0),
    submit: updateButton,
  },
  {
    title:
      "DashBoard: the mission statement fields with the required star are the ones that show the required message",
    render: () => renderDashBoard({ missionStatement: { de: "", en: "" } }),
    ready: () => expect.element(page.getByText("Jazzabend")).toBeVisible(),
    fields: () =>
      ["DE", "EN"].map((lang) => textbox(`Mission statement (${lang})`)),
    submit: () =>
      page.elementLocator(
        document.querySelector('form button[type="submit"]') as HTMLElement
      ),
  },
  {
    title:
      "Tours Update: the hero image alt text and credits with the required star are the fields that show the required message",
    render: () =>
      renderTourUpdate(tourWithoutStopsFixture({ heroImage: emptyImage(311) })),
    ready: () => expect.element(textbox("Slug (de)")).toHaveValue("leere-tour"),
    fields: () => imageFields(0),
    submit: () => button("Update"),
  },
  {
    title:
      "Tour stop Update: the hero image alt text and credits with the required star are the fields that show the required message",
    render: () =>
      renderTourStopUpdate(
        tourStopFixture({ heroImage: emptyImage(321), images: [] })
      ),
    ready: () => expect.element(textbox("Title (de)")).toHaveValue("Halt 1"),
    fields: () => imageFields(0),
    submit: () => button("Update"),
  },
];

describe("default language", () => {
  it.each(ROWS)("$title", async (row) => {
    row.render();
    await row.ready();
    const fields = row.fields();
    const stars = fields.map((f) => hasStar(f));
    expect(stars.some(Boolean)).toBe(true);

    await row.submit().click();

    await expect.poll(() => fields.some((f) => messageAt(f) !== "")).toBe(true);
    await expect
      .poll(() => fields.map((f) => messageAt(f) !== ""))
      .toEqual(stars);
  });
});
