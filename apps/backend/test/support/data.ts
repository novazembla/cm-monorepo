/**
 * Test data for browser/unit tests of the admin SPA (mirrors the API baseline,
 * packages/api/test/support/baseline.ts, so ids line up with integration/e2e).
 *
 *   appUser("contributor")                 -> AuthenticatedAppUserData as in the access token
 *                                             ({ id: 3, role, roles, permissions, scope: "backend", firstName, lastName })
 *   appUser("editor", { id: 12 })          -> override fields
 *   BASELINE_USERS.editor                  -> { id: 2, email: "editor@test.local", firstName: "Editor", lastName: "Test" }
 *   defaultModules                         -> Redux `modules` slice content (location, event, tour, page, users, settings)
 *   EVENT_TYPE                             -> { taxonomyId: 1, terms: [{ id: 1, name: { de: "Konzert", en: "Concert" } }, …] }
 *   settingsState({ taxMapping: { eventType: "1" } })  -> Redux `settings` slice content
 *
 * Locations (SPA-only data; the API baseline has no location taxonomies):
 *   locationFixture()                      -> the Update screen's `location` (id 21, owner editor, PUBLISHED, address,
 *                                             contact, social, terms 101 + 111, primary term 101, hero image 301,
 *                                             images 302/303, events 41/42, lat/lng inside mapOuterBounds)
 *   locationTaxonomies()                   -> `moduleTaxonomies(key: "location")`: Type (10, primary term) + Audience (11)
 *   locationListItem({ id: 22 })           -> one row of the Index screen's `locations` query
 *   locationHandlers({ location, list, geocode })   -> Apollo handlers for location, locations, moduleTaxonomies,
 *                                             locationCreate, locationUpdate, locationDelete, geocode
 *   geocodeResult([{ lat, lng, title }])   -> `geocode` answer as the API sends it (Nominatim geojson, properties.title)
 *   locationUpdateRoute(21), LOCATION_CREATE_ROUTE  -> { route, path } for renderWithProviders
 */
import { ImageStatus, PublishStatus, roles, type AuthenticatedAppUserData, type RoleNames } from "@culturemap/core";
import type { GqlHandler, GqlHandlers } from "./apollo";

export type Role = "administrator" | "editor" | "contributor" | "user";

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export const BASELINE_USERS: Record<Role, { id: number; email: string; firstName: string; lastName: string }> = {
  administrator: { id: 1, email: "administrator@test.local", firstName: "Administrator", lastName: "Test" },
  editor: { id: 2, email: "editor@test.local", firstName: "Editor", lastName: "Test" },
  contributor: { id: 3, email: "contributor@test.local", firstName: "Contributor", lastName: "Test" },
  user: { id: 4, email: "user@test.local", firstName: "User", lastName: "Test" },
};

/** The user object the SPA keeps in Redux after login (token payload `user`). */
export function appUser(role: Role, overrides: Partial<AuthenticatedAppUserData> = {}): AuthenticatedAppUserData {
  const b = BASELINE_USERS[role];
  return {
    id: b.id,
    firstName: b.firstName ?? cap(role),
    lastName: b.lastName,
    role: role as RoleNames,
    roles: roles.getExtendedRoles(role as RoleNames),
    permissions: roles.getExtendedPermissions(role as RoleNames),
    scope: "backend",
    ...overrides,
  };
}

export const defaultModules = {
  location: { id: 1, key: "location", name: { de: "Kartenpunkte", en: "Locations" }, withTaxonomies: true },
  event: { id: 2, key: "event", name: { de: "Veranstaltungen", en: "Events" }, withTaxonomies: true },
  tour: { id: 3, key: "tour", name: { de: "Touren", en: "Tours" }, withTaxonomies: false },
  page: { id: 4, key: "page", name: { de: "Seiten", en: "Pages" }, withTaxonomies: false },
  users: { id: 5, key: "users", name: { de: "Nutzer", en: "Users" }, withTaxonomies: false },
  settings: { id: 6, key: "settings", name: { de: "Einstellungen", en: "Settings" }, withTaxonomies: false },
};

export const EVENT_TYPE = {
  taxonomyId: 1,
  terms: [
    { id: 1, name: { de: "Konzert", en: "Concert" } },
    { id: 2, name: { de: "Theater", en: "Theatre" } },
    { id: 3, name: { de: "Ausstellung", en: "Exhibition" } },
  ],
};

/** Redux `settings.settings` from a plain { key: value } map. */
export function settingsState(values: Record<string, unknown> = {}): Record<string, { key: string; value: unknown }> {
  return Object.fromEntries(Object.entries(values).map(([key, value]) => [key, { key, value }]));
}

