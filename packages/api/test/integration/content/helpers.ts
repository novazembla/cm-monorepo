/**
 * Fixtures for the content tests that the shared factories do not cover yet:
 * tours, tour stops, pages, setting rows and terms on locations. Written through
 * the test Prisma client like the shared factories (fullText built the DAO way).
 *
 *   const tour = await contentTour({ ownerId, status: PublishStatus.PUBLISHED });
 *   const stop = await contentTourStop({ tourId: tour.id, ownerId, locationId });
 *   const page = await contentPage({ title: "Über uns" });
 *   await contentSetting("homepage", "highlights", [...]);
 */
import type { Prisma } from "../../../src/generated/prisma/client";
import { getBaseline, testDb } from "../../support/db";
import { PublishStatus } from "../../support/factories";

let counter = 0;
const next = () => (counter += 1);

export async function contentTour(
  o: {
    ownerId?: number;
    status?: number;
    title?: string;
    slug?: { de: string; en: string };
  } = {}
) {
  const i = next();
  const title = o.title ?? `Tour ${i}`;
  const slug = o.slug ?? { de: `tour-${i}`, en: `tour-${i}-en` };
  const row = await testDb().tour.create({
    data: {
      title_de: title,
      title_en: title,
      slug_de: slug.de,
      slug_en: slug.en,
      path: {},
      status: o.status ?? PublishStatus.PUBLISHED,
      fullText: ` ${title} ${title} ${slug.de} ${slug.en}`,
      owner: { connect: { id: o.ownerId ?? getBaseline().users.editor.id } },
    },
  });
  return { id: row.id, slug };
}

export async function contentTourStop(o: {
  tourId: number;
  locationId: number;
  ownerId?: number;
  title?: string;
  number?: number;
}) {
  const i = next();
  const title = o.title ?? `Stop ${i}`;
  const row = await testDb().tourStop.create({
    data: {
      title_de: title,
      title_en: title,
      number: o.number ?? 1,
      fullText: ` ${title} ${title}`,
      tour: { connect: { id: o.tourId } },
      location: { connect: { id: o.locationId } },
      owner: { connect: { id: o.ownerId ?? getBaseline().users.editor.id } },
    },
  });
  return { id: row.id };
}

export async function contentPage(
  o: {
    ownerId?: number;
    status?: number;
    title?: string;
    slug?: { de: string; en: string };
  } = {}
) {
  const i = next();
  const title = o.title ?? `Page ${i}`;
  const slug = o.slug ?? { de: `page-${i}`, en: `page-${i}-en` };
  const row = await testDb().page.create({
    data: {
      title_de: title,
      title_en: title,
      slug_de: slug.de,
      slug_en: slug.en,
      status: o.status ?? PublishStatus.PUBLISHED,
      fullText: ` ${title} ${title} ${slug.de} ${slug.en}`,
      owner: { connect: { id: o.ownerId ?? getBaseline().users.editor.id } },
    },
  });
  return { id: row.id, slug };
}

/** One Setting row as the settings form stores it (`value: { json }`). */
export async function contentSetting(
  scope: string,
  key: string,
  json: unknown
) {
  const row = await testDb().setting.create({
    data: { scope, key, value: { json } as Prisma.InputJsonValue },
  });
  return { id: row.id };
}

export async function connectLocationTerms(
  locationId: number,
  termIds: number[]
) {
  await testDb().location.update({
    where: { id: locationId },
    data: { terms: { connect: termIds.map((id) => ({ id })) } },
  });
}
