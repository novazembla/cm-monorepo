// fallow-ignore-file duplicate-export -- formStateOf reads what the event screen loads; the location documents read what the location screen loads
/**
 * WP1 helpers: the SPA's Update form state, read back from the test DB.
 *
 *   const form = await formStateOf(id);                      // what Update.tsx would load
 *   await api.gql(eventUpdateMutationGQL, { id, data: updatePayload({ ...form, title: {...} }) }, { as })
 */
import { testDb } from "../../support/db";
import type { DateRow, UpdateOptions } from "./documents";

export const formStateOf = async (id: number): Promise<UpdateOptions> => {
  const e = await testDb().event.findUnique({
    where: { id },
    include: {
      dates: { orderBy: { date: "asc" } },
      terms: true,
      locations: true,
      heroImage: true,
      images: { orderBy: [{ orderNumber: "asc" }, { id: "asc" }] },
    },
  });
  if (!e) throw new Error(`event ${id} not found in test DB`);
  const dates: DateRow[] = e.dates.map((d) => ({
    id: d.id,
    date: d.date.toISOString(),
    begin: d.begin.toISOString(),
    end: d.end.toISOString(),
  }));
  const sm = (e.socialMedia ?? {}) as Record<string, string>;
  return {
    ownerId: e.ownerId,
    status: e.status,
    title: { de: e.title_de, en: e.title_en },
    slug: { de: e.slug_de, en: e.slug_en },
    description: { de: e.description_de, en: e.description_en },
    metaDesc: { de: e.metaDesc_de, en: e.metaDesc_en },
    dates,
    termIds: e.terms.map((t) => t.id),
    locationId: e.locations[0]?.id,
    isImported: e.isImported,
    address: e.address,
    organiser: e.organiser,
    isFree: e.isFree,
    ticketFee: e.ticketFee,
    socialMedia: {
      facebook: sm.facebook,
      instagram: sm.instagram,
      website: sm.website,
    },
    ...(e.images.length
      ? {
          images: e.images.map((image) => ({
            id: image.id,
            alt: { de: image.alt_de, en: image.alt_en },
            credits: { de: image.credits_de, en: image.credits_en },
          })),
        }
      : {}),
    ...(e.heroImage
      ? {
          heroImage: {
            id: e.heroImage.id,
            cropPosition: e.heroImage.cropPosition,
            alt: { de: e.heroImage.alt_de, en: e.heroImage.alt_en },
            credits: { de: e.heroImage.credits_de, en: e.heroImage.credits_en },
          },
        }
      : {}),
  };
};

/** Ids of a GraphQL list result, sorted. */
export const idsOf = (items: { id: number }[] | null | undefined): number[] =>
  (items ?? []).map((i) => i.id).sort((a, b) => a - b);
