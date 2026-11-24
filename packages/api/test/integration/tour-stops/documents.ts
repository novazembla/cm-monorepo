/**
 * GraphQL documents and payload builders for the tour stop API tests.
 *
 * - `tourStopReadQueryGQL` (core, as the admin's UpdateTourStop loads a stop) is used unchanged
 *   where the admin's selection matters; the inline documents select only what a case asserts.
 * - `createPayload()` builds the variables in the shape CreateTourStop.tsx (`onSubmit`) sends:
 *   `tourId`, `locationId` and the four multilingual fields, no images.
 * - `updatePayload()` builds the shape UpdateTourStop.tsx sends: the four multilingual fields,
 *   the hero image as `{ connect, update: { cropPosition, alt_*, credits_* } }`, gallery images as
 *   `{ set, update: [{ where, data: { orderNumber, alt_*, credits_* } }] }` and `locationId`.
 * - `storedNumbers(tourId)` reads the stored numbers of a tour's stops, keyed by stop id.
 */
import { tourStopReadQueryGQL } from "@culturemap/core";
import { testDb } from "../../support/db";

export { tourStopReadQueryGQL };

export const READ_STOP = /* GraphQL */ `
  query ($id: Int!) {
    tourStopRead(id: $id) { id title location { id title slug } tour { id } }
  }
`;

export const CREATE_STOP = /* GraphQL */ `
  mutation ($data: TourStopCreateInput!) {
    tourStopCreate(data: $data) { id number tourId }
  }
`;

export const UPDATE_STOP = /* GraphQL */ `
  mutation ($id: Int!, $data: TourStopUpdateInput!) {
    tourStopUpdate(id: $id, data: $data) { id number }
  }
`;

export const DELETE_STOP = /* GraphQL */ `
  mutation ($id: Int!) {
    tourStopDelete(id: $id) { result }
  }
`;

export const REORDER = /* GraphQL */ `
  mutation ($id: Int!, $data: [TourStopOrderInput]!) {
    tourReorderTourStops(id: $id, data: $data) { id }
  }
`;

export const TOUR_STOPS = /* GraphQL */ `
  query ($id: Int) {
    tour(id: $id) { id tourStops { id number } }
  }
`;

export const TOURS_STOPS = /* GraphQL */ `
  query ($where: JSON) {
    tours(where: $where) { tours { id tourStops { id number } } }
  }
`;

const ml = (de: string, en = de) => ({ de, en });

export const createPayload = (
  tourId: number,
  locationId: number,
  title: string
) => ({
  tourId,
  locationId,
  title: ml(title),
  teaser: ml(`${title} Intro`),
  description: ml(`${title} Beschreibung`),
  metaDesc: ml(""),
});

export interface StopForm {
  title: string;
  locationId: number;
  metaDesc?: string;
  heroImage?: {
    id: number;
    alt: string;
    credits: string;
    cropPosition: number;
  };
  images?: { id: number; alt: string; credits: string }[];
}

export const updatePayload = (o: StopForm) => ({
  title: ml(o.title),
  teaser: ml(`${o.title} Intro`),
  description: ml(`${o.title} Beschreibung`),
  metaDesc: ml(o.metaDesc ?? ""),
  ...(o.heroImage
    ? {
        heroImage: {
          connect: { id: o.heroImage.id },
          update: {
            cropPosition: o.heroImage.cropPosition,
            alt_de: o.heroImage.alt,
            alt_en: o.heroImage.alt,
            credits_de: o.heroImage.credits,
            credits_en: o.heroImage.credits,
          },
        },
      }
    : {}),
  ...(o.images?.length
    ? {
        images: {
          set: o.images.map((i) => ({ id: i.id })),
          update: o.images.map((i, index) => ({
            where: { id: i.id },
            data: {
              orderNumber: index,
              alt_de: i.alt,
              alt_en: i.alt,
              credits_de: i.credits,
              credits_en: i.credits,
            },
          })),
        },
      }
    : {}),
  locationId: o.locationId,
});

export const storedNumbers = async (
  tourId: number
): Promise<Record<number, number | null>> =>
  Object.fromEntries(
    (await testDb().tourStop.findMany({ where: { tourId } })).map((s) => [
      s.id,
      s.number,
    ])
  );

/** Stop ids of a tour ordered by their stored number (ties by id). */
export const idsByNumber = async (tourId: number): Promise<number[]> =>
  (
    await testDb().tourStop.findMany({
      where: { tourId },
      orderBy: [{ number: "asc" }, { id: "asc" }],
    })
  ).map((s) => s.id);
