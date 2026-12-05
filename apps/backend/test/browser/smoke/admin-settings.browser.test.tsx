/**
 * Round `admin` WP0b smoke: the settings and homepage fixtures and handlers of support/data.ts.
 * - Settings Index and Update render from `settingsHandlers()`; `SettingsLoader` fills the store from the
 *   same `settings` handler (its query has no variables).
 * - A Settings save resolves once the unmapped taxonomy is chosen: `settingsUpdate` is recorded with its
 *   variables and the "saved" toast appears.
 * - The DashBoard renders from `homepageHandlers()` (the `settings` handler answers `scope: "homepage"`), its
 *   item search is answered by the variable-branching `events` handler, and a save resolves.
 */
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { SettingsIndex } from "~/modules/Settings/Index";
import { SettingsUpdate } from "~/modules/Settings/Update";
import { DashBoard } from "~/modules/DashBoard/DashBoard";
import { SettingsLoader } from "~/components/app/SettingsLoader";
import { renderWithProviders } from "../../support/render";
import {
  HOMEPAGE_ROUTE,
  SETTINGS_INDEX_ROUTE,
  SETTINGS_UPDATE_ROUTE,
  homepageHandlers,
  settingsHandlers,
} from "../../support/data";
import { savedToasts, savedToastsAddedSince } from "../events/fixtures";
import { asRecorded } from "../../support/sent";

const NO_MAP = { mapStyleUrl: "" };
const textbox = (name: string) =>
  page.getByRole("textbox", { name, exact: true });
const leaveGuardArmed = () => typeof window.onbeforeunload === "function";

describe("admin smoke: Settings", () => {
  it("the Settings overview renders the stored settings", async () => {
    const r = renderWithProviders(<SettingsIndex />, {
      ...SETTINGS_INDEX_ROUTE,
      user: "administrator",
      handlers: settingsHandlers(),
      config: NO_MAP,
    });

    await expect
      .element(page.getByText("info@test.local").first())
      .toBeVisible();
    await expect.element(page.getByText("Suggest a location.")).toBeVisible();
    await expect.element(page.getByText("52.51234567")).toBeVisible();
    await expect.element(page.getByText("Type of institution")).toBeVisible();
    expect(r.apollo.callsOf("settings")[0]?.variables).toEqual({
      scope: "settings",
    });
  });

  it("the Settings form loads the stored values and a save resolves after the unmapped taxonomy is chosen", async () => {
    const r = renderWithProviders(<SettingsUpdate />, {
      ...SETTINGS_UPDATE_ROUTE,
      user: "administrator",
      handlers: settingsHandlers(),
      config: NO_MAP,
    });
    await expect
      .element(
        textbox(
          "Contact email address (receives location suggestion notifications)"
        )
      )
      .toHaveValue("info@test.local");
    await expect
      .element(page.getByRole("spinbutton", { name: "Latitude" }))
      .toHaveValue("52.51234567");
    const taxonomySelects = page.getByRole("combobox", { name: "Taxonomies" });
    await expect.poll(() => taxonomySelects.all().length).toBe(5);

    // the unmapped key is required: an unchanged save is refused
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect
      .element(page.getByText("This field is a required field").first())
      .toBeVisible();
    expect(r.apollo.callsOf("settingsUpdate")).toHaveLength(0);

    await taxonomySelects.nth(4).click();
    await page
      .getByRole("option", { name: "Accessibility", exact: true })
      .click();
    const before = savedToasts();
    await page.getByRole("button", { name: "Save", exact: true }).click();

    await expect.poll(() => r.apollo.callsOf("settingsUpdate").length).toBe(1);
    const sent = asRecorded(r.apollo.lastCall("settingsUpdate"))?.variables
      .data as {
      key: string;
      scope: string;
      value: unknown;
    }[];
    expect(sent.map((s) => s.key)).toContain("contactEmail");
    expect(sent.find((s) => s.key === "contactEmail")).toEqual({
      key: "contactEmail",
      scope: "settings",
      value: "info@test.local",
    });
    expect(sent.find((s) => s.key === "taxMapping")?.value).toMatchObject({
      accessibility: "13",
      typeOfInstitution: "10",
    });
    await expect.poll(savedToastsAddedSince(before)).toBeGreaterThan(0);
    await expect.poll(leaveGuardArmed).toBe(false);
  });

  it("SettingsLoader fills the store from the settings handler", async () => {
    const r = renderWithProviders(<SettingsLoader />, {
      user: "administrator",
      handlers: settingsHandlers(),
    });

    await expect
      .poll(() => r.store.getState().settings.settings.contactEmail)
      .toEqual({ key: "contactEmail", value: "info@test.local" });
    expect(r.apollo.callsOf("settings")[0]?.variables).toEqual({});
    expect(r.store.getState().modules.modules.location).toEqual({
      id: 1,
      key: "location",
      name: { de: "Kartenpunkte", en: "Locations" },
      withTaxonomies: true,
    });
  });
});

describe("admin smoke: DashBoard", () => {
  it("the homepage form renders the stored homepage, searches items by variables and a save resolves", async () => {
    const r = renderWithProviders(<DashBoard />, {
      ...HOMEPAGE_ROUTE,
      user: "administrator",
      handlers: homepageHandlers(),
    });
    await expect.element(page.getByText("Jazz night")).toBeVisible();
    await expect.element(page.getByText("House by the lake")).toBeVisible();
    await expect.element(page.getByText("Walk Mitte")).toBeVisible();
    await expect.element(page.getByText("Imprint")).toBeVisible();
    expect(r.apollo.callsOf("settings")[0]?.variables).toEqual({
      scope: "homepage",
    });

    // a new row (type Event) searches with the events query
    await page.getByRole("button", { name: "Add highlight" }).click();
    await userEvent.type(
      page.getByRole("combobox", { name: "Search item" }).nth(3),
      "park"
    );
    // the search is debounced per pause in typing: under load a prefix ("par") may be sent first
    await expect
      .poll(() => r.apollo.lastCall("events")?.variables)
      .toEqual({
        where: { fullText: { contains: "park", mode: "insensitive" } },
      });
    await expect
      .element(page.getByRole("option", { name: "Reading in the park" }))
      .toBeVisible();
    await page.getByRole("option", { name: "Reading in the park" }).click();

    const before = savedToasts();
    await page.getByRole("button", { name: "Save", exact: true }).click();

    await expect.poll(() => r.apollo.callsOf("settingsUpdate").length).toBe(1);
    const sent = asRecorded(r.apollo.lastCall("settingsUpdate"))?.variables
      .data as {
      key: string;
      value: unknown;
    }[];
    expect(sent.map((s) => s.key)).toEqual([
      "missionStatement",
      "metaDesc",
      "missionStatementPage",
      "highlights",
    ]);
    expect(
      (sent[3].value as { type: unknown; id: unknown }[]).map((h) => [
        h.type,
        h.id,
      ])
    ).toEqual([
      ["event", 12],
      ["location", 21],
      ["tour", 31],
      ["event", 13],
    ]);
    await expect.poll(savedToastsAddedSince(before)).toBeGreaterThan(0);
  });
});
