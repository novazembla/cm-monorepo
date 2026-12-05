// fallow-ignore-file duplicate-export -- support/data.ts has fixtures of the same names with other shapes, built for the other tests
/**
 * Renderers and small fixtures of the Pages, Taxonomies, Settings, DashBoard, Signup, password and
 * Users screens shared by the message test files and their `test.each` tables. Not a test file:
 * the browser project collects only *.browser.test.tsx.
 *
 * The mutations that matter never answer, so a save that is sent although it should not be keeps
 * the form on the screen and the field assertions still run against it; tests check the calls.
 */
import { expect } from "vitest";
import { page, userEvent } from "vitest/browser";
import { PublishStatus } from "@culturemap/core";
import { PagesCreate } from "~/modules/Pages/Create";
import { PagesUpdate } from "~/modules/Pages/Update";
import { TaxonomiesCreate } from "~/modules/Taxonomies/Create";
import { TaxonomiesUpdate } from "~/modules/Taxonomies/Update";
import { CreateTerm } from "~/modules/Taxonomies/CreateTerm";
import { UpdateTerm } from "~/modules/Taxonomies/UpdateTerm";
import { SettingsUpdate } from "~/modules/Settings/Update";
import { DashBoard } from "~/modules/DashBoard/DashBoard";
import { Signup } from "~/pages/Signup/Signup";
import { PasswordReset } from "~/pages/ChangePassword/PasswordReset";
import { UsersCreate } from "~/modules/Users/Create";
import { ProfilePassword } from "~/modules/Profile/Password";
import type { GqlHandler } from "../../support/apollo";
import { mockWindowFetch, renderWithProviders } from "../../support/render";
import { ADMIN_USERS } from "../events/fixtures";
import { settingsFixture } from "../../support/data";
import { textbox } from "./helpers";

export const never = () => new Promise<never>(() => undefined);
export const PASSWORD = "a-long-enough-password";
export const byId = (id: string) =>
  page.elementLocator(document.getElementById(id) as HTMLElement);
export const submit = () =>
  page.elementLocator(
    document.querySelector('form button[type="submit"]') as HTMLElement
  );

/* ---------------------------------------------------------------------- pages ---- */

export const pageFixture = (overrides: Record<string, unknown> = {}) => ({
  id: 8,
  title: { de: "Impressum", en: "Imprint" },
  slug: { de: "impressum", en: "imprint" },
  intro: { de: "<p>Anriss</p>", en: "<p>Intro</p>" },
  content: { de: "<p>Inhalt</p>", en: "<p>Content</p>" },
  metaDesc: { de: "", en: "" },
  status: PublishStatus.DRAFT,
  ownerId: 2,
  heroImage: null,
  createdAt: "2030-01-01T00:00:00.000Z",
  updatedAt: "2030-01-01T00:00:00.000Z",
  ...overrides,
});

// pageCreate never answers, so a save that is sent although it should not be keeps the form on
// the screen (no navigation to the new page) and the field assertions run against it
export const renderPageCreate = () =>
  renderWithProviders(<PagesCreate />, {
    route: "/pages/create",
    path: "/pages/create",
    user: "editor",
    handlers: { pageCreate: never },
  });

export const renderPageUpdate = (
  page_: Record<string, unknown> = pageFixture()
) => {
  mockWindowFetch();
  return renderWithProviders(<PagesUpdate />, {
    route: "/pages/update/8",
    path: "/pages/update/:id",
    user: "editor",
    handlers: {
      page: { data: { page: page_, adminUsers: ADMIN_USERS } },
      pageUpdate: { data: { pageUpdate: { id: 8 } } },
    },
  });
};

export const fillPageCreate = async (skip: string[] = []) => {
  const fields: [string, string][] = [
    ["Title (de)", "Neue Seite"],
    ["Title (en)", "New page"],
    ["Slug (de)", "neue-seite"],
    ["Slug (en)", "new-page"],
    ["Intro (DE)", "Anriss"],
    ["Intro (EN)", "Intro"],
    ["Content (DE)", "Inhalt"],
    ["Content (EN)", "Content"],
  ];
  for (const [name, text] of fields)
    if (!skip.includes(name)) await userEvent.type(textbox(name), text);
};

