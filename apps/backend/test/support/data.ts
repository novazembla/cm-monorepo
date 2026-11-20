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
 *
 * Tours (SPA-only data):
 *   tourFixture()                          -> the `tour` query answer (superset of Tours/Update.tsx's local query and
 *                                             core tourQueryGQL): id 31, path TOUR_PATH, hero image 311, three stops
 *                                             51/52/53 (numbers 1–3) at locations 21/22/23 with lat/lng
 *   tourWithoutStopsFixture()              -> id 32, no stops, path {}
 *   tourStopFixture()                      -> `tourStopRead` (id 51 of tour 31, location 21, hero 321, images 322/323)
 *   tourListItem(), tourStopItem(), locationSearchItem()
 *   tourHandlers({ tour, list, tourStop, locations })  -> handlers for tour, tours, tourCreate, tourUpdate, tourDelete,
 *                                             tourReorderTourStops, tourStopRead, tourStopCreate, tourStopUpdate,
 *                                             tourStopDelete, locations (the location search of the stop form)
 *   tourUpdateRoute(31), TOUR_CREATE_ROUTE, TOUR_INDEX_ROUTE, tourStopCreateRoute(31), tourStopUpdateRoute(31, 51)
 *
 * Users (opt-in):
 *   userListItem({ id: 7 })                -> one row of the Users Index's `users` query (default: baseline editor, verified)
 *   userReadFixture(), userProfileFixture("editor")   -> `userRead` / `userProfileRead` answers
 *   userHandlers({ role, list, totalCount, user, profile })  -> handlers for users, userRead, userProfileRead, userCreate,
 *                                             userUpdate, userDelete, userProfileUpdate, userProfilePasswordUpdate, authLogin,
 *                                             authLogout, authRefresh (fresh fake tokens per call), authRequestEmailVerificationEmail,
 *                                             authVerifyEmail, authPasswordRequest, authPasswordReset, userSignup
 *   USER_INDEX_ROUTE, USER_CREATE_ROUTE, userUpdateRoute(2)
 */
import { ImageStatus, PublishStatus, roles, type AuthenticatedAppUserData, type RoleNames } from "@culturemap/core";
import type { GqlHandler, GqlHandlers } from "./apollo";
import { fakeAuthTokens } from "./tokens";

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

/* ---------------------------------------------------------------------- tours ---- */

/**
 * A tour path as the path editor stores it: a FeatureCollection with one LineString feature
 * (`properties.type: "polyline"` – the editor only redraws features with that type) inside the
 * default map bounds. Same value as `TOUR_PATH` in packages/api/test/support/factories.ts.
 */
export const TOUR_PATH = {
  type: "FeatureCollection",
  features: [
    {
      type: "Feature",
      id: "id-1",
      properties: { type: "polyline", options: { weight: 2, color: "black" } },
      geometry: { type: "LineString", coordinates: [[13.4, 52.52], [13.41, 52.515], [13.42, 52.51]] },
    },
  ],
};

/** One stop as listed by the `tour` query (Update.tsx selects `location { title lat lng }`; the path editor needs lat/lng). */
export const tourStopItem = (id: number, number: number, overrides: Record<string, unknown> = {}) => {
  const k = number - 1;
  return {
    id,
    number,
    title: { de: `Halt ${number}`, en: `Stop ${number}` },
    location: {
      id: 21 + k,
      title: { de: `Ort ${number}`, en: `Place ${number}` },
      lat: LOCATION_POINT.lat - k * 0.005,
      lng: LOCATION_POINT.lng + k * 0.005,
    },
    ...overrides,
  };
};

/**
 * One tour as returned by the `tour` query. Answers both documents named `tour`: the local query of
 * Tours/Update.tsx (path, status, hero image alt/credits, stops with location lat/lng) and core
 * `tourQueryGQL` (used by CreateTourStop). Default: id 31, owner editor (2), PUBLISHED, orderNumber 1,
 * path TOUR_PATH, hero image 311 (cropPosition 0), stops 51/52/53 numbered 1–3 at locations 21/22/23.
 */