/* ------------------------------------------------------------------ locations ---- */

/** `adminUsers(roles: [...])` as the Update screens get it (baseline users 1–3). */
export const LOCATION_ADMIN_USERS = [
  { id: 1, firstName: "Administrator", lastName: "Test" },
  { id: 2, firstName: "Editor", lastName: "Test" },
  { id: 3, firstName: "Contributor", lastName: "Test" },
];

/** Inside the default `mapOuterBounds` (Berlin) of apps/backend/src/config/config.ts. */
export const LOCATION_POINT = { lat: 52.52, lng: 13.405 };

/** The two location taxonomies: Type (id 10, collects a primary term) and Audience (id 11). */
export const locationTaxonomies = (overrides: { type?: Record<string, unknown>; audience?: Record<string, unknown> } = {}) => [
  {
    id: 10,
    name: { de: "Art der Einrichtung", en: "Type of institution" },
    slug: { de: "art-der-einrichtung", en: "type-of-institution" },
    isRequired: false,
    collectPrimaryTerm: true,
    terms: [
      { id: 101, name: { de: "Museum", en: "Museum" }, slug: { de: "museum", en: "museum" } },
      { id: 102, name: { de: "Galerie", en: "Gallery" }, slug: { de: "galerie", en: "gallery" } },
      { id: 103, name: { de: "Theater", en: "Theatre" }, slug: { de: "theater", en: "theatre" } },
    ],
    ...overrides.type,
  },
  {
    id: 11,
    name: { de: "Zielgruppe", en: "Audience" },
    slug: { de: "zielgruppe", en: "audience" },
    isRequired: false,
    collectPrimaryTerm: false,
    terms: [
      { id: 111, name: { de: "Kinder", en: "Children" }, slug: { de: "kinder", en: "children" } },
      { id: 112, name: { de: "Erwachsene", en: "Adults" }, slug: { de: "erwachsene", en: "adults" } },
    ],
    ...overrides.audience,
  },
];

/** A READY image as the API returns it (meta with availableSizes; URLs point at the unreachable test host). */
export const locationImage = (id: number, o: { alt?: { de: string; en: string }; credits?: { de: string; en: string }; cropPosition?: number } = {}) => ({
  id,
  status: ImageStatus.READY,
  alt: o.alt ?? { de: `Bild ${id}`, en: `Image ${id}` },
  credits: o.credits ?? { de: `Fotograf ${id}`, en: `Photographer ${id}` },
  ...(o.cropPosition !== undefined ? { cropPosition: o.cropPosition } : {}),
  meta: {
    uploadFolder: "/img/2030/1",
    originalFileName: `image-${id}.jpg`,
    originalFileUrl: `http://127.0.0.1:9/img/2030/1/image-${id}.jpg`,
    mimeType: "image/jpeg",
    imageType: "normal",
    size: 1000,
    availableSizes: {
      original: { width: 800, height: 600, url: `http://127.0.0.1:9/img/2030/1/image-${id}.jpg`, isJpg: true, isWebP: false },
      "480-480-jpg": { width: 480, height: 360, url: `http://127.0.0.1:9/img/2030/1/image-${id}-480-480.jpg`, isJpg: true, isWebP: false },
    },
  },
});

/**
 * One location as returned by the Update screen's `location` query (Locations/Update.tsx).
 * Default: id 21, owner editor (2), PUBLISHED, address/contact/social filled, terms 101 (Museum,
 * also the primary term) and 111 (Children), hero image 301 (cropPosition 0), images 302 and 303,
 * two events (41, 42), lat/lng = LOCATION_POINT, no geoCodingInfo alternatives.
 */
