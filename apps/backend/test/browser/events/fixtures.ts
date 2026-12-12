/**
 * WP6 shared data and small locator helpers for the Events browser tests.
 * Not a test file (the browser project only collects *.browser.test.tsx).
 * Mirrors the API baseline (packages/api/test/support/baseline.ts): users 1–3,
 * event type taxonomy 1 with terms 1–3 (Konzert/Theater/Ausstellung).
 */
import { page } from "vitest/browser";
import { PublishStatus } from "@culturemap/core";
import { EVENT_TYPE } from "../../support/data";

export const ADMIN_USERS = [
  { id: 1, firstName: "Administrator", lastName: "Test" },
  { id: 2, firstName: "Editor", lastName: "Test" },
  { id: 3, firstName: "Contributor", lastName: "Test" },
];

/** Event type taxonomy as returned by `moduleTaxonomies(key: "event")`. */
export const eventTypeTaxonomy = (overrides: Record<string, unknown> = {}) => ({
  id: EVENT_TYPE.taxonomyId,
  name: { de: "Veranstaltungsart", en: "Event type" },
  collectPrimaryTerm: false,
  isRequired: false,
  terms: EVENT_TYPE.terms.map((t) => ({ ...t })),
  ...overrides,
});

/** The Events list query (`events`) answering an empty list: what a screen that lands on /events needs. */
export const eventListHandlers = (list: Record<string, unknown>[] = []) => ({
  events: {
    data: {
      events: { events: list, totalCount: list.length },
      moduleTaxonomies: [eventTypeTaxonomy()],
    },
  },
});

/**
 * One event as returned by the Update screen's `event` query.
 * Default: id 12, owner = editor (2), PUBLISHED, one date 2030-05-01 10:00–18:00 Berlin (CEST),
 * term 1 (Konzert), no location, no hero image, an empty gallery.
 */
export const eventFixture = (overrides: Record<string, unknown> = {}) => ({
  id: 12,
  title: { de: "Jazzabend", en: "Jazz night" },
  slug: { de: "jazzabend", en: "jazz-night" },
  description: { de: "<p>Beschreibung</p>", en: "<p>Description</p>" },
  metaDesc: { de: "Meta", en: "" },
  status: PublishStatus.PUBLISHED,
  address: "<p>Adresse 1</p>",
  organiser: "<p>Veranstalter</p>",
  isFree: false,
  ticketFee: "10 Euro",
  isImported: false,
  meta: {},
  socialMedia: { website: "https://example.org", facebook: "", instagram: "" },
  ownerId: 2,
  createdAt: "2030-01-01T00:00:00.000Z",
  updatedAt: "2030-01-01T00:00:00.000Z",
  terms: [
    {
      id: 1,
      name: { de: "Konzert", en: "Concert" },
      slug: { de: "konzert", en: "concert" },
    },
  ],
  primaryTerms: [],
  dates: [
    {
      id: 101,
      date: "2030-04-30T22:00:00.000Z",
      begin: "2030-05-01T08:00:00.000Z",
      end: "2030-05-01T16:00:00.000Z",
    },
  ],
  locations: [],
  heroImage: null,
  images: [],
  fullAddress: {},
  directions: null,
  hasOwnPlace: false,
  lat: null,
  lng: null,
  placeTerms: [],
  ...overrides,
});

/** Full `event` query result for the Update screen. */
export const updateQueryResult = (
  event: Record<string, unknown> = eventFixture(),
  moduleTaxonomies: unknown[] = [eventTypeTaxonomy()]
) => ({ data: { event, adminUsers: ADMIN_USERS, moduleTaxonomies } });

/** Options for rendering the Update screen at /events/update/:id. */
export const updateRoute = (id = 12) => ({
  route: `/events/update/${id}`,
  path: "/events/update/:id",
});

/**
 * A switch is found by its accessible name, whether the Chakra version in use exposes it as
 * role="checkbox" or role="switch". All switch lookups go through here.
 */
export const getSwitch = (name: string | RegExp) =>
  page.getByRole("checkbox", { name }).or(page.getByRole("switch", { name }));

/**
 * Toggle a switch the way a user does: click its visible label text. (The Chakra 1
 * switch input is visually hidden, so Playwright's actionability check refuses a
 * direct click on the role="checkbox" element.)
 */
export const toggleSwitch = (name: string) =>
  page.getByText(name, { exact: true }).click();

/**
 * Timeout for the final, failing assertion of a `[BUG]` test. Each `[BUG]` test first
 * asserts that the screen reached its state (with the default timeout), so the intended
 * state either is there already or never comes; this keeps known failures fast.
 */
export const BUG_ASSERT = { timeout: 2000 };

/**
 * "Saved" toasts in Chakra's toast portal. The portal is a singleton outside the rendered tree, so
 * toasts of earlier tests stay for their 6 s, and each toast's text is also copied into a visually
 * hidden live region after a 500 ms debounce: a page-wide text count jumps by several at once.
 * A test takes the toasts present before its save and counts only toast elements added after it.
 */
export const savedToasts = (): Element[] =>
  [...document.querySelectorAll('[role="status"], [role="alert"]')].filter(
    (el) =>
      el.textContent?.includes("The data has been saved") &&
      !el.parentElement?.closest('[role="status"], [role="alert"]')
  );
export const savedToastsAddedSince = (before: Element[]) => () =>
  savedToasts().filter((el) => !before.includes(el)).length;
