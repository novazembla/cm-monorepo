/**
 * Field error messages of the Settings form (modules/Settings/Update.tsx, forms/UpdateForm.tsx,
 * config/settings.ts › settingFields) and the DashBoard (homepage) form
 * (modules/DashBoard/DashBoard.tsx, forms/validationSchema.ts).
 *
 * The Settings form renders the map centre with LocationPicker; `config: { mapStyleUrl: "" }`
 * keeps it from building a map (as in the Locations tests), so lat/lng come from the number
 * inputs. `settingsUpdate` never answers, so a save that is sent although it should not be keeps
 * the form on the screen; each test checks the recorded calls.
 */
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import {
  activeLanguages,
  defaultLanguage,
} from "~/config/internationalization";
import { DashBoard } from "~/modules/DashBoard/DashBoard";
import { renderWithProviders } from "../../support/render";
import {
  never,
  renderDashBoard,
  renderSettings,
  setting,
  submit,
} from "./screens";
import { spin } from "../form-messages-content/helpers";
import { BUG_ASSERT, REQUIRED, labelHasStar, textbox } from "./helpers";

const taxonomySelects = () =>
  page.getByRole("combobox", { name: "Taxonomies" });

/** True when `el` and its ancestors up to `stop` are all wider than a 1px clip box (the box of visually hidden content). */
const isSeen = (el: Element, stop: Element) => {
  for (
    let node: Element | null = el;
    node && node !== stop;
    node = node.parentElement
  ) {
    if (node.getBoundingClientRect().width <= 1) return false;
  }
  return true;
};

// the default language comes from the config (the browser project sets it to "en", the app's default is "de")
const DEFAULT_LANG = defaultLanguage as string;
const OTHER_LANG = activeLanguages.find((l) => l !== DEFAULT_LANG) as string;
const metaDescLabel = (lang: string) =>
  `Suggestion pages: SEO meta description. (${lang})`;
const metaDesc = (lang: string) =>
  page.getByRole("textbox", {
    name: new RegExp(
      `^Suggestion pages: SEO meta description\\. \\(${lang}\\)`,
      "i"
    ),
  });

const contactEmail = () =>
  textbox("Contact email address (receives location suggestion notifications)");

// what each taxonomy select shows: the chosen option, or its placeholder while nothing is chosen
const shownTexts = () =>
  taxonomySelects()
    .all()
    .map((box) => box.element().textContent ?? "");

describe("Settings: mapped taxonomies", () => {
  it("a mapped taxonomy without a saved choice shows 'Please choose a taxonomy', not the library's 'Select...'", async () => {
    renderSettings({ targetAudience: "", eventType: "", accessibility: "" });
    await expect.poll(() => taxonomySelects().all().length).toBe(5);

    await expect
      .poll(
        () => shownTexts().filter((text) => text === "Select...").length,
        BUG_ASSERT
      )
      .toBe(0);
    await expect
      .poll(
        () =>
          shownTexts().filter((text) => text === "Please choose a taxonomy")
            .length,
        BUG_ASSERT
      )
      .toBe(5);
  });

  it("a mapped taxonomy that shows the required message also shows a visible required star", async () => {
    const empty = {
      typeOfInstitution: "",
      typeOfOrganisation: "",
      targetAudience: "",
      eventType: "",
      accessibility: "",
    };
    const r = renderSettings(empty);
    await expect.poll(() => taxonomySelects().all().length).toBe(5);

    await submit().click();

    await expect.poll(() => r.apollo.callsOf("settingsUpdate")).toHaveLength(0);
    // the row: the nearest ancestor of the select that also holds the row's visible name (bold text)
    const rows = taxonomySelects()
      .all()
      .map((box) => {
        let node = box.element().parentElement;
        while (node && !node.querySelector("b")) node = node.parentElement;
        return node as Element;
      });
    await expect
      .poll(() => rows.every((row) => row.textContent?.includes(REQUIRED)))
      .toBe(true);
    const seen = () =>
      rows.map((row) => {
        const star = [...row.querySelectorAll("*")].find(
          (n) => n.textContent?.trim() === "*" && n.children.length === 0
        );
        return !!star && star.checkVisibility() && isSeen(star, row);
      });
    await expect.poll(seen, BUG_ASSERT).toEqual(rows.map(() => true));
  });
});

