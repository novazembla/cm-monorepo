/**
 * The required star comes from the form's rule: a field carries the star exactly when its rule
 * requires it, and an empty starred field is refused with a message at that field. One row per
 * field; each row renders its screen, checks the star, submits and checks the message and that
 * nothing was saved.
 */
import { describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { defaultLanguage } from "~/config/internationalization";
import { eventFixture } from "../events/fixtures";
import {
  locationFixture,
  locationImage,
  tourStopFixture,
  tourWithoutStopsFixture,
} from "../../support/data";
import {
  eventUpdateLoaded,
  locationUpdateLoaded,
  renderEventUpdate,
  renderLocationUpdate,
  renderTourStopUpdate,
  renderTourUpdate,
} from "../form-messages-content/screens";
import {
  hasStar as editorHasStar,
  messageAt,
} from "../form-messages-content/helpers";
import {
  byId,
  fillPageCreate,
  pageFixture,
  renderDashBoard,
  renderPageCreate,
  renderPageUpdate,
  renderSignup,
  renderTermUpdate,
  submit,
} from "./screens";
import {
  REQUIRED,
  button,
  fieldOf,
  hasStar,
  labelHasStar,
  textbox,
} from "./helpers";

const LANG = defaultLanguage.toUpperCase();

type Result = { apollo: { callsOf(name: string): unknown[] } };

type Row = {
  title: string;
  render: () => Result;
  /** waits for the screen, puts it into the state of the row and checks the star */
  prepare: () => Promise<void>;
  /** a row without a submit checks the star only */
  submit?: () => ReturnType<typeof button>;
  /** runs after the submit */
  assert?: (r: Result) => Promise<void>;
};

const OWNER_REQUIRED = "Please choose an owner";

/** The owner select left empty: starred, refused with a message, nothing saved. */
const ownerRow = (
  screen: string,
  render: () => Result,
  ready: () => Promise<void>,
  submitButton: () => ReturnType<typeof button>,
  mutation: string
): Row => ({
  title: `${screen} Update: the starred owner select, left empty, gets a required message and nothing is saved`,
  render,
  prepare: async () => {
    await ready();
    expect(editorHasStar(byId("ownerId"))).toBe(true);
  },
  submit: submitButton,
  assert: async (r) => {
    await expect.poll(() => messageAt(byId("ownerId"))).toBe(OWNER_REQUIRED);
    expect(r.apollo.callsOf(mutation)).toHaveLength(0);
  },
});

const ROWS: Row[] = [
  {
    title:
      "Tour stop Update: a starred, empty gallery alt text or credit on a tour stop blocks the save with a message",
    render: () =>
      renderTourStopUpdate(
        tourStopFixture({
          images: [
            locationImage(322, {
              alt: { de: "", en: "" },
              credits: { de: "", en: "" },
            }),
          ],
        })
      ),
    prepare: async () => {
      await expect.element(textbox("Title (de)")).toHaveValue("Halt 1");
      await expect
        .element(
          page.getByRole("textbox", { name: "Alternative text (de)" }).nth(1)
        )
        .toBeVisible();
      // the gallery alt text and credit of the default language carry the star
      for (const name of ["Alternative text", "Copyright information"])
        expect(
          editorHasStar(
            page
              .getByRole("textbox", { name: `${name} (${LANG.toLowerCase()})` })
              .nth(1)
          )
        ).toBe(true);
    },
    submit: () => button("Update"),
    assert: async (r) => {
      const fields = ["Alternative text", "Copyright information"].map((name) =>
        page
          .getByRole("textbox", { name: `${name} (${LANG.toLowerCase()})` })
          .nth(1)
      );
      await expect
        .poll(() => fields.every((f) => messageAt(f) !== ""))
        .toBe(true);
      expect(r.apollo.callsOf("tourStopUpdate")).toHaveLength(0);
    },
  },
  {
    title:
      "Pages Create: an empty Intro, which carries the required star, gets a required message and the page is not saved",
    render: () => renderPageCreate(),
    prepare: async () => {
      await fillPageCreate(["Intro (DE)", "Intro (EN)"]);
      expect(labelHasStar(`Intro (${LANG.toLowerCase()}`)).toBe(true);
      // the other language has no star
      expect(labelHasStar(`Intro (${LANG === "EN" ? "de" : "en"}`)).toBe(false);
    },
    submit: () => button("Save draft"),
    assert: async (r) => {
      await expect
        .element(fieldOf(textbox(`Intro (${LANG})`)).getByText(REQUIRED))
        .toBeVisible();
      expect(r.apollo.callsOf("pageCreate")).toHaveLength(0);
    },
  },
  {
    title:
      "DashBoard: the starred Mission Statement Page, left empty, gets a required message and the homepage is not saved",
    render: () => renderDashBoard({ missionStatementPage: null }),
    prepare: async () => {
      await expect.element(page.getByText("Jazzabend")).toBeVisible();
      expect(labelHasStar("Mission Statement Page")).toBe(true);
    },
    submit: () => submit(),
    assert: async (r) => {
      const missionStatementPage = page.elementLocator(
        document
          .getElementById("missionStatementPage")
          ?.closest('[role="group"]') as HTMLElement
      );
      await expect
        .element(missionStatementPage.getByText(REQUIRED))
        .toBeVisible();
      expect(r.apollo.callsOf("settingsUpdate")).toHaveLength(0);
    },
  },
  {
    title:
      "Signup: the terms switch, without which the form cannot be sent, carries the required star",
    render: () => renderSignup(),
    prepare: async () => {
      await expect
        .element(page.getByText("I do accept the terms and conditions"))
        .toBeVisible();
      await expect
        .element(
          page.getByRole("checkbox", {
            name: "I do accept the terms and conditions",
          })
        )
        .toBeRequired();
      // the label shows the star
      expect(labelHasStar("I do accept the terms and conditions")).toBe(true);
    },
  },
  {
    title:
      "Term Update: the icon key of a taxonomy with icons carries the required star",
    render: () => renderTermUpdate({}, { hasIcons: true }),
    prepare: async () => {
      await expect.element(textbox("Icon key")).toHaveValue("icon-music");
      await expect.element(textbox("Icon key")).toBeRequired();
      expect(hasStar("iconKey")).toBe(true);
    },
  },
  {
    title:
      "Term Update: the colour of a taxonomy with colours carries the required star",
    render: () => renderTermUpdate({}, { hasColor: true }),
    prepare: async () => {
      await expect.element(textbox("Color (light)")).toHaveValue("#aa5566");
      await expect.element(textbox("Color (light)")).toBeRequired();
      expect(hasStar("color")).toBe(true);
    },
  },
  ownerRow(
    "Events",
    () => renderEventUpdate({ event: eventFixture({ ownerId: null }) }),
    eventUpdateLoaded,
    () => button("Update"),
    "eventUpdate"
  ),
  ownerRow(
    "Locations",
    () => renderLocationUpdate(locationFixture({ ownerId: null })),
    locationUpdateLoaded,
    () => page.getByRole("button", { name: "Update", exact: true }),
    "locationUpdate"
  ),
  ownerRow(
    "Tours",
    () => renderTourUpdate(tourWithoutStopsFixture({ ownerId: null })),
    () => expect.element(textbox("Slug (de)")).toHaveValue("leere-tour"),
    () => button("Update"),
    "tourUpdate"
  ),
  ownerRow(
    "Pages",
    () => renderPageUpdate(pageFixture({ ownerId: null })),
    () => expect.element(textbox("Slug (en)")).toHaveValue("imprint"),
    () => button("Update"),
    "pageUpdate"
  ),
];

describe("required star from the schema", () => {
  it.each(ROWS)("$title", async (row) => {
    const r = row.render();
    await row.prepare();

    if (!row.submit) return;
    await row.submit().click();

    await row.assert?.(r);
  });
});
