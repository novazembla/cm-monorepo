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
 *
 * Settings, homepage, taxonomies, pages, imports and exports (opt-in):
 *   settingsFixture()                      -> `settings(scope: "settings")` rows: every settings key, one `de`-only intro,
 *                                             centerOfGravity, taxMapping with `accessibility` unmapped ("")
 *   homepageFixture()                      -> `settings(scope: "homepage")` rows: missionStatement, metaDesc,
 *                                             missionStatementPage, highlights (event 12, location 21, tour 31)
 *   settingsHandlers(), homepageHandlers() -> share one `settings` handler that branches on `variables.scope`
 *   taxonomyListItem(10), taxonomyFixture(10), termListItem(101), termFixture(101), taxonomyHandlers()
 *   pageFixture(), pageListItem(), pageHandlers()
 *   importFixture("event", DataImportStatus.ERROR), automatedImportFixture("location"), importListItem(),
 *   exportFixture("event", DataExportStatus.ERROR), exportListItem(), importHandlers({ type })
 *   SETTINGS_INDEX_ROUTE, SETTINGS_UPDATE_ROUTE, HOMEPAGE_ROUTE, TAXONOMY_*_ROUTE / taxonomy…Route(), PAGE_*_ROUTE /
 *   pageUpdateRoute(), import…Route(type) / export…Route(type)
 */
import {
  DataExportStatus,
  DataImportStatus,
  FileStatus,
  ImageStatus,
  PublishStatus,
  roles,
  type AuthenticatedAppUserData,
  type RoleNames,
} from "@culturemap/core";
import { defaultLanguage } from "~/config/internationalization";
import type { GqlHandler, GqlHandlers, GqlVariables } from "./apollo";
import { sentVariables } from "./sent";
import { fakeAuthTokens } from "./tokens";

export type Role = "administrator" | "editor" | "contributor" | "user";

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export const BASELINE_USERS: Record<
  Role,
  { id: number; email: string; firstName: string; lastName: string }
> = {
  administrator: {
    id: 1,
    email: "administrator@test.local",
    firstName: "Administrator",
    lastName: "Test",
  },
  editor: {
    id: 2,
    email: "editor@test.local",
    firstName: "Editor",
    lastName: "Test",
  },
  contributor: {
    id: 3,
    email: "contributor@test.local",
    firstName: "Contributor",
    lastName: "Test",
  },
  user: {
    id: 4,
    email: "user@test.local",
    firstName: "User",
    lastName: "Test",
  },
};