describe("Settings", () => {
  it("an unchanged settings form is sent (control)", async () => {
    const r = renderSettings();
    await expect.element(contactEmail()).toHaveValue("info@test.local");
    await expect.element(spin("Latitude")).toBeVisible();

    await submit().click();

    await expect.poll(() => r.apollo.callsOf("settingsUpdate").length).toBe(1);
  });

  it("a contact email that is not an email address shows 'This field must be a valid email address' and is not saved", async () => {
    const r = renderSettings();
    await expect.element(contactEmail()).toHaveValue("info@test.local");

    await userEvent.fill(contactEmail(), "not an email");
    await submit().click();

    await expect
      .element(contactEmail(), BUG_ASSERT)
      .toHaveAccessibleDescription("This field must be a valid email address");
    expect(r.apollo.callsOf("settingsUpdate")).toHaveLength(0);
  });

  it("a Settings field with the required star is refused with a message when it is empty", async () => {
    const r = renderSettings();
    await expect.element(contactEmail()).toHaveValue("info@test.local");
    expect(labelHasStar("Contact email address")).toBe(true);

    await userEvent.clear(contactEmail());
    await submit().click();

    await expect.element(contactEmail()).toHaveAccessibleDescription(REQUIRED);
    expect(r.apollo.callsOf("settingsUpdate")).toHaveLength(0);
  });

  it("a multilingual setting is required in the default language only", async () => {
    const r = renderSettings();
    await expect.element(contactEmail()).toHaveValue("info@test.local");
    expect(labelHasStar(metaDescLabel(DEFAULT_LANG))).toBe(true);
    expect(labelHasStar(metaDescLabel(OTHER_LANG))).toBe(false);

    await userEvent.clear(metaDesc(OTHER_LANG));
    await submit().click();
    await expect.poll(() => r.apollo.callsOf("settingsUpdate").length).toBe(1);
  });

  it("a multilingual setting that is empty in the default language is refused with a message", async () => {
    const r = renderSettings();
    await expect.element(contactEmail()).toHaveValue("info@test.local");

    await userEvent.clear(metaDesc(DEFAULT_LANG));
    await submit().click();

    await expect
      .element(metaDesc(DEFAULT_LANG))
      .toHaveAccessibleDescription(REQUIRED);
    expect(r.apollo.callsOf("settingsUpdate")).toHaveLength(0);
  });

  it("the required map centre latitude and longitude carry the required star", async () => {
    renderSettings();
    await expect.element(spin("Latitude")).toBeVisible();

    await expect.element(spin("Latitude"), BUG_ASSERT).toBeRequired();
    await expect.element(spin("Longitude"), BUG_ASSERT).toBeRequired();
  });
});

describe("DashBoard", () => {
  it("a homepage without highlights shows the highlights message and is not saved", async () => {
    const r = renderDashBoard();
    await expect.element(page.getByText("Jazzabend")).toBeVisible();

    await page
      .getByRole("button", { name: /Remove|Delete/ })
      .first()
      .click();
    await submit().click();

    await expect
      .element(page.getByText(/Choosing highlights is mandatory/))
      .toBeVisible();
    expect(r.apollo.callsOf("settingsUpdate")).toHaveLength(0);
  });

  it("a homepage loaded with no highlight rows shows the highlights message and is not saved", async () => {
    const r = renderWithProviders(<DashBoard />, {
      route: "/",
      path: "/",
      user: "administrator",
      handlers: {
        settings: {
          data: {
            settings: [
              setting(11, "missionStatement", {
                de: "<p>Mission</p>",
                en: "<p>Mission</p>",
              }),
              setting(12, "highlights", []),
            ],
            modules: [],
          },
        },
        settingsUpdate: never,
      },
    });
    await expect
      .element(page.getByText(/No highlights configured/))
      .toBeVisible();

    await submit().click();

    await expect
      .element(page.getByText(/Choosing highlights is mandatory/))
      .toBeVisible();
    expect(r.apollo.callsOf("settingsUpdate")).toHaveLength(0);
  });
});