/* ----------------------------------------------------------------- taxonomies ---- */

export const taxonomyFixture = (overrides: Record<string, unknown> = {}) => ({
  id: 5,
  name: { de: "Sparte", en: "Genre" },
  slug: { de: "sparte", en: "genre" },
  hasIcons: false,
  hasReducedVisibility: false,
  hasColor: false,
  isRequired: false,
  collectPrimaryTerm: false,
  termCount: 1,
  modules: [{ id: 1, key: "location" }],
  createdAt: "2030-01-01T00:00:00.000Z",
  updatedAt: "2030-01-01T00:00:00.000Z",
  ...overrides,
});

export const termFixture = (
  overrides: Record<string, unknown> = {},
  taxonomy: Record<string, unknown> = {}
) => ({
  id: 51,
  name: { de: "Musik", en: "Music" },
  slug: { de: "musik", en: "music" },
  iconKey: "icon-music",
  berlinDeKey: null,
  hasReducedVisibility: false,
  color: "#aa5566",
  colorDark: "#663344",
  createdAt: "2030-01-01T00:00:00.000Z",
  updatedAt: "2030-01-01T00:00:00.000Z",
  ...overrides,
  taxonomy: {
    id: 5,
    name: { de: "Sparte", en: "Genre" },
    slug: { de: "sparte", en: "genre" },
    hasIcons: false,
    hasReducedVisibility: false,
    hasColor: false,
    createdAt: "2030-01-01T00:00:00.000Z",
    updatedAt: "2030-01-01T00:00:00.000Z",
    ...taxonomy,
  },
});

export const renderTaxonomyCreate = () =>
  renderWithProviders(<TaxonomiesCreate />, {
    route: "/taxonomies/create",
    path: "/taxonomies/create",
    user: "administrator",
    handlers: { taxonomyCreate: never },
  });

export const renderTaxonomyUpdate = () =>
  renderWithProviders(<TaxonomiesUpdate />, {
    route: "/taxonomies/update/5",
    path: "/taxonomies/update/:id",
    user: "administrator",
    handlers: {
      taxonomy: { data: { taxonomy: taxonomyFixture() } },
      taxonomyUpdate: never,
    },
  });

export const renderTermCreate = (taxonomy: Record<string, unknown> = {}) =>
  renderWithProviders(<CreateTerm />, {
    route: "/taxonomies/5/create",
    path: "/taxonomies/:taxId/create",
    user: "administrator",
    handlers: {
      taxonomy: { data: { taxonomy: taxonomyFixture(taxonomy) } },
      termCreate: never,
    },
  });

export const renderTermUpdate = (
  term: Record<string, unknown> = {},
  taxonomy: Record<string, unknown> = {}
) =>
  renderWithProviders(<UpdateTerm />, {
    route: "/taxonomies/5/update/51/",
    path: "/taxonomies/:taxId/update/:id/",
    user: "administrator",
    handlers: {
      term: { data: { term: termFixture(term, taxonomy) } },
      termUpdate: never,
    },
  });

export const fillNameAndSlug = async (skip: string[] = []) => {
  const fields: [string, string][] = [
    ["Name (de)", "Sparte"],
    ["Name (en)", "Genre"],
    ["Slug (de)", "sparte"],
    ["Slug (en)", "genre"],
  ];
  for (const [name, text] of fields)
    if (!skip.includes(name)) await userEvent.type(textbox(name), text);
};

/* ------------------------------------------------------- settings and homepage ---- */

export const setting = (id: number, key: string, json: unknown) => ({
  id,
  key,
  value: { json },
  createdAt: "2030-01-01T00:00:00.000Z",
  updatedAt: "2030-01-01T00:00:00.000Z",
});

export const TAX_MAPPING = {
  typeOfInstitution: "1",
  typeOfOrganisation: "1",
  targetAudience: "1",
  eventType: "1",
  accessibility: "1",
};