/** The user object the SPA keeps in Redux after login (token payload `user`). */
export function appUser(
  role: Role,
  overrides: Partial<AuthenticatedAppUserData> = {}
): AuthenticatedAppUserData {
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
  location: {
    id: 1,
    key: "location",
    name: { de: "Kartenpunkte", en: "Locations" },
    withTaxonomies: true,
  },
  event: {
    id: 2,
    key: "event",
    name: { de: "Veranstaltungen", en: "Events" },
    withTaxonomies: true,
  },
  tour: {
    id: 3,
    key: "tour",
    name: { de: "Touren", en: "Tours" },
    withTaxonomies: false,
  },
  page: {
    id: 4,
    key: "page",
    name: { de: "Seiten", en: "Pages" },
    withTaxonomies: false,
  },
  users: {
    id: 5,
    key: "users",
    name: { de: "Nutzer", en: "Users" },
    withTaxonomies: false,
  },
  settings: {
    id: 6,
    key: "settings",
    name: { de: "Einstellungen", en: "Settings" },
    withTaxonomies: false,
  },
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
export function settingsState(
  values: Record<string, unknown> = {}
): Record<string, { key: string; value: unknown }> {
  return Object.fromEntries(
    Object.entries(values).map(([key, value]) => [key, { key, value }])
  );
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
export const locationTaxonomies = (
  overrides: {
    type?: Record<string, unknown>;
    audience?: Record<string, unknown>;
  } = {}
) => [
  {
    id: 10,
    name: { de: "Art der Einrichtung", en: "Type of institution" },
    slug: { de: "art-der-einrichtung", en: "type-of-institution" },
    isRequired: false,
    collectPrimaryTerm: true,
    terms: [
      {
        id: 101,
        name: { de: "Museum", en: "Museum" },
        slug: { de: "museum", en: "museum" },
      },
      {
        id: 102,
        name: { de: "Galerie", en: "Gallery" },
        slug: { de: "galerie", en: "gallery" },
      },
      {
        id: 103,
        name: { de: "Theater", en: "Theatre" },
        slug: { de: "theater", en: "theatre" },
      },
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
      {
        id: 111,
        name: { de: "Kinder", en: "Children" },
        slug: { de: "kinder", en: "children" },
      },
      {
        id: 112,
        name: { de: "Erwachsene", en: "Adults" },
        slug: { de: "erwachsene", en: "adults" },
      },
    ],
    ...overrides.audience,
  },
];

/** A READY image as the API returns it (meta with availableSizes; URLs point at the unreachable test host). */
export const locationImage = (
  id: number,
  o: {
    alt?: { de: string; en: string };
    credits?: { de: string; en: string };
    cropPosition?: number;
  } = {}
) => ({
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
      original: {
        width: 800,
        height: 600,
        url: `http://127.0.0.1:9/img/2030/1/image-${id}.jpg`,
        isJpg: true,
        isWebP: false,
      },
      "480-480-jpg": {
        width: 480,
        height: 360,
        url: `http://127.0.0.1:9/img/2030/1/image-${id}-480-480.jpg`,
        isJpg: true,
        isWebP: false,
      },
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
  accessibilityInformation: {
    de: "<p>Barrierefrei</p>",
    en: "<p>Accessible</p>",
  },
  metaDesc: { de: "Meta", en: "Meta en" },
  address: {
    co: "c/o Verein",
    street1: "Unter den Linden",
    street2: "Hinterhaus",
    houseNumber: "1",
    postCode: "10117",
    city: "Berlin",
  },
  contactInfo: {
    email1: "info@example.org",
    email2: "",
    phone1: "+49 30 123456",
    phone2: "",
  },
  socialMedia: {
    website: "https://example.org",
    facebook: "https://facebook.com/example",
    bluesky: "",
    instagram: "",
    youtube: "",
  },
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
    {
      id: 101,
      name: { de: "Museum", en: "Museum" },
      slug: { de: "museum", en: "museum" },
    },
    {
      id: 111,
      name: { de: "Kinder", en: "Children" },
      slug: { de: "kinder", en: "children" },
    },
  ],
  primaryTerms: [
    {
      id: 101,
      name: { de: "Museum", en: "Museum" },
      slug: { de: "museum", en: "museum" },
    },
  ],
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
  owner: { id: 2, firstName: "Editor", lastName: "Test" },
  heroImage: null,
  title: { de: "Haus am See", en: "House by the lake" },
  slug: { de: "haus-am-see", en: "house-by-the-lake" },
  status: PublishStatus.PUBLISHED,
  description: { de: "<p>Beschreibung</p>", en: "<p>Description</p>" },
  updatedAt: "2030-01-02T00:00:00.000Z",
  ...overrides,
});

/** `geocode(q)` result as the API returns it: Nominatim geojson with `properties.title` (from display_name). */
export const geocodeResult = (
  points: { lat: number; lng: number; title?: string }[]
) => ({
  data: {
    geocode: {
      geojson: {
        type: "FeatureCollection",
        features: points.map((p) => ({
          type: "Feature",
          geometry: { type: "Point", coordinates: [p.lng, p.lat] },
          properties: {
            title: p.title ?? "Stub",
            display_name: p.title ?? "Stub",
          },
        })),
      },
      count: points.length,
    },
  },
});

export const locationUpdateRoute = (id = 21) => ({
  route: `/locations/update/${id}`,
  path: "/locations/update/:id",
});
export const LOCATION_CREATE_ROUTE = {
  route: "/locations/create",
  path: "/locations/create",
};
export const LOCATION_INDEX_ROUTE = { route: "/locations", path: "/locations" };

/**
 * Apollo handlers for the Locations screens (operation names as in Locations/*.tsx and core):
 * `location` (Update query: location + adminUsers + moduleTaxonomies), `locations` (Index:
 * list + moduleTaxonomies), `moduleTaxonomies` (Create), `locationCreate` (→ id 99),
 * `locationUpdate`/`locationDelete` (echo the id / result true), `geocode` (one point at LOCATION_POINT).
 * Any key can be replaced: `{ ...locationHandlers(), locationUpdate: () => ({ errors: [...] }) }`.
 */
export function locationHandlers(
  o: {
    location?: Record<string, unknown> | null;
    list?: Record<string, unknown>[];
    totalCount?: number;
    taxonomies?: unknown[];
    geocode?: GqlHandler;
  } = {}
): GqlHandlers {
  const taxonomies = o.taxonomies ?? locationTaxonomies();
  const location = o.location === undefined ? locationFixture() : o.location;
  const list = o.list ?? [locationListItem()];
  return {
    location: {
      data: {
        location,
        adminUsers: LOCATION_ADMIN_USERS,
        moduleTaxonomies: taxonomies,
      },
    },
    locations: {
      data: {
        locations: { locations: list, totalCount: o.totalCount ?? list.length },
        moduleTaxonomies: taxonomies,
      },
    },
    moduleTaxonomies: { data: { moduleTaxonomies: taxonomies } },
    locationCreate: (v) => ({
      data: {
        locationCreate: {
          id: 99,
          ownerId: sentVariables(v).data?.owner?.connect?.id ?? 2,
          title: {},
          slug: {},
          status: sentVariables(v).data?.status ?? PublishStatus.DRAFT,
          description: {},
        },
      },
    }),
    locationUpdate: (v) => ({
      data: {
        locationUpdate: {
          id: v.id,
          ownerId: sentVariables(v).data?.owner?.connect?.id ?? 2,
          title: {},
          slug: {},
          status: sentVariables(v).data?.status,
          description: {},
        },
      },
    }),
    locationDelete: { data: { locationDelete: { result: true } } },
    geocode:
      o.geocode ??
      geocodeResult([
        { ...LOCATION_POINT, title: "Unter den Linden 1, Berlin" },
      ]),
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
      geometry: {
        type: "LineString",
        coordinates: [
          [13.4, 52.52],
          [13.41, 52.515],
          [13.42, 52.51],
        ],
      },
    },
  ],
};

