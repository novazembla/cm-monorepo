// fallow-ignore-file duplicate-export -- the location documents build the payloads of the other module with the same names
/**
 * WP1 – GraphQL documents and payload builders for the Event API tests (test plan Appendix A).
 *
 * - Core documents (`eventCreateMutationGQL`, `eventUpdateMutationGQL`, `eventDeleteMutationGQL`,
 *   `eventsSearchGQL`) are imported from @culturemap/core unchanged.
 * - The inline queries of `apps/backend/src/modules/Events/Index.tsx` and `Update.tsx` are copied
 *   verbatim (keep them in sync with the SPA).
 * - `createPayload()` / `updatePayload()` build the variables exactly in the shape
 *   Create.tsx (`onSubmit`, ~line 164) and Update.tsx (`onSubmit`, ~line 321) send them.
 *   JSON inputs are always sent as variables (02 §1.2).
 */
import {
  eventCreateMutationGQL,
  eventDeleteMutationGQL,
  eventUpdateMutationGQL,
  eventsSearchGQL,
} from "@culturemap/core";

export {
  eventCreateMutationGQL,
  eventDeleteMutationGQL,
  eventUpdateMutationGQL,
  eventsSearchGQL,
};

/** Copied from apps/backend/src/modules/Events/Index.tsx (`eventsQueryGQL`). */
export const EVENTS_INDEX_QUERY = /* GraphQL */ `
  query events($where: JSON, $orderBy: JSON, $pageIndex: Int, $pageSize: Int) {
    events(
      where: $where
      orderBy: $orderBy
      pageIndex: $pageIndex
      pageSize: $pageSize
    ) {
      events {
        id
        ownerId
        title
        slug
        status
        description
        isFree
        isImported
        meta
        updatedAt
        dates {
          id
          date
          begin
          end
        }
      }
      totalCount
    }
    moduleTaxonomies(key: "event") {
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

/** Copied from apps/backend/src/modules/Events/Update.tsx (`eventAndContentAuthorsQueryGQL`). */
export const EVENT_UPDATE_SCREEN_QUERY = /* GraphQL */ `
  query event($id: Int!) {
    event(id: $id) {
      id
      title
      slug
      description
      metaDesc
      status
      address
      organiser
      isFree
      ticketFee
      isImported
      meta
      socialMedia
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
      dates {
        id
        date
        begin
        end
      }
      locations {
        id
        title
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
    moduleTaxonomies(key: "event") {
      id
      name
      collectPrimaryTerm
      isRequired
      terms {
        id
        name
      }
    }
  }
`;

/** Test-only: list with relations (E11). */
export const EVENTS_WITH_RELATIONS_QUERY = /* GraphQL */ `
  query events($where: JSON, $orderBy: JSON) {
    events(where: $where, orderBy: $orderBy) {
      totalCount
      events {
        id
        dates { id date begin end }
        terms { id name }
        primaryTerms { id name }
        locations { id title }
      }
    }
  }
`;

/** Test-only: `event` by slug / id / without args (E13–E15, E34). */
export const EVENT_BY_SLUG_QUERY = /* GraphQL */ `
  query event($slug: String) {
    event(slug: $slug) { id title slug status }
  }
`;
export const EVENT_NO_ARGS_QUERY = /* GraphQL */ `
  query event {
    event { id title status }
  }
`;
export const EVENT_HERO_QUERY = /* GraphQL */ `
  query event($id: Int!) {
    event(id: $id) { id heroImage { id status } }
  }
`;

export const IMAGE_DELETE_MUTATION = /* GraphQL */ `
  mutation imageDelete($id: Int!) {
    imageDelete(id: $id) { result }
  }
`;

/** Public suggestion form (the frontend document is not in this repo; fields of `Location` as declared). */
export const EVENT_SUGGESTION_MUTATION = /* GraphQL */ `
  mutation eventSuggestion($data: EventSuggestionInput!) {
    eventSuggestion(data: $data) { id status ownerId title }
  }
`;

export const MODULE_TAXONOMIES_QUERY = /* GraphQL */ `
  query moduleTaxonomies {
    moduleTaxonomies(key: "event") {
      id
      name
      slug
      isRequired
      collectPrimaryTerm
      terms { id name slug }
    }
  }
`;

export const ADMIN_USERS_QUERY = /* GraphQL */ `
  query adminUsers {
    adminUsers(roles: ["administrator", "editor", "contributor"]) { id firstName lastName }
  }
`;

/** One SPA date row: Date objects in the form, ISO strings on the wire. */
export interface DateRow {
  id?: number;
  date: string;
  begin: string;
  end: string;
}

/** Berlin wall-time day + times -> the ISO strings the SPA sends (Date#toJSON). */
export const dateRow = (
  berlinFn: (s: string) => Date,
  day: string,
  begin = "10:00",
  end = "18:00",
  id?: number
): DateRow => ({
  ...(id !== undefined ? { id } : {}),
  date: berlinFn(`${day} 00:00`).toISOString(),
  begin: berlinFn(`${day} ${begin}`).toISOString(),
  end: berlinFn(`${day} ${end}`).toISOString(),
});

export interface CreateOptions {
  ownerId: number;
  title?: { de: string; en: string };
  slugDe?: string;
  description?: { de: string; en: string };
  metaDesc?: { de: string; en: string };
  dates?: DateRow[];
  termIds?: number[];
  locationId?: number;
  status?: number;
  isImported?: boolean;
  address?: string;
  organiser?: string;
  isFree?: boolean;
  ticketFee?: string;
  socialMedia?: { facebook?: string; instagram?: string; website?: string };
}

/** Variables `data` exactly as Create.tsx builds them (status DRAFT, slug.en = slug.de + "-en", isImported false). */
export const createPayload = (o: CreateOptions): Record<string, unknown> => {
  const slugDe = o.slugDe ?? "neues-event";
  return {
    owner: { connect: { id: o.ownerId } },
    ...(o.locationId ? { locations: { connect: { id: o.locationId } } } : {}),
    dates: { create: o.dates ?? [] },
    address: o.address ?? "",
    organiser: o.organiser ?? "",
    isFree: o.isFree ?? false,
    ticketFee: o.ticketFee ?? "",
    isImported: o.isImported ?? false,
    // lat/lng: Create.tsx sends newData.lat/lng, which the Events form never sets (undefined -> dropped by JSON)
    status: o.status ?? 1, // PublishStatus.DRAFT
    terms: { connect: (o.termIds ?? []).map((id) => ({ id })) },
    socialMedia: o.socialMedia ?? {},
    title: o.title ?? { de: "Neues Event", en: "New event" },
    slug: { de: slugDe, en: `${slugDe}-en` },
    description: o.description ?? { de: "", en: "" },
    metaDesc: o.metaDesc ?? { de: "", en: "" },
  };
};

/** One gallery image as the form holds it: its id and texts, in gallery order. */
export interface GalleryImageForm {
  id: number;
  alt?: { de: string; en: string };
  credits?: { de: string; en: string };
}

export interface UpdateOptions {
  ownerId: number;
  status: number;
  title: { de: string; en: string };
  slug: { de: string; en: string };
  description?: { de: string; en: string };
  metaDesc?: { de: string; en: string };
  dates?: DateRow[];
  termIds?: number[];
  locationId?: number;
  isImported?: boolean;
  address?: string;
  organiser?: string;
  isFree?: boolean;
  ticketFee?: string;
  socialMedia?: { facebook?: string; instagram?: string; website?: string };
  heroImage?: {
    id: number;
    cropPosition?: number;
    alt?: { de: string; en: string };
    credits?: { de: string; en: string };
  };
  /** the gallery, sent as `set` plus `update` of texts and order, as a location's form does */
  images?: GalleryImageForm[];
}

/** Variables `data` exactly as Update.tsx builds them. */
export const updatePayload = (o: UpdateOptions): Record<string, unknown> => ({
  owner: { connect: { id: o.ownerId } },
  ...(o.locationId
    ? { locations: { set: { id: o.locationId } } }
    : { locations: { set: [] } }),
  address: o.address ?? "",
  organiser: o.organiser ?? "",
  isFree: o.isFree ?? false,
  ticketFee: o.ticketFee ?? "",
  isImported: o.isImported ?? false,
  dates: o.dates ?? [],
  status: o.status,
  socialMedia: o.socialMedia ?? {},
  terms: { set: (o.termIds ?? []).map((id) => ({ id })) },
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
  ...(o.images?.length
    ? {
        images: {
          set: o.images.map((img) => ({ id: img.id })),
          update: o.images.map((img, index) => ({
            where: { id: img.id },
            data: {
              orderNumber: index,
              alt_de: img.alt?.de ?? "",
              alt_en: img.alt?.en ?? "",
              credits_de: img.credits?.de ?? "",
              credits_en: img.credits?.en ?? "",
            },
          })),
        },
      }
    : {}),
  title: o.title,
  slug: o.slug,
  description: o.description ?? { de: "", en: "" },
  metaDesc: o.metaDesc ?? { de: "", en: "" },
});
