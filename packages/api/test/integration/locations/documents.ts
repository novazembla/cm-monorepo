/**
 * GraphQL documents and payload builders for the Location API tests.
 *
 * - Core documents (`locationCreateMutationGQL`, `locationUpdateMutationGQL`,
 *   `locationDeleteMutationGQL`) are imported from @culturemap/core unchanged.
 * - The inline queries of `apps/backend/src/modules/Locations/Index.tsx` and `Update.tsx` are
 *   copied verbatim (keep them in sync with the SPA).
 * - `createPayload()` / `updatePayload()` build the variables in the shape Create.tsx and
 *   Update.tsx (`onSubmit`) send them: multilingual fields only with non-empty languages,
 *   `address` / `contactInfo` / `socialMedia` picked from the form, terms as `connect` (create)
 *   or `set` (update), the hero image as `{ connect, update: { cropPosition, alt_*, credits_* } }`,
 *   gallery images as `{ set, update: [{ where, data: { orderNumber, alt_*, credits_* } }] }`.
 *   JSON inputs are always sent as variables.
 * - `formStateOf(id)` reads what Update.tsx would load for a location from the test DB.
 */
import {
  locationCreateMutationGQL,
  locationDeleteMutationGQL,
  locationUpdateMutationGQL,
} from "@culturemap/core";
import { testDb } from "../../support/db";

export {
  locationCreateMutationGQL,
  locationDeleteMutationGQL,
  locationUpdateMutationGQL,
};

/** Copied from apps/backend/src/modules/Locations/Index.tsx (`locationsQueryGQL`). */
export const LOCATIONS_INDEX_QUERY = /* GraphQL */ `
  query locations(
    $where: JSON
    $orderBy: JSON
    $pageIndex: Int
    $pageSize: Int
  ) {
    locations(
      where: $where
      orderBy: $orderBy
      pageIndex: $pageIndex
      pageSize: $pageSize
    ) {
      locations {
        id
        ownerId
        title
        slug
        status
        description
        updatedAt
      }
      totalCount
    }
    moduleTaxonomies(key: "location") {
      id
      name
      slug
      isRequired
      collectPrimaryTerm
      terms {
        id
        slug
        name
      }
    }
  }
`;

/** Copied from apps/backend/src/modules/Locations/Update.tsx (`locationAndContentAuthorsQueryGQL`). */
export const LOCATION_UPDATE_SCREEN_QUERY = /* GraphQL */ `
  query location($id: Int!) {
    location(id: $id) {
      id
      title
      slug
      description
      metaDesc
      address
      contactInfo
      accessibilityInformation
      socialMedia
      geoCodingInfo
      meta
      offers
      lat
      lng
      eventLocationId
      agency
      status
      ownerId

      createdAt
      updatedAt
      terms {
        id
        name
        slug
      }
      primaryTerms {
        id
        name
        slug
      }
      events {
        id
        title
      }
      images {
        id
        meta
        status
        alt
        credits
      }
      heroImage {
        id
        meta
        status
        alt
        credits
        cropPosition
      }
    }
    adminUsers(roles: ["administrator", "editor", "contributor"]) {
      id
      firstName
      lastName
    }
    moduleTaxonomies(key: "location") {
      id
      name
      slug
      isRequired
      collectPrimaryTerm
      terms {
        id
        slug
        name
      }
    }
  }
`;

/** Test-only: list ids and count. */
export const LOCATIONS_IDS_QUERY = /* GraphQL */ `
  query locations($where: JSON, $orderBy: JSON, $pageIndex: Int, $pageSize: Int) {
    locations(where: $where, orderBy: $orderBy, pageIndex: $pageIndex, pageSize: $pageSize) {
      totalCount
      locations { id status ownerId }
    }
  }
`;

/** Test-only: list with relations. */
export const LOCATIONS_WITH_RELATIONS_QUERY = /* GraphQL */ `
  query locations($where: JSON) {
    locations(where: $where) {
      locations {
        id
        terms { id name }
        primaryTerms { id name }
        heroImage { id cropPosition alt }
      }
    }
  }
`;