export const tourFixture = (overrides: Record<string, unknown> = {}) => {
  const tourStops = (overrides.tourStops as unknown[] | undefined) ?? [tourStopItem(51, 1), tourStopItem(52, 2), tourStopItem(53, 3)];
  return {
    id: 31,
    title: { de: "Rundgang Mitte", en: "Walk Mitte" },
    slug: { de: "rundgang-mitte", en: "walk-mitte" },
    orderNumber: 1,
    distance: { de: "3 km", en: "3 km" },
    duration: { de: "2 Stunden", en: "2 hours" },
    teaser: { de: "<p>Anriss</p>", en: "<p>Teaser</p>" },
    description: { de: "<p>Beschreibung</p>", en: "<p>Description</p>" },
    metaDesc: { de: "Meta", en: "Meta en" },
    ownerId: 2,
    status: PublishStatus.PUBLISHED,
    path: TOUR_PATH,
    heroImage: locationImage(311, { cropPosition: 0 }),
    tourStopCount: tourStops.length,
    createdAt: "2030-01-01T00:00:00.000Z",
    updatedAt: "2030-01-02T00:00:00.000Z",
    ...overrides,
    tourStops,
  };
};

/** A tour without stops (id 32, empty path, no hero image). */
export const tourWithoutStopsFixture = (overrides: Record<string, unknown> = {}) =>
  tourFixture({
    id: 32,
    title: { de: "Leere Tour", en: "Empty tour" },
    slug: { de: "leere-tour", en: "empty-tour" },
    path: {},
    heroImage: null,
    tourStops: [],
    ...overrides,
  });

/**
 * One stop as returned by `tourStopRead` (UpdateTourStop). Default: id 51, number 1, tour 31,
 * location 21, hero image 321, gallery images 322/323. `locationId` is null as the API returns it
 * (the screen reads `location.id`).
 */
export const tourStopFixture = (overrides: Record<string, unknown> = {}) => ({
  id: 51,
  number: 1,
  title: { de: "Halt 1", en: "Stop 1" },
  teaser: { de: "<p>Anriss</p>", en: "<p>Teaser</p>" },
  description: { de: "<p>Beschreibung</p>", en: "<p>Description</p>" },
  metaDesc: { de: "Meta", en: "Meta en" },
  locationId: null,
  createdAt: "2030-01-01T00:00:00.000Z",
  updatedAt: "2030-01-02T00:00:00.000Z",
  location: { id: 21, title: { de: "Ort 1", en: "Place 1" } },
  tour: { id: 31, title: { de: "Rundgang Mitte", en: "Walk Mitte" } },
  heroImage: locationImage(321, { cropPosition: 0 }),
  images: [locationImage(322), locationImage(323)],
  ...overrides,
});

/** One row of the Index screen's `tours` query. */
export const tourListItem = (overrides: Record<string, unknown> = {}) => ({
  id: 31,
  title: { de: "Rundgang Mitte", en: "Walk Mitte" },
  slug: { de: "rundgang-mitte", en: "walk-mitte" },
  status: PublishStatus.PUBLISHED,
  orderNumber: 1,
  tourStopCount: 3,
  ...overrides,
});

/** One hit of the stop form's location search (core `locationsSearchGQL`, operation name `locations`). */
export const locationSearchItem = (id = 21, title: { de: string; en: string } = { de: "Ort 1", en: "Place 1" }) => ({ id, title });

export const tourUpdateRoute = (id = 31) => ({ route: `/tours/update/${id}`, path: "/tours/update/:tourId" });
export const TOUR_CREATE_ROUTE = { route: "/tours/create", path: "/tours/create" };
export const TOUR_INDEX_ROUTE = { route: "/tours", path: "/tours" };
export const tourStopCreateRoute = (tourId = 31) => ({ route: `/tours/${tourId}/create`, path: "/tours/:tourId/create" });
export const tourStopUpdateRoute = (tourId = 31, stopId = 51) => ({
  route: `/tours/${tourId}/update/${stopId}/`,
  path: "/tours/:tourId/update/:tourStopId/",
});

