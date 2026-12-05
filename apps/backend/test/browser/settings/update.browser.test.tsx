/**
 * Settings Update saves that resolve: what an unchanged and a partly changed save send, the store and footer
 * after a successful save, a save answered with errors, and a map centre at latitude 0.
 *
 * Targets:
 * - apps/backend/src/modules/Settings/Update.tsx › Update (`onSubmit`)
 * - apps/backend/src/config/settings.ts › settingFields (`getUpdateValue`, `centerOfGravity` validation)
 * - apps/backend/src/components/app/Footer.tsx › Footer, apps/backend/src/hooks/useSettings.ts › useSettings
 *
 * Every save uses a fully mapped `taxMapping` (every key is required on save). `config: { mapStyleUrl: "" }`
 * keeps LocationPicker from building a map. The footer is wrapped in a `<footer>` landmark by the test so it can
 * be told apart from the form's contact-info editor, which shows the same text.
 */
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import {
  activeLanguages,
  defaultLanguage,
} from "~/config/internationalization";
import { SettingsUpdate } from "~/modules/Settings/Update";
import { SettingsLoader } from "~/components/app/SettingsLoader";
import { Footer } from "~/components/app/Footer";
import type { GqlHandlers } from "../../support/apollo";
import { renderWithProviders } from "../../support/render";
import {
  SETTINGS_TAX_MAPPING,
  SETTINGS_UPDATE_ROUTE,
  settingsFixture,
  settingsHandlers,
} from "../../support/data";
import {
  BUG_ASSERT,
  savedToasts,
  savedToastsAddedSince,
} from "../events/fixtures";
import { asRecorded } from "../../support/sent";

const NO_MAP = { mapStyleUrl: "" };
const MAPPED = { ...SETTINGS_TAX_MAPPING, accessibility: "13" };

const contactEmail = () =>
  page.getByRole("textbox", {
    name: "Contact email address (receives location suggestion notifications)",
    exact: true,
  });
const latitude = () => page.getByRole("spinbutton", { name: "Latitude" });
const save = () => page.getByRole("button", { name: "Save", exact: true });
const taxonomySelects = () =>
  page.getByRole("combobox", { name: "Taxonomies" });

const renderUpdate = (
  overrides: Record<string, unknown> = {},
  handlers: Record<string, unknown> = {}
) =>
  renderWithProviders(<SettingsUpdate />, {
    ...SETTINGS_UPDATE_ROUTE,
    user: "administrator",
    handlers: {
      ...settingsHandlers({
        settings: settingsFixture({ taxMapping: MAPPED, ...overrides }),
      }),
      ...(handlers as GqlHandlers),
    },
    config: NO_MAP,
  });

const formLoaded = async () => {
  await expect.element(contactEmail()).toHaveValue("info@test.local");
  await expect.poll(() => taxonomySelects().all().length).toBe(5);
};

type SentSetting = { key: string; scope: string; value: unknown };
const sentSettings = (r: ReturnType<typeof renderUpdate>) =>
  asRecorded(r.apollo.lastCall("settingsUpdate"))?.variables
    .data as SentSetting[];

