/**
 * GraphQL documents and payload builders for the Tour API tests.
 *
 * - Core documents (`tourCreateMutationGQL`, `tourUpdateMutationGQL`, `tourDeleteMutationGQL`,
 *   `toursQueryGQL`, `tourQueryGQL`) are imported from @culturemap/core unchanged.
 * - The local query of `apps/backend/src/modules/Tours/Update.tsx` is copied verbatim (keep it in
 *   sync with the SPA).
 * - `createPayload()` / `updatePayload()` build the variables in the shape Create.tsx and
 *   Update.tsx (`onSubmit`) send them: every multilingual field as an object holding only the
 *   non-empty languages (`{}` when all are empty), `owner.connect`, `status`, `orderNumber`,
 *   `path` (Create: always `{}`), and on update the hero image as
 *   `{ connect, update: { cropPosition, alt_*, credits_* } }`. JSON inputs are always variables.
 * - `formStateOf(id)` reads what Update.tsx would load for a tour from the test DB.
 */
import { print } from "graphql";
import {
  tourCreateMutationGQL,
  tourDeleteMutationGQL,
  tourQueryGQL,
  toursQueryGQL,
  tourUpdateMutationGQL,
} from "@culturemap/core";
import { testDb } from "../../support/db";

export const TOUR_CREATE = print(tourCreateMutationGQL);
export const TOUR_UPDATE = print(tourUpdateMutationGQL);
export const TOUR_DELETE = print(tourDeleteMutationGQL);
export const TOURS_QUERY = print(toursQueryGQL);
export const TOUR_QUERY = print(tourQueryGQL);

/** Copied from apps/backend/src/modules/Tours/Update.tsx (`tourAndContentAuthorsQueryGQL`). */
export const TOUR_UPDATE_SCREEN_QUERY = /* GraphQL */ `
  query tour($id: Int!) {
    tour(id: $id) {
      id
      title
      slug
      orderNumber
      distance
      duration
      teaser
      description
      metaDesc
      ownerId
      status
      path
      heroImage {
        id
        meta
        status
        alt
        credits
        cropPosition
      }
      tourStopCount
      tourStops {
        id
        title
        number

        location {
          title
          lat
          lng
        }
      }
      createdAt
      updatedAt
    }
    adminUsers(roles: ["administrator", "editor", "contributor"]) {
      id
      firstName
      lastName
    }
  }
`;

/** Test-only: list ids, owners, statuses and the count. */
export const TOURS_IDS_QUERY = /* GraphQL */ `
  query tours($where: JSON, $orderBy: JSON, $pageIndex: Int, $pageSize: Int) {
    tours(where: $where, orderBy: $orderBy, pageIndex: $pageIndex, pageSize: $pageSize) {
      totalCount
      tours { id status ownerId }
    }
  }
`;

/** Test-only: a tour by slug (as the public frontend asks), with its stops. */
export const TOUR_BY_SLUG_QUERY = /* GraphQL */ `
  query tour($slug: String) {
    tour(slug: $slug) {
      id
      title
      slug
      tourStopCount
      tourStops { id number location { id } }
    }
  }
`;

/** Test-only: every multilingual field and the path of a tour by id. */
export const TOUR_FIELDS_QUERY = /* GraphQL */ `
  query tour($id: Int!) {
    tour(id: $id) { id status ownerId title slug duration distance teaser description metaDesc path }
  }
`;

export type ML = { de?: string; en?: string };
const MULTI_LANG = [
  "title",
  "slug",
  "duration",
  "distance",
  "teaser",
  "description",
  "metaDesc",
] as const;
type MultiLangField = (typeof MULTI_LANG)[number];

export interface HeroImageForm {
  id: number;
  alt?: ML;
  credits?: ML;
  cropPosition?: number;
}

export interface TourForm {
  ownerId: number;
  status: number;
  orderNumber: number;
  title: ML;
  slug: ML;
  duration?: ML;
  distance?: ML;
  teaser?: ML;
  description?: ML;
  metaDesc?: ML;
  path?: unknown;
  heroImage?: HeroImageForm;
}

/** `multiLangRHFormDataToJson`: every field is sent; a language only when its value is truthy. */
const multiLang = (o: Partial<Record<MultiLangField, ML>>) =>
  Object.fromEntries(
    MULTI_LANG.map((field) => {
      const v = o[field] ?? {};
      return [
        field,
        Object.fromEntries(
          (["de", "en"] as const).filter((l) => v[l]).map((l) => [l, v[l]])
        ),
      ];
    })
  );

/** Variables (`data`) of `tourCreate` as Create.tsx sends them (always DRAFT, owner = the logged-in user, path {}). */
export const createPayload = (
  o: Omit<TourForm, "status" | "orderNumber" | "path" | "heroImage"> & {
    orderNumber?: number;
  }
) => ({
  owner: { connect: { id: o.ownerId } },
  status: 1,
  orderNumber: o.orderNumber ?? 1,
  ...multiLang(o),
  path: {},
});

/** Variables (`data`) of `tourUpdate` as Update.tsx sends them. */
export const updatePayload = (o: TourForm) => ({
  ...multiLang(o),
  status: o.status,
  orderNumber: o.orderNumber,
  path: o.path ?? {},
  ...(o.heroImage
    ? {
        heroImage: {
          connect: { id: o.heroImage.id },
          update: {
            cropPosition: o.heroImage.cropPosition ?? 0,
            alt_de: o.heroImage.alt?.de ?? "",
            alt_en: o.heroImage.alt?.en ?? "",
            credits_de: o.heroImage.credits?.de ?? "",
            credits_en: o.heroImage.credits?.en ?? "",
          },
        },
      }
    : {}),
  owner: { connect: { id: o.ownerId } },
});

/** The form state Update.tsx would load for tour `id`, read from the test DB. */
export const formStateOf = async (id: number): Promise<TourForm> => {
  const t = await testDb().tour.findUnique({
    where: { id },
    include: { heroImage: true },
  });
  if (!t) throw new Error(`tour ${id} not found in test DB`);
  const ml = (de: string | null, en: string | null): ML => ({
    de: de ?? "",
    en: en ?? "",
  });
  return {
    ownerId: t.ownerId,
    status: t.status,
    orderNumber: t.orderNumber,
    title: ml(t.title_de, t.title_en),
    slug: ml(t.slug_de, t.slug_en),
    duration: ml(t.duration_de, t.duration_en),
    distance: ml(t.distance_de, t.distance_en),
    teaser: ml(t.teaser_de, t.teaser_en),
    description: ml(t.description_de, t.description_en),
    metaDesc: ml(t.metaDesc_de, t.metaDesc_en),
    path: t.path,
    ...(t.heroImage
      ? {
          heroImage: {
            id: t.heroImage.id,
            alt: { de: t.heroImage.alt_de, en: t.heroImage.alt_en },
            credits: { de: t.heroImage.credits_de, en: t.heroImage.credits_en },
            cropPosition: t.heroImage.cropPosition,
          },
        }
      : {}),
  };
};

/** Ids of a GraphQL list result, sorted. */
export const idsOf = (items: { id: number }[] | null | undefined): number[] =>
  (items ?? []).map((i) => i.id).sort((a, b) => a - b);