/**
 * Apollo handlers for the Tours screens. Operation names (from Tours/*.tsx and core):
 * - `tour` – both the Update screen's local query and core tourQueryGQL: `{ tour, adminUsers }`;
 * - `tours` – Index list (also core toursSearchGQL);
 * - `tourCreate` (→ id 99), `tourUpdate` (echoes the id), `tourDelete`, `tourStopDelete` (result true),
 *   `tourReorderTourStops` (→ `{ id }` of the tour, as the API returns the tour row);
 * - `tourStopRead`, `tourStopCreate` (→ id 98 in the given tourId), `tourStopUpdate` (echoes the id);
 * - `locations` – the stop form's location search (core locationsSearchGQL is named `locations`, not
 *   `locationsSearch`; it collides with the Locations Index list, same answer shape).
 * Any key can be replaced: `{ ...tourHandlers(), tourUpdate: () => ({ errors: [...] }) }`.
 */
export function tourHandlers(o: {
  tour?: Record<string, unknown> | null;
  list?: Record<string, unknown>[];
  totalCount?: number;
  tourStop?: Record<string, unknown> | null;
  locations?: { id: number; title: Record<string, string> }[];
} = {}): GqlHandlers {
  const tour = o.tour === undefined ? tourFixture() : o.tour;
  const tourStop = o.tourStop === undefined ? tourStopFixture() : o.tourStop;
  const list = o.list ?? [tourListItem()];
  const locations = o.locations ?? [locationSearchItem(21), locationSearchItem(22, { de: "Ort 2", en: "Place 2" })];
  return {
    tour: { data: { tour, adminUsers: LOCATION_ADMIN_USERS } },
    tours: { data: { tours: { tours: list, totalCount: o.totalCount ?? list.length } } },
    tourCreate: (v) => ({ data: { tourCreate: { id: 99, title: v?.data?.title ?? {}, slug: v?.data?.slug ?? {} } } }),
    tourUpdate: (v) => ({ data: { tourUpdate: { id: v.id, title: v?.data?.title ?? {}, slug: v?.data?.slug ?? {} } } }),
    tourDelete: { data: { tourDelete: { result: true } } },
    tourReorderTourStops: (v) => ({ data: { tourReorderTourStops: { id: v.id } } }),
    tourStopRead: { data: { tourStopRead: tourStop } },
    tourStopCreate: (v) => ({ data: { tourStopCreate: { id: 98, title: v?.data?.title ?? {}, tourId: v?.data?.tourId } } }),
    tourStopUpdate: (v) => ({ data: { tourStopUpdate: { id: v.id, title: v?.data?.title ?? {}, number: (tourStop as any)?.number ?? 1 } } }),
    tourStopDelete: { data: { tourStopDelete: { result: true } } },
    locations: { data: { locations: { locations, totalCount: locations.length } } },
  };
}

/* ---------------------------------------------------------------------- users ---- */

/**
 * One row of the Users Index's `users` query (core `usersQueryGQL`). Default: the baseline editor (id 2),
 * verified, not banned, no ownership flags.
 */
export const userListItem = (overrides: Record<string, unknown> = {}) => ({
  id: BASELINE_USERS.editor.id,
  firstName: BASELINE_USERS.editor.firstName,
  lastName: BASELINE_USERS.editor.lastName,
  email: BASELINE_USERS.editor.email,
  emailVerified: true,
  role: "editor",
  userBanned: false,
  ownsEventImports: false,
  ownsContentOnDelete: false,
  ownsSubmittedSuggestions: false,
  createdAt: "2030-01-01T00:00:00.000Z",
  updatedAt: "2030-01-02T00:00:00.000Z",
  ...overrides,
});

/** `userRead` (Users Update; core `userReadQueryGQL`): same fields as the list row. Default: the baseline editor. */
export const userReadFixture = (overrides: Record<string, unknown> = {}) => userListItem(overrides);

/**
 * `userProfileRead` (Profile Index/Update; core `userProfileReadQueryGQL`). Default: the given role's baseline user,
 * verified, no profile image. `AlertEmailVerification` sends a query of the same name that selects only
 * `emailVerified`; the same answer serves both.
 */