/** What an unchanged save of the fully mapped fixture sends, in the order of the field definitions. */
const UNCHANGED: SentSetting[] = [
  { key: "contactEmail", scope: "settings", value: "info@test.local" },
  {
    key: "contactInfo",
    scope: "settings",
    value:
      '<p>Kulturamt Mitte, <a href="mailto:info@test.local">info@test.local</a></p>',
  },
  {
    key: "suggestionsIntro",
    scope: "settings",
    value: {
      de: "<p>Schlagen Sie einen Ort vor.</p>",
      en: "<p>Suggest a location.</p>",
    },
  },
  {
    key: "suggestionsIntroEvent",
    scope: "settings",
    // saved in the default language; the other active language was left empty
    value: {
      ...Object.fromEntries(activeLanguages.map((lang) => [lang, ""])),
      [defaultLanguage]: "<p>Schlagen Sie eine Veranstaltung vor.</p>",
    },
  },
  {
    key: "suggestionsTandCInfo",
    scope: "settings",
    value: {
      de: "<p>Ich stimme den Bedingungen zu.</p>",
      en: "<p>I accept the terms.</p>",
    },
  },
  {
    key: "suggestionsMetaDesc",
    scope: "settings",
    value: {
      de: "Orte und Veranstaltungen vorschlagen",
      en: "Suggest locations and events",
    },
  },
  {
    key: "quickSearchInfo",
    scope: "settings",
    value: { de: "<p>Schnellsuche</p>", en: "<p>Quick search</p>" },
  },
  {
    key: "defaultMetaDesc",
    scope: "settings",
    value: { de: "<p>Kulturkarte Berlin</p>", en: "<p>Culture map Berlin</p>" },
  },
  {
    key: "centerOfGravity",
    scope: "settings",
    value: { lat: 52.51234567, lng: 13.41234567 },
  },
  { key: "taxMapping", scope: "settings", value: MAPPED },
  // never stored in the fixture: the picker's "No term" is what a save sends
  { key: "eventPlaceTermId", scope: "settings", value: "" },
];

describe("Settings Update: the leave guard", () => {
  it("a loaded, untouched form shows no leave confirmation", async () => {
    renderUpdate();
    await formLoaded();

    await expect.poll(() => window.onbeforeunload).toBeNull();
  });

  it("a changed and saved form shows no leave confirmation afterwards", async () => {
    const r = renderUpdate();
    await formLoaded();

    await userEvent.fill(contactEmail(), "office@test.local");
    await expect.poll(() => window.onbeforeunload).not.toBeNull();
    await save().click();

    await expect.poll(() => r.apollo.callsOf("settingsUpdate").length).toBe(1);
    await expect.poll(() => window.onbeforeunload).toBeNull();
  });
});

describe("Settings Update: what a save sends", () => {
  it("an unchanged save sends every stored setting back unchanged, multilingual values as {de, en} AG-ST1", async () => {
    const r = renderUpdate();
    await formLoaded();
    await expect.element(latitude()).toHaveValue("52.51234567");
    const before = savedToasts();

    await save().click();

    await expect.poll(() => r.apollo.callsOf("settingsUpdate").length).toBe(1);
    expect(sentSettings(r)).toEqual(UNCHANGED);
    await expect.poll(savedToastsAddedSince(before)).toBeGreaterThan(0);
  });

  it("changing only the English intro sends the old German and the new English text AG-ST2", async () => {
    const r = renderUpdate();
    await formLoaded();
    const introEn = page.getByRole("textbox", {
      name: "Location suggestion page: Intro (EN)",
      exact: true,
    });
    await expect.element(introEn).toMatchTextContent("Suggest a location.");

    await userEvent.click(introEn);
    await userEvent.keyboard(" Today");
    await expect
      .element(introEn)
      .toMatchTextContent("Suggest a location. Today");
    await save().click();

    await expect.poll(() => r.apollo.callsOf("settingsUpdate").length).toBe(1);
    const sent = sentSettings(r);
    expect(sent.find((s) => s.key === "suggestionsIntro")?.value).toEqual({
      de: "<p>Schlagen Sie einen Ort vor.</p>",
      en: expect.stringContaining("Suggest a location. Today"),
    });
    expect(sent.filter((s) => s.key !== "suggestionsIntro")).toEqual(
      UNCHANGED.filter((s) => s.key !== "suggestionsIntro")
    );
  });

  it("a save answered with errors shows the general write error and keeps the input AG-ST4", async () => {
    const r = renderUpdate(
      {},
      {
        settingsUpdate: {
          errors: [{ message: "settings could not be written" }],
        },
      }
    );
    await formLoaded();
    const before = savedToasts();

    await userEvent.fill(contactEmail(), "office@test.local");
    await save().click();

    await expect
      .element(
        page.getByText(
          "Something went wrong and the needed information could not be processed. Please try again later"
        )
      )
      .toBeVisible();
    expect(r.apollo.callsOf("settingsUpdate")).toHaveLength(1);
    expect(sentSettings(r).find((s) => s.key === "contactEmail")?.value).toBe(
      "office@test.local"
    );
    await expect.element(contactEmail()).toHaveValue("office@test.local");
    expect(savedToastsAddedSince(before)()).toBe(0);
  });

  it("a contact email of several comma-separated addresses is accepted and saved as typed", async () => {
    const r = renderUpdate();
    await formLoaded();

    await userEvent.fill(
      contactEmail(),
      "office@test.local, events@test.local"
    );
    await save().click();

    await expect.poll(() => r.apollo.callsOf("settingsUpdate").length).toBe(1);
    expect(sentSettings(r).find((s) => s.key === "contactEmail")?.value).toBe(
      "office@test.local, events@test.local"
    );
  });

  it("a contact email list with an invalid part is refused and not saved", async () => {
    const r = renderUpdate();
    await formLoaded();

    await userEvent.fill(contactEmail(), "office@test.local, nobody");
    await save().click();

    await expect
      .element(contactEmail())
      .toHaveAttribute("aria-invalid", "true");
    expect(r.apollo.callsOf("settingsUpdate")).toHaveLength(0);
  });

  it("a map centre with latitude 0 is accepted and saved AG-ST11", async () => {
    const r = renderUpdate({ centerOfGravity: { lat: 0, lng: 13.4 } });
    await formLoaded();
    await expect.element(latitude()).toHaveValue("0.00000000");

    await save().click();

    await expect
      .poll(() => r.apollo.callsOf("settingsUpdate").length, BUG_ASSERT)
      .toBe(1);
  });
});

