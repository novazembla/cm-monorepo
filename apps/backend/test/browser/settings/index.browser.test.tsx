/**
 * The Settings overview: what it shows from the stored settings.
 *
 * Targets:
 * - apps/backend/src/modules/Settings/Index.tsx › Index, › Setting
 * - apps/backend/src/components/ui/MultiLangHtml.tsx › MultiLangHtml
 * - apps/backend/src/components/ui/MapLocation.tsx › MapLocation (the coordinates; `config: { mapStyleUrl: "" }`
 *   keeps it from building a map)
 * - apps/backend/src/components/ui/MappedTaxonomies.tsx › MappedTaxonomies
 *
 * The default `settingsFixture()` leaves the `accessibility` mapping unmapped.
 */
import { describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { SettingsIndex } from "~/modules/Settings/Index";
import { renderWithProviders } from "../../support/render";
import {
  SETTINGS_INDEX_ROUTE,
  settingsFixture,
  settingsHandlers,
} from "../../support/data";
import { BUG_ASSERT } from "../events/fixtures";

const NO_MAP = { mapStyleUrl: "" };

const renderIndex = (
  overrides: Record<string, unknown> = {},
  language: "en" | "de" = "en"
) =>
  renderWithProviders(<SettingsIndex />, {
    ...SETTINGS_INDEX_ROUTE,
    user: "administrator",
    language,
    handlers: settingsHandlers({ settings: settingsFixture(overrides) }),
    config: NO_MAP,
  });

/** The value (`dd`) of the setting whose label (`dt`) is exactly `label`. */
const settingValue = (label: string) => {
  const dt = [...document.querySelectorAll("dt")].find(
    (el) => el.textContent === label
  );
  return dt?.nextElementSibling as HTMLElement | null | undefined;
};
const settingValueLocator = (label: string) =>
  page.elementLocator(settingValue(label) as HTMLElement);

/** The value cell of a mapped-taxonomy row whose bold label is exactly `label`. */
const mappedTaxonomy = (label: string) => {
  const b = [...document.querySelectorAll("b")].find(
    (el) => el.textContent === label
  );
  return b?.parentElement?.parentElement?.lastElementChild?.textContent;
};

const overviewLoaded = async () => {
  await expect
    .element(
      page.getByText(
        "Contact email address (receives location suggestion notifications)"
      )
    )
    .toBeVisible();
  await expect
    .poll(() => mappedTaxonomy("Type of Institution"))
    .toBe("Type of institution");
};

describe("Settings overview", () => {
  it("shows the contact email, the contact info HTML, the English intro, lat/lng to 8 decimals and the mapped taxonomy names AG-ST7", async () => {
    const r = renderIndex({
      centerOfGravity: { lat: 52.5, lng: 13.123456789 },
    });
    await overviewLoaded();

    expect(
      settingValue(
        "Contact email address (receives location suggestion notifications)"
      )?.textContent
    ).toBe("info@test.local");

    const contactInfo = settingValueLocator(
      "Contact information at bottom of admin tool"
    );
    await expect
      .element(contactInfo)
      .toHaveTextContent("Kulturamt Mitte, info@test.local");
    await expect
      .element(contactInfo.getByRole("link", { name: "info@test.local" }))
      .toHaveAttribute("href", "mailto:info@test.local");

    await expect
      .element(settingValueLocator("Location suggestion page: Intro"))
      .toHaveTextContent("Suggest a location.");

    const centre = settingValueLocator("Center of map (geo referencing)");
    await expect
      .element(centre.getByText("52.50000000", { exact: true }))
      .toBeVisible();
    await expect
      .element(centre.getByText("13.12345679", { exact: true }))
      .toBeVisible();

    expect(mappedTaxonomy("Type of Institution")).toBe("Type of institution");
    expect(mappedTaxonomy("Type of Organisation")).toBe("Type of organisation");
    expect(mappedTaxonomy("Target Audience")).toBe("Audience");
    expect(mappedTaxonomy("Event type")).toBe("Event type");
    expect(r.apollo.callsOf("settings")[0]?.variables).toEqual({
      scope: "settings",
    });
  });

  it("in the German UI an intro that exists only in the default language (English here) shows that text AG-ST8", async () => {
    renderIndex(
      { suggestionsIntroEvent: { en: "<p>Suggest an event.</p>" } },
      "de"
    );
    const label = "Veranstaltungsvorschlagseite: Einleitung";
    await expect.poll(() => settingValue(label)).toBeTruthy();

    await expect
      .element(settingValueLocator(label))
      .toHaveTextContent("Suggest an event.");
  });

  it("an unmapped taxonomy shows 'Empty! Please update the settings', not 'Trans. not found' AG-ST9", async () => {
    renderIndex();
    await overviewLoaded();
    await expect
      .poll(() => mappedTaxonomy("Accessibility Information Type"))
      .toBeDefined();

    await expect
      .poll(() => mappedTaxonomy("Accessibility Information Type"), BUG_ASSERT)
      .toBe("Empty! Please update the settings");
  });
});

describe("Settings overview: the term for event locations", () => {
  const renderWithTerm = (eventPlaceTermId: unknown) =>
    renderWithProviders(<SettingsIndex />, {
      ...SETTINGS_INDEX_ROUTE,
      user: "administrator",
      handlers: {
        ...settingsHandlers({
          settings: settingsFixture({ eventPlaceTermId }),
        }),
        term: (vars) => ({
          data: {
            term: {
              id: vars.id,
              name: { de: "Veranstaltungsort", en: "Event location" },
            },
          },
        }),
      },
      config: NO_MAP,
    });

  it("shows the name of the stored term", async () => {
    const r = renderWithTerm("1001");
    await overviewLoaded();

    await expect
      .poll(() => settingValue("Term for event locations")?.textContent)
      .toBe("Event location");
    expect(r.apollo.lastCall("term")?.variables).toEqual({ id: 1001 });
  });

  it("shows No term, and asks for no term, when none is stored", async () => {
    const r = renderWithTerm(undefined);
    await overviewLoaded();

    await expect
      .poll(() => settingValue("Term for event locations")?.textContent)
      .toBe("No term");
    expect(r.apollo.callsOf("term")).toHaveLength(0);
  });
});