/** Test-only: a location by slug (as the public frontend asks). */
export const LOCATION_BY_SLUG_QUERY = /* GraphQL */ `
  query location($slug: String) {
    location(slug: $slug) { id title slug }
  }
`;

/** Test-only: a location's events with their dates and its meta. */
export const LOCATION_EVENTS_QUERY = /* GraphQL */ `
  query location($id: Int!) {
    location(id: $id) {
      id
      events { id dates { date begin end } }
    }
  }
`;

export const LOCATION_FIELDS_QUERY = /* GraphQL */ `
  query location($id: Int!) {
    location(id: $id) { id title offers accessibilityInformation meta }
  }
`;

/** The public suggestion mutation as the frontend calls it. */
export const LOCATION_SUGGESTION = /* GraphQL */ `
  mutation suggestion($data: LocationSuggestionInput!) {
    suggestion(data: $data) { id status ownerId lat lng meta }
  }
`;

export const GEOCODE_QUERY = /* GraphQL */ `
  query geocode($q: String!) {
    geocode(q: $q) { geojson count }
  }
`;

export type ML = { de?: string; en?: string };
const MULTI_LANG = [
  "title",
  "slug",
  "description",
  "offers",
  "accessibilityInformation",
  "metaDesc",
] as const;
type MultiLangField = (typeof MULTI_LANG)[number];

export interface ImageForm {
  id: number;
  alt?: ML;
  credits?: ML;
  cropPosition?: number;
}

export interface LocationForm {
  ownerId: number;
  status: number;
  title: ML;
  slug: ML;
  description?: ML;
  offers?: ML;
  accessibilityInformation?: ML;
  metaDesc?: ML;
  lat?: number | null;
  lng?: number | null;
  eventLocationId?: number | null;
  agency?: string | null;
  geoCodingInfo?: unknown;
  address?: Record<string, string>;
  contactInfo?: Record<string, string>;
  socialMedia?: Record<string, string>;
  termIds?: number[];
  primaryTermIds?: number[];
  heroImage?: ImageForm;
  images?: ImageForm[];
}

const ADDRESS_KEYS = [
  "co",
  "street1",
  "street2",
  "houseNumber",
  "city",
  "postCode",
];
const CONTACT_KEYS = ["email1", "email2", "phone1", "phone2"];
const SOCIAL_KEYS = ["facebook", "twitter", "instagram", "youtube", "website"];

const pickAll = (src: Record<string, string> | undefined, keys: string[]) =>
  Object.fromEntries(keys.map((k) => [k, src?.[k] ?? ""]));

/** `multiLangRHFormDataToJson`: a language is sent only when its value is truthy. */
const multiLang = (o: LocationForm) =>
  Object.fromEntries(
    MULTI_LANG.map((field: MultiLangField) => {
      const v = (o[field] ?? {}) as ML;
      return [
        field,
        Object.fromEntries(
          (["de", "en"] as const).filter((l) => v[l]).map((l) => [l, v[l]])
        ),
      ];
    })
  );

const imageMeta = (img: ImageForm) => ({
  alt_de: img.alt?.de ?? "",
  alt_en: img.alt?.en ?? "",
  credits_de: img.credits?.de ?? "",
  credits_en: img.credits?.en ?? "",
});

/** Variables of `locationCreate` as Create.tsx sends them (always DRAFT, owner = the logged-in user). */
export const createPayload = (
  o: Omit<LocationForm, "status"> & { status?: number }
) => {
  const terms = [
    ...new Set([...(o.termIds ?? []), ...(o.primaryTermIds ?? [])]),
  ];
  return {
    owner: { connect: { id: o.ownerId } },
    lat: o.lat ?? undefined,
    lng: o.lng ?? undefined,
    status: o.status ?? 1,
    eventLocationId: o.eventLocationId ?? undefined,
    agency: o.agency ?? undefined,
    terms: { connect: terms.map((id) => ({ id })) },
    ...(o.primaryTermIds?.length
      ? { primaryTerms: { connect: o.primaryTermIds.map((id) => ({ id })) } }
      : {}),
    address: pickAll(o.address, ADDRESS_KEYS),
    contactInfo: pickAll(o.contactInfo, CONTACT_KEYS),
    socialMedia: pickAll(o.socialMedia, SOCIAL_KEYS),
    ...multiLang(o as LocationForm),
  };
};