describe("Settings Update: the store after a successful save", () => {
  it("after a successful save the footer still shows the contact info and the store keeps the {key, value} shape AG-ST3", async () => {
    const r = renderWithProviders(
      <>
        <SettingsLoader />
        <SettingsUpdate />
        <footer>
          <Footer />
        </footer>
      </>,
      {
        ...SETTINGS_UPDATE_ROUTE,
        user: "administrator",
        handlers: settingsHandlers({
          settings: settingsFixture({ taxMapping: MAPPED }),
        }),
        config: NO_MAP,
      }
    );
    const footer = page.getByRole("contentinfo");
    await expect
      .element(footer.getByText("Kulturamt Mitte", { exact: false }))
      .toBeVisible();
    await formLoaded();
    const before = savedToasts();

    await save().click();

    await expect.poll(() => r.apollo.callsOf("settingsUpdate").length).toBe(1);
    await expect.poll(savedToastsAddedSince(before)).toBeGreaterThan(0);
    await expect
      .poll(
        () => r.container.querySelector("footer")?.textContent ?? "",
        BUG_ASSERT
      )
      .toContain("Kulturamt Mitte");
    const settings = r.store.getState().settings.settings as Record<
      string,
      unknown
    >;
    expect(settings.contactInfo).toEqual({
      key: "contactInfo",
      value:
        '<p>Kulturamt Mitte, <a href="mailto:info@test.local">info@test.local</a></p>',
    });
    expect(settings.centerOfGravity).toEqual({
      key: "centerOfGravity",
      value: { lat: 52.51234567, lng: 13.41234567 },
    });
  });
});