/** One stop as listed by the `tour` query (Update.tsx selects `location { title lat lng }`; the path editor needs lat/lng). */
export const tourStopItem = (
  id: number,
  number: number,
  overrides: Record<string, unknown> = {}
) => {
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
  const tourStops = (overrides.tourStops as unknown[] | undefined) ?? [
    tourStopItem(51, 1),
    tourStopItem(52, 2),
    tourStopItem(53, 3),
  ];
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
export const tourWithoutStopsFixture = (
  overrides: Record<string, unknown> = {}
) =>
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
 * location 21, hero image 321, gallery images 322/323. `locationId` is the id of the location
 * (the screen reads `location.id`).
 */
export const tourStopFixture = (overrides: Record<string, unknown> = {}) => ({
  id: 51,
  number: 1,
  title: { de: "Halt 1", en: "Stop 1" },
  teaser: { de: "<p>Anriss</p>", en: "<p>Teaser</p>" },
  description: { de: "<p>Beschreibung</p>", en: "<p>Description</p>" },
  metaDesc: { de: "Meta", en: "Meta en" },
  locationId: 21,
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
  owner: { id: 2, firstName: "Editor", lastName: "Test" },
  heroImage: null,
  title: { de: "Rundgang Mitte", en: "Walk Mitte" },
  slug: { de: "rundgang-mitte", en: "walk-mitte" },
  status: PublishStatus.PUBLISHED,
  orderNumber: 1,
  tourStopCount: 3,
  ...overrides,
});

/** One hit of the stop form's location search (core `locationsSearchGQL`, operation name `locations`). */
export const locationSearchItem = (
  id = 21,
  title: { de: string; en: string } = { de: "Ort 1", en: "Place 1" }
) => ({ id, title });

export const tourUpdateRoute = (id = 31) => ({
  route: `/tours/update/${id}`,
  path: "/tours/update/:tourId",
});
export const TOUR_CREATE_ROUTE = {
  route: "/tours/create",
  path: "/tours/create",
};
export const TOUR_INDEX_ROUTE = { route: "/tours", path: "/tours" };
export const tourStopCreateRoute = (tourId = 31) => ({
  route: `/tours/${tourId}/create`,
  path: "/tours/:tourId/create",
});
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
export function tourHandlers(
  o: {
    tour?: Record<string, unknown> | null;
    list?: Record<string, unknown>[];
    totalCount?: number;
    tourStop?: Record<string, unknown> | null;
    locations?: { id: number; title: Record<string, string> }[];
  } = {}
): GqlHandlers {
  const tour = o.tour === undefined ? tourFixture() : o.tour;
  const tourStop = o.tourStop === undefined ? tourStopFixture() : o.tourStop;
  const list = o.list ?? [tourListItem()];
  const locations = o.locations ?? [
    locationSearchItem(21),
    locationSearchItem(22, { de: "Ort 2", en: "Place 2" }),
  ];
  return {
    tour: { data: { tour, adminUsers: LOCATION_ADMIN_USERS } },
    tours: {
      data: { tours: { tours: list, totalCount: o.totalCount ?? list.length } },
    },
    tourCreate: (v) => ({
      data: {
        tourCreate: {
          id: 99,
          title: sentVariables(v).data?.title ?? {},
          slug: sentVariables(v).data?.slug ?? {},
        },
      },
    }),
    tourUpdate: (v) => ({
      data: {
        tourUpdate: {
          id: v.id,
          title: sentVariables(v).data?.title ?? {},
          slug: sentVariables(v).data?.slug ?? {},
        },
      },
    }),
    tourDelete: { data: { tourDelete: { result: true } } },
    tourReorderTourStops: (v) => ({
      data: { tourReorderTourStops: { id: v.id } },
    }),
    tourStopRead: { data: { tourStopRead: tourStop } },
    tourStopCreate: (v) => ({
      data: {
        tourStopCreate: {
          id: 98,
          title: sentVariables(v).data?.title ?? {},
          tourId: sentVariables(v).data?.tourId,
        },
      },
    }),
    tourStopUpdate: (v) => ({
      data: {
        tourStopUpdate: {
          id: v.id,
          title: sentVariables(v).data?.title ?? {},
          number: (tourStop as { number?: number } | undefined)?.number ?? 1,
        },
      },
    }),
    tourStopDelete: { data: { tourStopDelete: { result: true } } },
    locations: {
      data: { locations: { locations, totalCount: locations.length } },
    },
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
export const userReadFixture = (overrides: Record<string, unknown> = {}) =>
  userListItem(overrides);

/**
 * `userProfileRead` (Profile Index/Update; core `userProfileReadQueryGQL`). Default: the given role's baseline user,
 * verified, no profile image. `AlertEmailVerification` sends a query of the same name that selects only
 * `emailVerified`; the same answer serves both.
 */
export const userProfileFixture = (
  role: Role = "editor",
  overrides: Record<string, unknown> = {}
) => ({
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
export const USER_CREATE_ROUTE = {
  route: "/users/create",
  path: "/users/create",
};
export const userUpdateRoute = (id = 2) => ({
  route: `/users/update/${id}`,
  path: "/users/update/:id",
});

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
export function userHandlers(
  o: {
    role?: Role;
    list?: Record<string, unknown>[];
    totalCount?: number;
    user?: Record<string, unknown> | null;
    profile?: Record<string, unknown> | null;
  } = {}
): GqlHandlers {
  const role = o.role ?? "administrator";
  const list = o.list ?? [
    userListItem({ ...BASELINE_USERS.administrator, role: "administrator" }),
    userListItem(),
  ];
  const user = o.user === undefined ? userReadFixture() : o.user;
  const profile =
    o.profile === undefined ? userProfileFixture(role) : o.profile;
  const tokens = () => fakeAuthTokens(role);
  const ok = (name: string) => ({ data: { [name]: { result: true } } });
  return {
    users: {
      data: { users: { users: list, totalCount: o.totalCount ?? list.length } },
    },
    userRead: { data: { userRead: user } },
    userProfileRead: { data: { userProfileRead: profile } },
    userCreate: (v) => ({
      data: {
        userCreate: {
          id: 99,
          firstName: sentVariables(v).data?.firstName,
          lastName: sentVariables(v).data?.lastName,
          email: sentVariables(v).data?.email,
        },
      },
    }),
    userUpdate: ok("userUpdate"),
    userDelete: ok("userDelete"),
    userProfileUpdate: (v) => ({
      data: {
        userProfileUpdate: {
          id: v.id,
          firstName: sentVariables(v).data?.firstName,
          lastName: sentVariables(v).data?.lastName,
          email: sentVariables(v).data?.email,
        },
      },
    }),
    userProfilePasswordUpdate: (v) => ({
      data: {
        userProfilePasswordUpdate: {
          id: v.id,
          firstName:
            (profile as { firstName?: string } | undefined)?.firstName ?? "",
          lastName:
            (profile as { lastName?: string } | undefined)?.lastName ?? "",
        },
      },
    }),
    authLogin: () => ({ data: { authLogin: { tokens: tokens() } } }),
    authRefresh: () => ({ data: { authRefresh: { tokens: tokens() } } }),
    userSignup: () => {
      const t = tokens();
      return {
        data: {
          userSignup: { tokens: { access: t.access, refresh: t.refresh } },
        },
      };
    },
    authLogout: ok("authLogout"),
    authRequestEmailVerificationEmail: ok("authRequestEmailVerificationEmail"),
    authVerifyEmail: ok("authVerifyEmail"),
    authPasswordRequest: ok("authPasswordRequest"),
    authPasswordReset: ok("authPasswordReset"),
  };
}

/* ------------------------------------------------- settings and homepage ---- */

const STAMPS = {
  createdAt: "2030-01-01T00:00:00.000Z",
  updatedAt: "2030-01-02T00:00:00.000Z",
};

/** One stored setting as the `settings` query returns it (the value is wrapped in `{ json }`). */
export const settingRow = (id: number, key: string, json: unknown) => ({
  id,
  key,
  value: { json },
  ...STAMPS,
});

/**
 * The stored `taxMapping`: four keys point at taxonomies of `taxonomyListItem` (10, 12, 11, 1), `accessibility`
 * is unmapped (""). Every key is required by the settings form, so an unchanged save of the default fixture is
 * refused until a taxonomy is chosen for `accessibility` (taxonomy 13 "Accessibility" is in the list).
 */
export const SETTINGS_TAX_MAPPING = {
  typeOfInstitution: "10",
  typeOfOrganisation: "12",
  targetAudience: "11",
  eventType: "1",
  accessibility: "",
};

/** The stored settings values (key → `value.json`), in the order of `config/settings.ts › settingFields`. */
export const SETTINGS_VALUES: Record<string, unknown> = {
  contactEmail: "info@test.local",
  contactInfo:
    '<p>Kulturamt Mitte, <a href="mailto:info@test.local">info@test.local</a></p>',
  suggestionsIntro: {
    de: "<p>Schlagen Sie einen Ort vor.</p>",
    en: "<p>Suggest a location.</p>",
  },
  // the default language only: a translation may be left out, the default language may not
  suggestionsIntroEvent: {
    [defaultLanguage]: "<p>Schlagen Sie eine Veranstaltung vor.</p>",
  },
  suggestionsTandCInfo: {
    de: "<p>Ich stimme den Bedingungen zu.</p>",
    en: "<p>I accept the terms.</p>",
  },
  suggestionsMetaDesc: {
    de: "Orte und Veranstaltungen vorschlagen",
    en: "Suggest locations and events",
  },
  quickSearchInfo: { de: "<p>Schnellsuche</p>", en: "<p>Quick search</p>" },
  defaultMetaDesc: {
    de: "<p>Kulturkarte Berlin</p>",
    en: "<p>Culture map Berlin</p>",
  },
  centerOfGravity: { lat: 52.51234567, lng: 13.41234567 },
  taxMapping: SETTINGS_TAX_MAPPING,
};

/**
 * `settings(scope: "settings")` rows (ids 1…10) from SETTINGS_VALUES. `overrides` replaces values by key;
 * a key set to `undefined` is left out (a setting that was never stored).
 */
export const settingsFixture = (overrides: Record<string, unknown> = {}) =>
  Object.entries({ ...SETTINGS_VALUES, ...overrides })
    .filter(([, json]) => json !== undefined)
    .map(([key, json], i) => settingRow(i + 1, key, json));

/** The stored homepage values (`settings(scope: "homepage")`), as the DashBoard saves them. */
export const HOMEPAGE_VALUES: Record<string, unknown> = {
  missionStatement: {
    de: "<p>Kultur in Mitte</p>",
    en: "<p>Culture in Mitte</p>",
  },
  metaDesc: { de: "Kulturkarte Mitte", en: "Culture map Mitte" },
  missionStatementPage: { id: 8, label: "Imprint" },
  highlights: [
    { type: "event", id: 12, item: { id: 12, label: "Jazz night" } },
    { type: "location", id: 21, item: { id: 21, label: "House by the lake" } },
    { type: "tour", id: 31, item: { id: 31, label: "Walk Mitte" } },
  ],
};

/** `settings(scope: "homepage")` rows (ids 11…14) from HOMEPAGE_VALUES; overrides as in `settingsFixture`. */
export const homepageFixture = (overrides: Record<string, unknown> = {}) =>
  Object.entries({ ...HOMEPAGE_VALUES, ...overrides })
    .filter(([, json]) => json !== undefined)
    .map(([key, json], i) => settingRow(11 + i, key, json));

/** The `modules` rows of the settings queries (from `defaultModules`, with `withTaxonomies`). */
export const moduleRows = () =>
  Object.values(defaultModules).map((m) => ({
    ...m,
    createdAt: STAMPS.createdAt,
    updatedAt: STAMPS.updatedAt,
  }));

/**
 * The one handler for every query named `settings`: core `settingsQueryGQL` with `scope: "settings"` (Settings
 * Index/Update) or `scope: "homepage"` (DashBoard), and `SettingsLoader`'s own query (no variables → settings).
 * Answers `{ settings: rows, modules: moduleRows() }` (a superset of all three selections).
 */
export const settingsQueryHandler =
  (
    o: { settings?: unknown[]; homepage?: unknown[]; modules?: unknown[] } = {}
  ): GqlHandler =>
  (v) => ({
    data: {
      settings:
        v?.scope === "homepage"
          ? (o.homepage ?? homepageFixture())
          : (o.settings ?? settingsFixture()),
      modules: o.modules ?? moduleRows(),
    },
  });

/**
 * Apollo handlers for Settings Index/Update and `SettingsLoader`: `settings` (settingsQueryHandler), `settingsUpdate`
 * (→ `{ result: true }`), `taxonomies` (the taxonomy list `MappedTaxonomies` and `MappedTaxonomiesPicker` read).
 * Replace any key by spreading.
 */
export function settingsHandlers(
  o: { settings?: unknown[]; homepage?: unknown[]; taxonomies?: unknown[] } = {}
): GqlHandlers {
  const taxonomies = o.taxonomies ?? taxonomyList();
  return {
    settings: settingsQueryHandler(o),
    settingsUpdate: { data: { settingsUpdate: { result: true } } },
    taxonomies: {
      data: { taxonomies: { taxonomies, totalCount: taxonomies.length } },
    },
  };
}

/** Items the DashBoard's item searches find (core `eventsSearchGQL`, `locationsSearchGQL`, `toursSearchGQL`, `pagesSearchGQL`). */
export const HOMEPAGE_SEARCH_ITEMS: Record<
  "events" | "locations" | "tours" | "pages",
  { id: number; title: Record<string, string> }[]
> = {
  events: [
    { id: 12, title: { de: "Jazzabend", en: "Jazz night" } },
    { id: 13, title: { de: "Lesung im Park", en: "Reading in the park" } },
  ],
  locations: [
    { id: 21, title: { de: "Haus am See", en: "House by the lake" } },
    { id: 22, title: { de: "Galerie Nord", en: "Gallery north" } },
  ],
  tours: [
    { id: 31, title: { de: "Rundgang Mitte", en: "Walk Mitte" } },
    { id: 32, title: { de: "Leere Tour", en: "Empty tour" } },
  ],
  pages: [
    { id: 8, title: { de: "Impressum", en: "Imprint" } },
    { id: 9, title: { de: "Über uns", en: "About us" } },
  ],
};

/**
 * A search handler for `events` / `locations` / `tours` / `pages` that branches on the variables: with
 * `where.fullText.contains` it answers the items whose title (any language) contains the text, case-insensitive;
 * without it (a list query) all items. Answer `{ [key]: { [key]: [{ id, title }], totalCount } }`.
 */
export const searchHandler =
  (
    key: string,
    items: { id: number; title: Record<string, string> }[]
  ): GqlHandler =>
  (v) => {
    const text: unknown = sentVariables(v).where?.fullText?.contains;
    const hits =
      typeof text === "string"
        ? items.filter((i) =>
            Object.values(i.title).some((t) =>
              t.toLowerCase().includes(text.toLowerCase())
            )
          )
        : items;
    return { data: { [key]: { [key]: hits, totalCount: hits.length } } };
  };

/**
 * Apollo handlers for the DashBoard (homepage editor): `settings` (settingsQueryHandler), `settingsUpdate`
 * (→ `{ result: true }`), and the item searches `events`, `locations`, `tours`, `pages` (searchHandler over
 * HOMEPAGE_SEARCH_ITEMS). These names are also the list queries of the module Index screens: do not spread
 * them over another module's handlers.
 */
export function homepageHandlers(
  o: {
    homepage?: unknown[];
    settings?: unknown[];
    search?: Partial<typeof HOMEPAGE_SEARCH_ITEMS>;
  } = {}
): GqlHandlers {
  const items = { ...HOMEPAGE_SEARCH_ITEMS, ...o.search };
  return {
    settings: settingsQueryHandler(o),
    settingsUpdate: { data: { settingsUpdate: { result: true } } },
    events: searchHandler("events", items.events),
    locations: searchHandler("locations", items.locations),
    tours: searchHandler("tours", items.tours),
    pages: searchHandler("pages", items.pages),
  };
}

export const SETTINGS_INDEX_ROUTE = { route: "/settings", path: "/settings" };
export const SETTINGS_UPDATE_ROUTE = {
  route: "/settings/update",
  path: "/settings/update",
};
/** The DashBoard is the private home route `/` (App.tsx). */
export const HOMEPAGE_ROUTE = { route: "/", path: "/" };

/* ---------------------------------------------------------------- taxonomies ---- */

type Ml = Record<string, string>;
interface TaxonomyDef {
  id: number;
  name: Ml;
  slug: Ml;
  collectPrimaryTerm: boolean;
  modules: string[];
  terms: { id: number; name: Ml; slug: Ml }[];
}

const slugOf = (name: Ml): Ml =>
  Object.fromEntries(
    Object.entries(name).map(([l, n]) => [
      l,
      n
        .toLowerCase()
        .replace(/ä/g, "ae")
        .replace(/ö/g, "oe")
        .replace(/ü/g, "ue")
        .replace(/[^a-z0-9]+/g, "-"),
    ])
  );

/**
 * The taxonomies of the SPA fixtures: 1 (Event type, terms 1–3 = EVENT_TYPE), 10 (Type of institution, terms
 * 101–103, collects a primary term) and 11 (Audience, terms 111–112) as in `locationTaxonomies()`, 12 (Type of
 * organisation) and 13 (Accessibility) without terms.
 */
const TAXONOMIES: TaxonomyDef[] = [
  {
    id: EVENT_TYPE.taxonomyId,
    name: { de: "Veranstaltungsart", en: "Event type" },
    slug: { de: "veranstaltungsart", en: "event-type" },
    collectPrimaryTerm: false,
    modules: ["event"],
    terms: EVENT_TYPE.terms.map((t) => ({ ...t, slug: slugOf(t.name) })),
  },
  ...locationTaxonomies().map((t) => ({
    id: t.id as number,
    name: t.name as Ml,
    slug: t.slug as Ml,
    collectPrimaryTerm: t.collectPrimaryTerm as boolean,
    modules: ["location"],
    terms: (t.terms as { id: number; name: Ml; slug: Ml }[]).map((x) => ({
      ...x,
    })),
  })),
  {
    id: 12,
    name: { de: "Art der Organisation", en: "Type of organisation" },
    slug: { de: "art-der-organisation", en: "type-of-organisation" },
    collectPrimaryTerm: false,
    modules: ["location"],
    terms: [],
  },
  {
    id: 13,
    name: { de: "Barrierefreiheit", en: "Accessibility" },
    slug: { de: "barrierefreiheit", en: "accessibility" },
    collectPrimaryTerm: false,
    modules: ["location", "event"],
    terms: [],
  },
];

/** A taxonomy with terms (10) and one without (12). */
export const TAXONOMY_WITH_TERMS = 10;
export const TAXONOMY_WITHOUT_TERMS = 12;

const taxonomyDef = (id: number) => {
  const def = TAXONOMIES.find((t) => t.id === id);
  if (!def)
    throw new Error(
      `no taxonomy fixture with id ${id} (known: ${TAXONOMIES.map((t) => t.id).join(", ")})`
    );
  return def;
};

/** One row of core `taxonomiesQueryGQL` (Taxonomies Index, Settings' mapped taxonomies). `termCount` = its terms. */
export const taxonomyListItem = (
  id: number = TAXONOMY_WITH_TERMS,
  overrides: Record<string, unknown> = {}
) => {
  const d = taxonomyDef(id);
  return {
    id: d.id,
    name: d.name,
    slug: d.slug,
    hasIcons: false,
    hasReducedVisibility: false,
    hasColor: false,
    isRequired: false,
    collectPrimaryTerm: d.collectPrimaryTerm,
    termCount: d.terms.length,
    ...overrides,
  };
};

/** All taxonomies of the fixtures as list rows (1, 10, 11, 12, 13). */
export const taxonomyList = () => TAXONOMIES.map((t) => taxonomyListItem(t.id));

/** Core `taxonomyQueryGQL` (Taxonomy Update, CreateTerm): the list row plus `modules [{ id, key }]` and timestamps. */
export const taxonomyFixture = (
  id: number = TAXONOMY_WITH_TERMS,
  overrides: Record<string, unknown> = {}
) => ({
  ...taxonomyListItem(id),
  modules: taxonomyDef(id).modules.map((key) => ({
    id: defaultModules[key as keyof typeof defaultModules].id,
    key,
  })),
  ...STAMPS,
  ...overrides,
});

const termDef = (id: number) => {
  for (const t of TAXONOMIES) {
    const term = t.terms.find((x) => x.id === id);
    if (term) return { term, taxonomy: t };
  }
  throw new Error(`no term fixture with id ${id}`);
};

/** One row of core `termsQueryGQL` (Terms list). No icon, no colours (`color`/`colorDark` set but unused: `hasColor` false). */
export const termListItem = (
  id = 101,
  overrides: Record<string, unknown> = {}
) => {
  const { term } = termDef(id);
  return {
    id: term.id,
    name: term.name,
    slug: term.slug,
    iconKey: null,
    berlinDeKey: null,
    hasReducedVisibility: false,
    color: "#aa5566",
    colorDark: "#663344",
    ...overrides,
  };
};

/** Core `termQueryGQL` (UpdateTerm): the list row, timestamps and its `taxonomy`. */
export const termFixture = (
  id = 101,
  overrides: Record<string, unknown> = {},
  taxonomy: Record<string, unknown> = {}
) => {
  const t = termDef(id).taxonomy;
  return {
    ...termListItem(id),
    ...STAMPS,
    ...overrides,
    taxonomy: {
      id: t.id,
      name: t.name,
      slug: t.slug,
      hasIcons: false,
      hasReducedVisibility: false,
      hasColor: false,
      ...STAMPS,
      ...taxonomy,
    },
  };
};

/**
 * Apollo handlers for the Taxonomies screens (core `taxonomy*GQL` / `term*GQL`). Queries branch on the variables:
 * - `taxonomies` – the list (default `taxonomyList()`);
 * - `taxonomy` – `taxonomyFixture(sentVariables(v).id)` (null for an unknown id);
 * - `terms` – `{ taxonomy: { id, name, slug, hasColor }, terms: { terms, totalCount } }` of `v.taxonomyId`;
 * - `term` – `termFixture(sentVariables(v).id)` (null for an unknown id);
 * - `modules` – the `modules` field of the core settings queries (moduleRows());
 * - `taxonomyCreate` (→ id 99), `taxonomyUpdate` (echoes id), `termCreate` (→ id 98 with the sent taxonomyId),
 *   `termUpdate` (echoes id), `taxonomyDelete`/`termDelete` (→ `{ result: true }`).
 * The module checkboxes come from the Redux `modules` (renderWithProviders' `defaultModules`: location and event
 * have `withTaxonomies`). Replace any key by spreading.
 */
export function taxonomyHandlers(
  o: { list?: unknown[]; totalCount?: number } = {}
): GqlHandlers {
  const list = o.list ?? taxonomyList();
  const known = (id: unknown) => TAXONOMIES.some((t) => t.id === id);
  const knownTerm = (id: unknown) =>
    TAXONOMIES.some((t) => t.terms.some((x) => x.id === id));
  const echo = (v: GqlVariables) => ({
    name: sentVariables(v).data?.name ?? {},
    slug: sentVariables(v).data?.slug ?? {},
  });
  return {
    taxonomies: {
      data: {
        taxonomies: {
          taxonomies: list,
          totalCount: o.totalCount ?? list.length,
        },
      },
    },
    taxonomy: (v) => ({
      data: {
        taxonomy: known(v.id) ? taxonomyFixture(sentVariables(v).id) : null,
      },
    }),
    terms: (v) => {
      if (!known(v.taxonomyId))
        return {
          data: { taxonomy: null, terms: { terms: [], totalCount: 0 } },
        };
      const t = taxonomyDef(sentVariables(v).taxonomyId);
      const terms = t.terms.map((x) => termListItem(x.id));
      return {
        data: {
          taxonomy: { id: t.id, name: t.name, slug: t.slug, hasColor: false },
          terms: { terms, totalCount: terms.length },
        },
      };
    },
    term: (v) => ({
      data: { term: knownTerm(v.id) ? termFixture(sentVariables(v).id) : null },
    }),
    modules: { data: { modules: moduleRows() } },
    taxonomyCreate: (v) => ({
      data: {
        taxonomyCreate: {
          id: 99,
          ...echo(v),
          hasColor: !!sentVariables(v).data?.hasColor,
          collectPrimaryTerm: !!sentVariables(v).data?.collectPrimaryTerm,
          isRequired: !!sentVariables(v).data?.isRequired,
        },
      },
    }),
    taxonomyUpdate: (v) => ({
      data: {
        taxonomyUpdate: {
          id: v.id,
          ...echo(v),
          hasColor: !!sentVariables(v).data?.hasColor,
          collectPrimaryTerm: !!sentVariables(v).data?.collectPrimaryTerm,
          isRequired: !!sentVariables(v).data?.isRequired,
        },
      },
    }),
    taxonomyDelete: { data: { taxonomyDelete: { result: true } } },
    termCreate: (v) => ({
      data: {
        termCreate: {
          id: 98,
          ...echo(v),
          iconKey: sentVariables(v).data?.iconKey ?? null,
          berlinDeKey: sentVariables(v).data?.berlinDeKey ?? null,
          hasReducedVisibility: !!sentVariables(v).data?.hasReducedVisibility,
          color: sentVariables(v).data?.color ?? null,
          colorDark: sentVariables(v).data?.colorDark ?? null,
          taxonomyId: sentVariables(v).data?.taxonomyId,
        },
      },
    }),
    termUpdate: (v) => ({
      data: {
        termUpdate: {
          id: v.id,
          ...echo(v),
          iconKey: sentVariables(v).data?.iconKey ?? null,
          berlinDeKey: sentVariables(v).data?.berlinDeKey ?? null,
          hasReducedVisibility: !!sentVariables(v).data?.hasReducedVisibility,
          color: sentVariables(v).data?.color ?? null,
          colorDark: sentVariables(v).data?.colorDark ?? null,
        },
      },
    }),
    termDelete: { data: { termDelete: { result: true } } },
  };
}

export const TAXONOMY_INDEX_ROUTE = {
  route: "/taxonomies",
  path: "/taxonomies",
};
export const TAXONOMY_CREATE_ROUTE = {
  route: "/taxonomies/create",
  path: "/taxonomies/create",
};
export const taxonomyUpdateRoute = (id = TAXONOMY_WITH_TERMS) => ({
  route: `/taxonomies/update/${id}`,
  path: "/taxonomies/update/:id",
});
export const taxonomyTermsRoute = (taxId = TAXONOMY_WITH_TERMS) => ({
  route: `/taxonomies/${taxId}/terms`,
  path: "/taxonomies/:taxId/terms",
});
export const termCreateRoute = (taxId = TAXONOMY_WITH_TERMS) => ({
  route: `/taxonomies/${taxId}/create`,
  path: "/taxonomies/:taxId/create",
});
export const termUpdateRoute = (taxId = TAXONOMY_WITH_TERMS, id = 101) => ({
  route: `/taxonomies/${taxId}/update/${id}/`,
  path: "/taxonomies/:taxId/update/:id/",
});

/* --------------------------------------------------------------------- pages ---- */

/**
 * One page as returned by the Update screen's `page` query (Pages/Update.tsx). Default: id 8 (Impressum / Imprint),
 * owner editor (2), PUBLISHED, intro/content/metaDesc in both languages, hero image 801 (READY, alt text and credits
 * in both languages, `cropPosition: 1` = Top).
 */
export const pageFixture = (overrides: Record<string, unknown> = {}) => ({
  id: 8,
  title: { de: "Impressum", en: "Imprint" },
  slug: { de: "impressum", en: "imprint" },
  intro: { de: "<p>Anriss</p>", en: "<p>Intro</p>" },
  content: { de: "<p>Inhalt</p>", en: "<p>Content</p>" },
  metaDesc: { de: "Meta", en: "Meta en" },
  status: PublishStatus.PUBLISHED,
  ownerId: 2,
  heroImage: locationImage(801, { cropPosition: 1 }),
  ...STAMPS,
  ...overrides,
});

/** One row of the Index screen's `pages` query (core `pagesQueryGQL`). */
export const pageListItem = (overrides: Record<string, unknown> = {}) => ({
  id: 8,
  ownerId: 2,
  owner: { id: 2, firstName: "Editor", lastName: "Test" },
  heroImage: null,
  title: { de: "Impressum", en: "Imprint" },
  slug: { de: "impressum", en: "imprint" },
  status: PublishStatus.PUBLISHED,
  intro: { de: "<p>Anriss</p>", en: "<p>Intro</p>" },
  content: { de: "<p>Inhalt</p>", en: "<p>Content</p>" },
  ...overrides,
});

/**
 * Apollo handlers for the Pages screens: `page` (Update: `{ page, adminUsers }`), `pages` (Index list),
 * `pageCreate` (→ id 99), `pageUpdate` (echoes the id), `pageDelete` and `imageDelete` (→ `{ result: true }`).
 * The default page is PUBLISHED, so a save sends the cache-warming fetches: call `mockWindowFetch()`.
 * Replace any key by spreading.
 */
export function pageHandlers(
  o: {
    page?: Record<string, unknown> | null;
    list?: Record<string, unknown>[];
    totalCount?: number;
  } = {}
): GqlHandlers {
  const pageData = o.page === undefined ? pageFixture() : o.page;
  const list = o.list ?? [pageListItem()];
  const echo = (v: GqlVariables) => ({
    title: sentVariables(v).data?.title ?? {},
    slug: sentVariables(v).data?.slug ?? {},
    intro: sentVariables(v).data?.intro ?? {},
    content: sentVariables(v).data?.content ?? {},
  });
  return {
    page: { data: { page: pageData, adminUsers: LOCATION_ADMIN_USERS } },
    pages: {
      data: { pages: { pages: list, totalCount: o.totalCount ?? list.length } },
    },
    pageCreate: (v) => ({ data: { pageCreate: { id: 99, ...echo(v) } } }),
    pageUpdate: (v) => ({ data: { pageUpdate: { id: v.id, ...echo(v) } } }),
    pageDelete: { data: { pageDelete: { result: true } } },
    imageDelete: { data: { imageDelete: { result: true } } },
  };
}

export const PAGE_INDEX_ROUTE = { route: "/pages", path: "/pages" };
export const PAGE_CREATE_ROUTE = {
  route: "/pages/create",
  path: "/pages/create",
};
export const pageUpdateRoute = (id = 8) => ({
  route: `/pages/update/${id}`,
  path: "/pages/update/:id",
});

/* ---------------------------------------------------------- imports, exports ---- */

export type ImportExportType = "event" | "location";

const csvCol = (header: string, row: string, match: string) => ({
  header,
  row,
  match,
});

/**
 * A complete column mapping (every required column group assigned; Schedule import is enabled) – the same columns
 * as the existing import tests use.
 */
export const importMapping = (type: ImportExportType) =>
  type === "event"
    ? [
        csvCol("Titel", "Jazzabend", "title-de"),
        csvCol("ID", "e-1", "eventId"),
        csvCol("Beschreibung", "Ein Abend", "description-de"),
        csvCol("Art", "Konzert", "tax-event-type-1"),
        csvCol("Termine", "2030-05-01T10:00", "dates"),
      ]
    : [
        csvCol("Name", "Haus am See", "title-de"),
        csvCol("Beschreibung", "Ein Haus", "description-de"),
        csvCol("Art", "Museum", "tax-type-1"),
        csvCol("Strasse", "Unter den Linden", "street1"),
        csvCol("Nr", "1", "houseNumber"),
        csvCol("PLZ", "10117", "postCode"),
        csvCol("Ort", "Berlin", "city"),
      ];

/** The uploaded CSV of an import (`file` of `dataImportRead`). */
export const importFile = (
  type: ImportExportType,
  overrides: Record<string, unknown> = {}
) => ({
  id: 31,
  status: FileStatus.UPLOADED,
  meta: {
    originalFileName: `${type}s.csv`,
    originalFileUrl: `http://127.0.0.1:9/csv/2030/1/${type}s.csv`,
    mimeType: "text/csv",
    size: 1234,
  },
  ...overrides,
});

const IMPORT_TEXTS = {
  errors: [
    "Row 2: the number of columns does not match the header",
    "Row 5: the date '2030-13-01' is not valid",
  ],
  warnings: ["Row 3: unknown term 'Jazz' ignored", "Row 4: no English title"],
  log: ["Import started", "Processed 5 rows", "Import finished"],
};

/**
 * One import as `dataImportRead` returns it (id 7, title "<Type> import"). Per status:
 * - CREATED: no file, no mapping, empty lists;
 * - ASSIGN: file 31 and the complete `importMapping(type)`, empty lists;
 * - PROCESS: file, mapping, empty lists; PROCESSING: file, mapping, first log line;
 * - PROCESSED: file, mapping, warnings and log;
 * - ERROR: file, mapping, errors, warnings and log.
 * `errors`, `warnings` and `log` are always arrays (the form reads `.length`). Override any field.
 */
export const importFixture = (
  type: ImportExportType,
  status: DataImportStatus = DataImportStatus.ASSIGN,
  overrides: Record<string, unknown> = {}
) => {
  const created = status === DataImportStatus.CREATED;
  return {
    id: 7,
    title: type === "event" ? "Event import" : "Location import",
    status,
    file: created ? null : importFile(type),
    mapping: created ? [] : importMapping(type),
    errors: status === DataImportStatus.ERROR ? [...IMPORT_TEXTS.errors] : [],
    warnings: [DataImportStatus.PROCESSED, DataImportStatus.ERROR].includes(
      status
    )
      ? [...IMPORT_TEXTS.warnings]
      : [],
    log:
      status === DataImportStatus.PROCESSING
        ? IMPORT_TEXTS.log.slice(0, 1)
        : [DataImportStatus.PROCESSED, DataImportStatus.ERROR].includes(status)
          ? [...IMPORT_TEXTS.log]
          : [],
    ...STAMPS,
    ...overrides,
  };
};

/** An automated import (e.g. the berlin.de calendar): PROCESSED, no file, no mapping, a log. */
export const automatedImportFixture = (
  type: ImportExportType,
  overrides: Record<string, unknown> = {}
) =>
  importFixture(type, DataImportStatus.PROCESSED, {
    title: "Automated import",
    file: null,
    mapping: [],
    warnings: [],
    log: [
      "Automated import started",
      "Imported 12 events",
      "Automated import finished",
    ],
    ...overrides,
  });

/** One row of the import list (`dataImports`): id, title, status, warnings, errors, updatedAt. */
export const importListItem = (overrides: Record<string, unknown> = {}) => ({
  id: 7,
  title: "Import",
  status: DataImportStatus.ASSIGN,
  warnings: [],
  errors: [],
  updatedAt: STAMPS.updatedAt,
  ...overrides,
});

/**
 * One export as `dataExportRead` returns it (id 9, lang "en"). PROCESSED: an `.xlsx` file with a download URL;
 * ERROR: errors and log, no file; other statuses: no file, empty lists.
 */
export const exportFixture = (
  type: ImportExportType,
  status: DataExportStatus = DataExportStatus.PROCESSED,
  overrides: Record<string, unknown> = {}
) => ({
  id: 9,
  title: type === "event" ? "Event export" : "Location export",
  type,
  lang: "en",
  status,
  meta: {},
  errors:
    status === DataExportStatus.ERROR
      ? ["The export could not be written"]
      : [],
  log:
    status === DataExportStatus.ERROR
      ? ["Export started", "Export failed"]
      : status === DataExportStatus.PROCESSED
        ? ["Export started", "Export finished"]
        : [],
  file:
    status === DataExportStatus.PROCESSED
      ? {
          id: 44,
          status: FileStatus.UPLOADED,
          meta: {
            originalFileName: `${type}-export.xlsx`,
            originalFileUrl: `http://127.0.0.1:9/exports/${type}-export.xlsx`,
          },
        }
      : null,
  ...STAMPS,
  ...overrides,
});

/** One row of the export list (`dataExports`): id, title, status, updatedAt. */
export const exportListItem = (overrides: Record<string, unknown> = {}) => ({
  id: 9,
  title: "Export",
  status: DataExportStatus.PROCESSED,
  updatedAt: STAMPS.updatedAt,
  ...overrides,
});

/**
 * Apollo handlers for the import and export screens of Events or Locations (core `dataImport*GQL`, `dataExport*GQL`):
 * `dataImportRead` (default `importFixture(type, ASSIGN)`), `dataImports` (list), `dataImportCreate` (→ id 99,
 * CREATED, with the sent title), `dataImportUpdate` (echoes id, title, mapping, status), `dataImportDelete` and
 * `dataImportFileDelete` (→ `{ result: true }`), `dataExportRead` (default `exportFixture(type, PROCESSED)`),
 * `dataExports` (list), `dataExportCreate` (→ id 99), `dataExportUpdate` (echoes id), `dataExportDelete`.
 * Replace any key by spreading.
 */
export function importHandlers(
  o: {
    type?: ImportExportType;
    import?: Record<string, unknown> | null;
    list?: Record<string, unknown>[];
    export?: Record<string, unknown> | null;
    exports?: Record<string, unknown>[];
  } = {}
): GqlHandlers {
  const type = o.type ?? "event";
  const imp = o.import === undefined ? importFixture(type) : o.import;
  const exp = o.export === undefined ? exportFixture(type) : o.export;
  const list = o.list ?? [importListItem()];
  const exports = o.exports ?? [exportListItem()];
  const ok = (name: string) => ({ data: { [name]: { result: true } } });
  return {
    dataImportRead: { data: { dataImportRead: imp } },
    dataImports: {
      data: { dataImports: { dataImports: list, totalCount: list.length } },
    },
    dataImportCreate: (v) => ({
      data: {
        dataImportCreate: {
          id: 99,
          title: sentVariables(v).data?.title,
          log: [],
          errors: [],
          mapping: [],
          status: DataImportStatus.CREATED,
        },
      },
    }),
    dataImportUpdate: (v) => ({
      data: {
        dataImportUpdate: {
          id: v.id,
          title: sentVariables(v).data?.title,
          log: [],
          errors: [],
          mapping: sentVariables(v).data?.mapping ?? [],
          status: sentVariables(v).data?.status,
        },
      },
    }),
    dataImportDelete: ok("dataImportDelete"),
    dataImportFileDelete: ok("dataImportFileDelete"),
    dataExportRead: { data: { dataExportRead: exp } },
    dataExports: {
      data: {
        dataExports: { dataExports: exports, totalCount: exports.length },
      },
    },
    dataExportCreate: (v) => ({
      data: {
        dataExportCreate: {
          id: 99,
          title: sentVariables(v).data?.title,
          log: [],
          errors: [],
          meta: sentVariables(v).data?.meta ?? {},
          status: sentVariables(v).data?.status,
        },
      },
    }),
    dataExportUpdate: (v) => ({
      data: {
        dataExportUpdate: {
          id: v.id,
          title: sentVariables(v).data?.title,
          log: [],
          errors: [],
          meta: sentVariables(v).data?.meta ?? {},
          status: sentVariables(v).data?.status,
        },
      },
    }),
    dataExportDelete: ok("dataExportDelete"),
  };
}

export const importIndexRoute = (type: ImportExportType) => ({
  route: `/${type}s/import`,
  path: `/${type}s/import`,
});
export const importCreateRoute = (type: ImportExportType) => ({
  route: `/${type}s/import/create`,
  path: `/${type}s/import/create`,
});
export const importUpdateRoute = (type: ImportExportType, id = 7) => ({
  route: `/${type}s/import/${id}`,
  path: `/${type}s/import/:id`,
});
export const exportsRoute = (type: ImportExportType) => ({
  route: `/${type}s/exports`,
  path: `/${type}s/exports`,
});
export const exportRoute = (type: ImportExportType, id = 9) => ({
  route: `/${type}s/export/${id}`,
  path: `/${type}s/export/:id`,
});