export const renderSettings = (
  taxMapping: Record<string, string> = TAX_MAPPING
) =>
  renderWithProviders(<SettingsUpdate />, {
    route: "/settings/update",
    path: "/settings/update",
    user: "administrator",
    config: { mapStyleUrl: "" },
    handlers: {
      settings: {
        data: {
          // every required setting is stored, so an unchanged form is valid
          settings: settingsFixture({
            centerOfGravity: { lat: 52.5, lng: 13.4 },
            taxMapping,
          }),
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

export const HIGHLIGHT = {
  type: "event",
  id: 12,
  item: { id: 12, label: "Jazzabend" },
};

/** The homepage form; `missionStatementPage` defaults to a chosen page, `null` leaves it empty. */
export const renderDashBoard = (
  o: {
    missionStatement?: Record<string, string>;
    missionStatementPage?: { id: number; label: string } | null;
  } = {}
) =>
  renderWithProviders(<DashBoard />, {
    route: "/",
    path: "/",
    user: "administrator",
    handlers: {
      settings: {
        data: {
          settings: [
            setting(
              11,
              "missionStatement",
              o.missionStatement ?? {
                de: "<p>Mission</p>",
                en: "<p>Mission</p>",
              }
            ),
            setting(12, "highlights", [HIGHLIGHT]),
            ...(o.missionStatementPage === null
              ? []
              : [
                  setting(
                    13,
                    "missionStatementPage",
                    o.missionStatementPage ?? { id: 8, label: "Imprint" }
                  ),
                ]),
          ],
          modules: [],
        },
      },
      settingsUpdate: never,
    },
  });

/* --------------------------------------------------------------------- people ---- */

export const renderSignup = (
  language: "en" | "de" = "en",
  userSignup: GqlHandler = never
) =>
  renderWithProviders(<Signup />, {
    route: "/signup",
    path: "/signup",
    user: null,
    language,
    handlers: { userSignup },
  });

export const renderReset = (language: "en" | "de" = "en") =>
  renderWithProviders(<PasswordReset />, {
    route: "/reset-password?token=reset-token",
    path: "/reset-password",
    user: null,
    language,
    handlers: { authPasswordReset: never },
  });

export const renderUsersCreate = (
  opts: { language?: "en" | "de"; userCreate?: GqlHandler } = {}
) =>
  renderWithProviders(<UsersCreate />, {
    route: "/users/create",
    path: "/users/create",
    user: "administrator",
    language: opts.language ?? "en",
    handlers: { userCreate: opts.userCreate ?? never },
  });

export const renderProfilePassword = (language: "en" | "de" = "en") =>
  renderWithProviders(<ProfilePassword />, {
    route: "/profile/password",
    path: "/profile/password",
    user: "editor",
    language,
    handlers: { userProfilePasswordUpdate: never },
  });

/** Waits until the form is rendered and returns its submit button (labels differ per language). */
export const submitOf = async () => {
  await expect.element(byId("confirmPassword")).toBeVisible();
  return submit();
};

export const fillSignup = async (skip: string[] = []) => {
  const values: [string, string][] = [
    ["firstName", "Erika"],
    ["lastName", "Muster"],
    ["email", "erika@test.local"],
    ["password", PASSWORD],
    ["confirmPassword", PASSWORD],
  ];
  for (const [id, text] of values)
    if (!skip.includes(id)) await userEvent.type(byId(id), text);
};

export const fillUsersCreate = async (skip: string[] = []) => {
  await expect.element(byId("confirmPassword")).toBeVisible();
  const values: [string, string][] = [
    ["firstName", "Erika"],
    ["lastName", "Muster"],
    ["email", "erika@test.local"],
    ["password", PASSWORD],
    ["confirmPassword", PASSWORD],
  ];
  for (const [id, text] of values)
    if (!skip.includes(id)) await userEvent.type(byId(id), text);
  if (!skip.includes("role")) {
    // the combobox input carries the field id; Enter picks the first role in the list
    await byId("role").click();
    await userEvent.keyboard("{Enter}");
  }
};