describe("Settings Update: the term for event locations", () => {
  const term = (id: number, de: string, en = de) => ({
    id,
    name: { de, en },
  });
  // the taxonomy mapped as the type of institution (id 10 in MAPPED), and another one
  const placeTaxonomies = {
    data: {
      taxonomies: {
        taxonomies: [
          {
            id: 10,
            name: { de: "Einrichtungsart", en: "Type of institution" },
            terms: [
              term(1003, "Theater", "Theatre"),
              term(1001, "Veranstaltungsort", "Event location"),
              term(1002, "Museum"),
            ],
          },
          {
            id: 11,
            name: { de: "Zielgruppe", en: "Target audience" },
            terms: [term(1101, "Kinder", "Children")],
          },
        ],
      },
    },
  };
  const termSelect = () =>
    page.getByRole("combobox", { name: "Term for event locations" });
  const sentTerm = (r: ReturnType<typeof renderUpdate>) =>
    sentSettings(r).find((s) => s.key === "eventPlaceTermId");

  it("lists No term and the terms of the type-of-institution taxonomy, and saves the chosen id", async () => {
    const r = renderUpdate({}, { placeTaxonomies });
    await formLoaded();

    await expect.element(termSelect()).toBeVisible();
    await termSelect().click();
    await expect
      .element(page.getByRole("option", { name: "No term" }))
      .toBeVisible();
    // sorted by name; the other taxonomy's term is not offered
    await expect
      .poll(() =>
        page
          .getByRole("option")
          .all()
          .map((o) => o.element().textContent)
      )
      .toEqual(["No term", "Event location", "Museum", "Theatre"]);
    await page.getByRole("option", { name: "Event location" }).click();
    await save().click();

    await expect.poll(() => r.apollo.callsOf("settingsUpdate").length).toBe(1);
    expect(sentTerm(r)).toEqual({
      key: "eventPlaceTermId",
      scope: "settings",
      value: "1001",
    });
  });

  it("shows the stored term and sends it back unchanged", async () => {
    const r = renderUpdate({ eventPlaceTermId: "1002" }, { placeTaxonomies });
    await formLoaded();

    await expect.element(termSelect()).toHaveTextContent("Museum");
    await save().click();

    await expect.poll(() => r.apollo.callsOf("settingsUpdate").length).toBe(1);
    expect(sentTerm(r)?.value).toBe("1002");
  });

  it("a stored id survives a failing taxonomy query: it is shown as #id and saved unchanged", async () => {
    const r = renderUpdate(
      { eventPlaceTermId: "1002" },
      {
        placeTaxonomies: { errors: [{ message: "taxonomies unavailable" }] },
      }
    );
    await formLoaded();

    await expect.element(termSelect()).toHaveTextContent("#1002");
    await save().click();

    await expect.poll(() => r.apollo.callsOf("settingsUpdate").length).toBe(1);
    expect(sentTerm(r)?.value).toBe("1002");
  });

  it("a stored id that is not a term of the mapped taxonomy stays an option and is saved unchanged", async () => {
    const r = renderUpdate({ eventPlaceTermId: "1101" }, { placeTaxonomies });
    await formLoaded();

    await expect.element(termSelect()).toHaveTextContent("#1101");
    await save().click();

    await expect.poll(() => r.apollo.callsOf("settingsUpdate").length).toBe(1);
    expect(sentTerm(r)?.value).toBe("1101");
  });

  it("choosing No term clears it", async () => {
    const r = renderUpdate({ eventPlaceTermId: "1002" }, { placeTaxonomies });
    await formLoaded();

    await termSelect().click();
    await page.getByRole("option", { name: "No term" }).click();
    await save().click();

    await expect.poll(() => r.apollo.callsOf("settingsUpdate").length).toBe(1);
    expect(sentTerm(r)?.value).toBe("");
  });

  it("a term picked and then left out by another mapping in the same form stays shown and is saved as picked", async () => {
    const r = renderUpdate({}, { placeTaxonomies });
    await formLoaded();

    await termSelect().click();
    await page.getByRole("option", { name: "Museum" }).click();
    await expect.element(termSelect()).toHaveTextContent("Museum");
    await taxonomySelects().first().click();
    await page.getByRole("option", { name: "Audience", exact: true }).click();

    await expect.element(termSelect()).toHaveTextContent("#1002");
    await save().click();

    await expect.poll(() => r.apollo.callsOf("settingsUpdate").length).toBe(1);
    expect(sentTerm(r)?.value).toBe("1002");
  });

  it("follows the type-of-institution mapping chosen in the same form", async () => {
    renderUpdate({}, { placeTaxonomies });
    await formLoaded();

    await taxonomySelects().first().click();
    await page.getByRole("option", { name: "Audience", exact: true }).click();
    await termSelect().click();

    await expect
      .poll(() =>
        page
          .getByRole("option")
          .all()
          .map((o) => o.element().textContent)
      )
      .toEqual(["No term", "Children"]);
  });
});
