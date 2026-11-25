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
import { Update as SettingsUpdate } from "~/modules/Settings/Update";
import { Update as DashBoard } from "~/modules/DashBoard/DashBoard";
import { renderWithProviders } from "../../support/render";
import {
  BUG_ASSERT,
  REQUIRED,
  fieldOf,
  hasStar,
  labelHasStar,
  textbox,
} from "./helpers";

const never = () => new Promise<never>(() => undefined);
const submit = () =>
  page.elementLocator(
    document.querySelector('form button[type="submit"]') as HTMLElement
  );
const spin = (name: "Latitude" | "Longitude") =>
  page.getByRole("spinbutton", { name });

const setting = (id: number, key: string, json: unknown) => ({
  id,
  key,
  value: { json },
  createdAt: "2030-01-01T00:00:00.000Z",
  updatedAt: "2030-01-01T00:00:00.000Z",
});

const TAX_MAPPING = {
  typeOfInstitution: "1",
  typeOfOrganisation: "1",
  targetAudience: "1",
  eventType: "1",
  accessibility: "1",
};

const renderSettings = (taxMapping: Record<string, string> = TAX_MAPPING) =>
  renderWithProviders(<SettingsUpdate />, {
    route: "/settings/update",
    path: "/settings/update",
    user: "administrator",
    config: { mapStyleUrl: "" },
    handlers: {
      settings: {
        data: {
          settings: [
            setting(1, "contactEmail", "info@test.local"),
            setting(2, "centerOfGravity", { lat: 52.5, lng: 13.4 }),
            setting(3, "taxMapping", taxMapping),
          ],
          modules: [],
        },
      },
      taxonomies: {
        data: {
          taxonomies: {
            taxonomies: [
              {
                id: 1,
                name: { de: "Sparte", en: "Genre" },
                slug: { de: "sparte", en: "genre" },
                hasIcons: false,
                hasReducedVisibility: false,
                hasColor: false,
                isRequired: false,
                collectPrimaryTerm: false,
                termCount: 0,
              },
            ],
            totalCount: 1,
          },
        },
      },
      settingsUpdate: never,
    },
  });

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

const contactEmail = () =>
  textbox("Contact email address (receives location suggestion notifications)");

// what each taxonomy select shows: the chosen option, or its placeholder while nothing is chosen
const shownTexts = () =>
  taxonomySelects()
    .all()
    .map((box) => box.element().textContent ?? "");

describe("Settings: mapped taxonomies", () => {
  it("[BUG] KB-15803 a mapped taxonomy without a saved choice shows 'Please choose a taxonomy', not the library's 'Select...'", async () => {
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

  it("[BUG] KB-15804 a mapped taxonomy that shows the required message also shows a visible required star", async () => {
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

  it("[BUG] KB-10451 a contact email that is not an email address shows 'This field must be a valid email address' and is not saved", async () => {
    const r = renderSettings();
    await expect.element(contactEmail()).toHaveValue("info@test.local");

    await userEvent.fill(contactEmail(), "not an email");
    await submit().click();

    await expect
      .element(contactEmail(), BUG_ASSERT)
      .toHaveAccessibleDescription("This field must be a valid email address");
    expect(r.apollo.callsOf("settingsUpdate")).toHaveLength(0);
  });

  it("[BUG] KB-10452 the required map centre latitude and longitude carry the required star", async () => {
    renderSettings();
    await expect.element(spin("Latitude")).toBeVisible();

    await expect.element(spin("Latitude"), BUG_ASSERT).toBeRequired();
    await expect.element(spin("Longitude"), BUG_ASSERT).toBeRequired();
  });

  it("[BUG] KB-10453 an emptied latitude shows the required message, not a raw type name", async () => {
    const r = renderSettings();
    await expect.element(spin("Latitude")).toBeVisible();

    await userEvent.clear(spin("Latitude"));
    await submit().click();

    await expect.element(spin("Latitude")).toBeInvalid();
    await expect
      .element(spin("Latitude"), BUG_ASSERT)
      .toHaveAccessibleDescription(REQUIRED);
    expect(r.apollo.callsOf("settingsUpdate")).toHaveLength(0);
  });
});

const renderDashBoard = () =>
  renderWithProviders(<DashBoard />, {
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
            setting(12, "highlights", [
              { type: "event", id: 12, item: { id: 12, label: "Jazzabend" } },
            ]),
          ],
          modules: [],
        },
      },
      settingsUpdate: never,
    },
  });

describe("DashBoard", () => {
  it("[BUG] KB-10454 the starred Mission Statement Page, left empty, gets a required message and the homepage is not saved", async () => {
    const r = renderDashBoard();
    await expect.element(page.getByText("Jazzabend")).toBeVisible();
    expect(labelHasStar("Mission Statement Page")).toBe(true);
    const missionStatementPage = page.elementLocator(
      document
        .getElementById("missionStatementPage")
        ?.closest('[role="group"]') as HTMLElement
    );

    await submit().click();

    await expect
      .element(missionStatementPage.getByText(REQUIRED), BUG_ASSERT)
      .toBeVisible();
    expect(r.apollo.callsOf("settingsUpdate")).toHaveLength(0);
  });

  it("[BUG] KB-10420 the mission statement fields with the required star are the ones that show the required message", async () => {
    renderWithProviders(<DashBoard />, {
      route: "/",
      path: "/",
      user: "administrator",
      handlers: {
        settings: {
          data: {
            settings: [
              setting(11, "missionStatement", { de: "", en: "" }),
              setting(12, "highlights", [
                { type: "event", id: 12, item: { id: 12, label: "Jazzabend" } },
              ]),
            ],
            modules: [],
          },
        },
        settingsUpdate: never,
      },
    });
    await expect.element(page.getByText("Jazzabend")).toBeVisible();
    const languages = ["de", "en"];
    const fields = languages.map((lang) =>
      textbox(`Mission statement (${lang.toUpperCase()})`)
    );
    const stars = languages.map((lang) => hasStar(`missionStatement_${lang}`));
    expect(stars.some(Boolean)).toBe(true);

    await submit().click();

    const shows = (field: (typeof fields)[number]) =>
      fieldOf(field).getByText(REQUIRED).all().length > 0;
    await expect.poll(() => fields.some(shows)).toBe(true);
    await expect.poll(() => fields.map(shows), BUG_ASSERT).toEqual(stars);
  });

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
