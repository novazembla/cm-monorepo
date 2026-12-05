// fallow-ignore-file duplicate-export -- the tour documents build the payloads of the tour form with the same names; a stop has other fields
/**
 * GraphQL documents and payload builders for the tour stop API tests.
 *
 * - The inline documents select only what a case asserts.
 * - `createPayload()` builds the variables in the shape CreateTourStop.tsx (`onSubmit`) sends:
 *   `tourId`, `locationId` and the four multilingual fields, no images.
 * - `updatePayload()` builds the shape UpdateTourStop.tsx sends: the four multilingual fields,
 *   the hero image as `{ connect, update: { cropPosition, alt_*, credits_* } }`, gallery images as
 *   `{ set, update: [{ where, data: { orderNumber, alt_*, credits_* } }] }` and `locationId`.
 * - `storedNumbers(tourId)` reads the stored numbers of a tour's stops, keyed by stop id.
 */
import type { Prisma } from "../../../src/generated/prisma/client";
import { testDb } from "../../support/db";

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

/**
 * Holds the lock of a tour (the one the API takes before it renumbers the stops) in a transaction
 * of the test's own client, so an API call that needs the lock waits behind it. `tx` is the held
 * transaction's client: what the test writes through it stays uncommitted until `release()`, which
 * commits and resolves when the transaction is over.
 */
export async function holdTourLock(tourId: number) {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let locked!: (tx: Prisma.TransactionClient) => void;
  const ready = new Promise<Prisma.TransactionClient>((resolve) => {
    locked = resolve;
  });
  const done = testDb().$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Tour" WHERE "id" = ${tourId} FOR NO KEY UPDATE`;
      locked(tx);
      await gate;
    },
    { timeout: 60_000 }
  );
  const tx = await ready;

  return {
    tx,
    release: () => {
      release();
      return done;
    },
  };
}

/**
 * Resolves with the number of database sessions that wait for a tour lock once `expected` of them
 * do, or after two seconds with the number then waiting: the test asserts on it. It reads the
 * database's own wait state, so no call is guessed to have arrived.
 */
export async function blockedOnTourLock(expected: number): Promise<number> {
  const deadline = Date.now() + 2_000;
  let waiting = 0;
  do {
    waiting = (
      await testDb().$queryRaw<{ n: number }[]>`
        SELECT count(*)::int AS n FROM pg_stat_activity
         WHERE datname = current_database()
           AND wait_event_type = 'Lock'
           AND query LIKE '%FOR NO KEY UPDATE%'`
    )[0].n;
    if (waiting >= expected) return waiting;
    await new Promise((resolve) => setTimeout(resolve, 20));
  } while (Date.now() < deadline);
  return waiting;
}