export const userProfileFixture = (role: Role = "editor", overrides: Record<string, unknown> = {}) => ({
  id: BASELINE_USERS[role].id,
  firstName: BASELINE_USERS[role].firstName,
  lastName: BASELINE_USERS[role].lastName,
  email: BASELINE_USERS[role].email,
  emailVerified: true,
  profileImageId: null,
  profileImage: null,
  ...overrides,
});

export const USER_INDEX_ROUTE = { route: "/users", path: "/users" };
export const USER_CREATE_ROUTE = { route: "/users/create", path: "/users/create" };
export const userUpdateRoute = (id = 2) => ({ route: `/users/update/${id}`, path: "/users/update/:id" });

/**
 * Apollo handlers for the users, profile and public auth screens (operation names as in core
 * `userMutationsGQL`, `authMutationsGQL`, `user*QueryGQL` and `AlertEmailVerification`):
 * - queries `users` (list + totalCount), `userRead`, `userProfileRead`;
 * - `userCreate` (→ id 99 with the sent names and e-mail), `userUpdate`, `userDelete` (→ `{ result: true }`),
 *   `userProfileUpdate` (echoes id and the sent names and e-mail), `userProfilePasswordUpdate` (→ id and names);
 * - `authLogin` and `authRefresh` → fresh `fakeAuthTokens(role)` on every call (see support/tokens.ts),
 *   `userSignup` → `{ tokens: { access, refresh } }` (its selection has no preview token);
 * - `authLogout`, `authRequestEmailVerificationEmail`, `authVerifyEmail`, `authPasswordRequest`,
 *   `authPasswordReset` → `{ result: true }`.
 * `role` (default "administrator") is the logged-in user of `userProfileRead` and of the issued tokens.
 * Opt-in only. Replace any key by spreading: `{ ...userHandlers(), authLogin: { errors: [{ message: "…" }] } }`.
 */
export function userHandlers(o: {
  role?: Role;
  list?: Record<string, unknown>[];
  totalCount?: number;
  user?: Record<string, unknown> | null;
  profile?: Record<string, unknown> | null;
} = {}): GqlHandlers {
  const role = o.role ?? "administrator";
  const list = o.list ?? [userListItem({ ...BASELINE_USERS.administrator, role: "administrator" }), userListItem()];
  const user = o.user === undefined ? userReadFixture() : o.user;
  const profile = o.profile === undefined ? userProfileFixture(role) : o.profile;
  const tokens = () => fakeAuthTokens(role);
  const ok = (name: string) => ({ data: { [name]: { result: true } } });
  return {
    users: { data: { users: { users: list, totalCount: o.totalCount ?? list.length } } },
    userRead: { data: { userRead: user } },
    userProfileRead: { data: { userProfileRead: profile } },
    userCreate: (v) => ({ data: { userCreate: { id: 99, firstName: v?.data?.firstName, lastName: v?.data?.lastName, email: v?.data?.email } } }),
    userUpdate: ok("userUpdate"),
    userDelete: ok("userDelete"),
    userProfileUpdate: (v) => ({
      data: { userProfileUpdate: { id: v.id, firstName: v?.data?.firstName, lastName: v?.data?.lastName, email: v?.data?.email } },
    }),
    userProfilePasswordUpdate: (v) => ({
      data: { userProfilePasswordUpdate: { id: v.id, firstName: (profile as any)?.firstName ?? "", lastName: (profile as any)?.lastName ?? "" } },
    }),
    authLogin: () => ({ data: { authLogin: { tokens: tokens() } } }),
    authRefresh: () => ({ data: { authRefresh: { tokens: tokens() } } }),
    userSignup: () => {
      const t = tokens();
      return { data: { userSignup: { tokens: { access: t.access, refresh: t.refresh } } } };
    },
    authLogout: ok("authLogout"),
    authRequestEmailVerificationEmail: ok("authRequestEmailVerificationEmail"),
    authVerifyEmail: ok("authVerifyEmail"),
    authPasswordRequest: ok("authPasswordRequest"),
    authPasswordReset: ok("authPasswordReset"),
  };
}
