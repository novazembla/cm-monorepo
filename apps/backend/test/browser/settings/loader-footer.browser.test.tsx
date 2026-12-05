/**
 * SettingsLoader (the app-wide settings and modules query), a failed settings load, and the footer.
 *
 * Targets:
 * - apps/backend/src/components/app/SettingsLoader.tsx › SettingsLoader
 * - apps/backend/src/config/settings.ts › getSettingsDefaultSettings
 * - apps/backend/src/components/app/Footer.tsx › Footer, apps/backend/src/hooks/useSettings.ts › useSettings
 *
 * A failed load is rendered as in App.tsx: `SettingsLoader` next to the app's route table (support/routes.tsx),
 * on the Locations Update screen inside LayoutFull. The Redux store is persisted in the browser, so the
 * "last known" settings are the ones the render preloads.
 */
import { describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { SettingsLoader } from "~/components/app/SettingsLoader";
import { Footer } from "~/components/app/Footer";
import type { GqlHandler } from "../../support/apollo";
import { renderWithProviders } from "../../support/render";
import { renderAppRoutes } from "../../support/routes";
import {
  SETTINGS_VALUES,
  defaultModules,
  locationHandlers,
  locationUpdateRoute,
  moduleRows,
  settingsFixture,
  settingsQueryHandler,
  settingsState,
} from "../../support/data";
import { BUG_ASSERT } from "../events/fixtures";

const CONTACT_INFO = SETTINGS_VALUES.contactInfo as string;
const mapBuilt = () => !!document.querySelector(".leaflet-container");
/** Alerts in the rendered layout (not in Chakra's toast portal, which keeps toasts of earlier tests). */
const alertsIn = (container: HTMLElement) =>
  container.querySelectorAll('[role="alert"]').length;

describe("SettingsLoader", () => {
  it("fills the store with {key, value} per setting, defaults for missing keys, and the modules keyed by key AG-ST5", async () => {
    const modules = moduleRows().map((m) =>
      m.key === "tour" ? { ...m, withTaxonomies: null } : m
    );
    const r = renderWithProviders(<SettingsLoader />, {
      user: "administrator",
      handlers: {
        settings: settingsQueryHandler({
          settings: settingsFixture({
            contactInfo: undefined,
            centerOfGravity: undefined,
          }),
          modules,
        }),
      },
    });

    await expect
      .poll(() => Object.keys(r.store.getState().settings.settings).length)
      .toBeGreaterThan(0);
    const expected = Object.fromEntries(
      Object.entries({
        ...SETTINGS_VALUES,
        contactInfo: "",
        centerOfGravity: { lat: 52.518415, lng: 13.407183 },
        // never stored in the fixture: the definition's default
        eventPlaceTermId: "",
      }).map(([key, value]) => [key, { key, value }])
    );
    expect(r.store.getState().settings.settings).toEqual(expected);

    await expect
      .poll(() => Object.keys(r.store.getState().modules.modules).length)
      .toBe(Object.keys(defaultModules).length);
    expect(r.store.getState().modules.modules).toEqual({
      ...defaultModules,
      tour: { ...defaultModules.tour, withTaxonomies: false },
    });
    expect(r.apollo.callsOf("settings")).toHaveLength(1);
  });
});

describe("a failed settings load", () => {
  const renderWithFailedLoad = (
    settings: GqlHandler,
    config?: { mapStyleUrl: string }
  ) =>
    renderAppRoutes({
      ...locationUpdateRoute(),
      user: "administrator",
      handlers: { ...locationHandlers(), settings },
      settings: settingsState({ ...SETTINGS_VALUES }),
      ...(config ? { config } : {}),
      besides: <SettingsLoader />,
    });

  const screenRendered = async (r: ReturnType<typeof renderWithFailedLoad>) => {
    await expect
      .element(page.getByRole("textbox", { name: "Title (de)" }))
      .toHaveValue("Haus am See");
    await expect
      .poll(() => r.apollo.callsOf("settings").length)
      .toBeGreaterThan(0);
  };

  it("does not crash: the footer keeps the last known contact info and the Locations map renders AG-ST6", async () => {
    const r = renderWithFailedLoad({
      errors: [{ message: "settings could not be loaded" }],
    });
    await screenRendered(r);

    await expect
      .element(page.getByText("Kulturamt Mitte", { exact: false }))
      .toBeVisible();
    await expect
      .element(page.getByRole("link", { name: "info@test.local" }))
      .toHaveAttribute("href", "mailto:info@test.local");
    await expect.poll(mapBuilt).toBe(true);
    expect(r.store.getState().settings.settings.contactInfo).toEqual({
      key: "contactInfo",
      value: CONTACT_INFO,
    });
  });

  it("a settings load answered with errors shows an error alert in the layout AG-ST6", async () => {
    const r = renderWithFailedLoad(
      { errors: [{ message: "settings could not be loaded" }] },
      { mapStyleUrl: "" }
    );
    await screenRendered(r);

    await expect
      .poll(() => alertsIn(r.container), BUG_ASSERT)
      .toBeGreaterThan(0);
  });

  it("a settings load that fails with a network error shows an error alert in the layout AG-ST6", async () => {
    const r = renderWithFailedLoad(
      () => Promise.reject(new Error("Failed to fetch")),
      { mapStyleUrl: "" }
    );
    await screenRendered(r);

    await expect
      .poll(() => alertsIn(r.container), BUG_ASSERT)
      .toBeGreaterThan(0);
  });
});

describe("Footer", () => {
  it("renders the contact info HTML AG-ST10", async () => {
    const r = renderWithProviders(<Footer />, {
      settings: settingsState({ contactInfo: CONTACT_INFO }),
    });

    await expect
      .element(page.getByRole("link", { name: "info@test.local" }))
      .toHaveAttribute("href", "mailto:info@test.local");
    expect(r.container.textContent).toBe("Kulturamt Mitte, info@test.local");
  });

  it("renders nothing for an empty paragraph AG-ST10", async () => {
    const r = renderWithProviders(<Footer />, {
      settings: settingsState({ contactInfo: "<p></p>" }),
    });

    expect(r.container.innerHTML).toBe("");
  });
});