/** Variables (`data`) of `locationUpdate` as Update.tsx sends them. */
export const updatePayload = (o: LocationForm) => {
  const terms = [
    ...new Set([...(o.termIds ?? []), ...(o.primaryTermIds ?? [])]),
  ];
  return {
    owner: { connect: { id: o.ownerId } },
    status: o.status,
    lat: o.lat ?? undefined,
    lng: o.lng ?? undefined,
    eventLocationId: o.eventLocationId ?? undefined,
    agency: o.agency ?? undefined,
    geoCodingInfo: o.geoCodingInfo,
    terms: { set: terms.map((id) => ({ id })) },
    ...(o.primaryTermIds?.length
      ? { primaryTerms: { set: o.primaryTermIds.map((id) => ({ id })) } }
      : {}),
    address: pickAll(o.address, ADDRESS_KEYS),
    contactInfo: pickAll(o.contactInfo, CONTACT_KEYS),
    socialMedia: pickAll(o.socialMedia, SOCIAL_KEYS),
    ...(o.heroImage
      ? {
          heroImage: {
            connect: { id: o.heroImage.id },
            update: {
              cropPosition: o.heroImage.cropPosition ?? 0,
              ...imageMeta(o.heroImage),
            },
          },
        }
      : {}),
    ...(o.images?.length
      ? {
          images: {
            set: o.images.map((img) => ({ id: img.id })),
            update: o.images.map((img, index) => ({
              where: { id: img.id },
              data: { orderNumber: index, ...imageMeta(img) },
            })),
          },
        }
      : {}),
    ...multiLang(o),
  };
};

/** The form state Update.tsx would load for location `id`, read from the test DB. */
export const formStateOf = async (id: number): Promise<LocationForm> => {
  const l = await testDb().location.findUnique({
    where: { id },
    include: {
      terms: true,
      primaryTerms: true,
      heroImage: true,
      images: { orderBy: { orderNumber: "asc" } },
    },
  });
  if (!l) throw new Error(`location ${id} not found in test DB`);
  const ml = (de: string | null, en: string | null): ML => ({
    de: de ?? "",
    en: en ?? "",
  });
  const img = (i: {
    id: number;
    alt_de: string;
    alt_en: string;
    credits_de: string;
    credits_en: string;
    cropPosition: number;
  }): ImageForm => ({
    id: i.id,
    alt: { de: i.alt_de, en: i.alt_en },
    credits: { de: i.credits_de, en: i.credits_en },
    cropPosition: i.cropPosition,
  });
  return {
    ownerId: l.ownerId,
    status: l.status,
    title: ml(l.title_de, l.title_en),
    slug: ml(l.slug_de, l.slug_en),
    description: ml(l.description_de, l.description_en),
    offers: ml(l.offers_de, l.offers_en),
    accessibilityInformation: ml(
      l.accessibilityInformation_de,
      l.accessibilityInformation_en
    ),
    metaDesc: ml(l.metaDesc_de, l.metaDesc_en),
    lat: l.lat,
    lng: l.lng,
    eventLocationId: l.eventLocationId,
    agency: l.agency,
    geoCodingInfo: l.geoCodingInfo,
    address: (l.address ?? {}) as Record<string, string>,
    contactInfo: (l.contactInfo ?? {}) as Record<string, string>,
    socialMedia: (l.socialMedia ?? {}) as Record<string, string>,
    termIds: l.terms.map((t) => t.id),
    primaryTermIds: l.primaryTerms.map((t) => t.id),
    ...(l.heroImage ? { heroImage: img(l.heroImage) } : {}),
    ...(l.images.length ? { images: l.images.map(img) } : {}),
  };
};

/** Ids of a GraphQL list result, sorted. */
export const idsOf = (items: { id: number }[] | null | undefined): number[] =>
  (items ?? []).map((i) => i.id).sort((a, b) => a - b);

/** "YYYY-MM-DD" of today + `offset` days in Berlin. */
export const berlinDay = (offset: number): string =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Berlin",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(Date.now() + offset * 86_400_000));