export const locationFixture = (overrides: Record<string, unknown> = {}) => ({
  id: 21,
  title: { de: "Haus am See", en: "House by the lake" },
  slug: { de: "haus-am-see", en: "house-by-the-lake" },
  description: { de: "<p>Beschreibung</p>", en: "<p>Description</p>" },
  offers: { de: "<p>Angebot</p>", en: "<p>Offers</p>" },
  accessibilityInformation: { de: "<p>Barrierefrei</p>", en: "<p>Accessible</p>" },
  metaDesc: { de: "Meta", en: "Meta en" },
  address: { co: "c/o Verein", street1: "Unter den Linden", street2: "Hinterhaus", houseNumber: "1", postCode: "10117", city: "Berlin" },
  contactInfo: { email1: "info@example.org", email2: "", phone1: "+49 30 123456", phone2: "" },
  socialMedia: { website: "https://example.org", facebook: "https://facebook.com/example", twitter: "", instagram: "", youtube: "" },
  geoCodingInfo: {},
  meta: {},
  lat: LOCATION_POINT.lat,
  lng: LOCATION_POINT.lng,
  eventLocationId: 4711,
  agency: "Agentur",
  status: PublishStatus.PUBLISHED,
  ownerId: 2,
  createdAt: "2030-01-01T00:00:00.000Z",
  updatedAt: "2030-01-02T00:00:00.000Z",
  terms: [
    { id: 101, name: { de: "Museum", en: "Museum" }, slug: { de: "museum", en: "museum" } },
    { id: 111, name: { de: "Kinder", en: "Children" }, slug: { de: "kinder", en: "children" } },
  ],
  primaryTerms: [{ id: 101, name: { de: "Museum", en: "Museum" }, slug: { de: "museum", en: "museum" } }],
  events: [
    { id: 41, title: { de: "Konzert am See", en: "Concert by the lake" } },
    { id: 42, title: { de: "Lesung", en: "Reading" } },
  ],
  images: [locationImage(302), locationImage(303)],
  heroImage: locationImage(301, { cropPosition: 0 }),
  ...overrides,
});

/** One row of the Index screen's `locations` query. */
export const locationListItem = (overrides: Record<string, unknown> = {}) => ({
  id: 21,
  ownerId: 2,
  title: { de: "Haus am See", en: "House by the lake" },
  slug: { de: "haus-am-see", en: "house-by-the-lake" },
  status: PublishStatus.PUBLISHED,
  description: { de: "<p>Beschreibung</p>", en: "<p>Description</p>" },
  updatedAt: "2030-01-02T00:00:00.000Z",
  ...overrides,
});

/** `geocode(q)` result as the API returns it: Nominatim geojson with `properties.title` (from display_name). */
export const geocodeResult = (points: { lat: number; lng: number; title?: string }[]) => ({
  data: {
    geocode: {
      geojson: {
        type: "FeatureCollection",
        features: points.map((p) => ({
          type: "Feature",
          geometry: { type: "Point", coordinates: [p.lng, p.lat] },
          properties: { title: p.title ?? "Stub", display_name: p.title ?? "Stub" },
        })),
      },
      count: points.length,
    },
  },
});

export const locationUpdateRoute = (id = 21) => ({ route: `/locations/update/${id}`, path: "/locations/update/:id" });
export const LOCATION_CREATE_ROUTE = { route: "/locations/create", path: "/locations/create" };
export const LOCATION_INDEX_ROUTE = { route: "/locations", path: "/locations" };

/**
 * Apollo handlers for the Locations screens (operation names as in Locations/*.tsx and core):
 * `location` (Update query: location + adminUsers + moduleTaxonomies), `locations` (Index:
 * list + moduleTaxonomies), `moduleTaxonomies` (Create), `locationCreate` (→ id 99),
 * `locationUpdate`/`locationDelete` (echo the id / result true), `geocode` (one point at LOCATION_POINT).
 * Any key can be replaced: `{ ...locationHandlers(), locationUpdate: () => ({ errors: [...] }) }`.
 */
export function locationHandlers(o: {
  location?: Record<string, unknown> | null;
  list?: Record<string, unknown>[];
  totalCount?: number;
  taxonomies?: unknown[];
  geocode?: GqlHandler;
} = {}): GqlHandlers {
  const taxonomies = o.taxonomies ?? locationTaxonomies();
  const location = o.location === undefined ? locationFixture() : o.location;
  const list = o.list ?? [locationListItem()];
  return {
    location: { data: { location, adminUsers: LOCATION_ADMIN_USERS, moduleTaxonomies: taxonomies } },
    locations: { data: { locations: { locations: list, totalCount: o.totalCount ?? list.length }, moduleTaxonomies: taxonomies } },
    moduleTaxonomies: { data: { moduleTaxonomies: taxonomies } },
    locationCreate: (v) => ({ data: { locationCreate: { id: 99, ownerId: v?.data?.owner?.connect?.id ?? 2, title: {}, slug: {}, status: v?.data?.status ?? PublishStatus.DRAFT, description: {} } } }),
    locationUpdate: (v) => ({ data: { locationUpdate: { id: v.id, ownerId: v?.data?.owner?.connect?.id ?? 2, title: {}, slug: {}, status: v?.data?.status, description: {} } } }),
    locationDelete: { data: { locationDelete: { result: true } } },
    geocode: o.geocode ?? geocodeResult([{ ...LOCATION_POINT, title: "Unter den Linden 1, Berlin" }]),
  };
}
