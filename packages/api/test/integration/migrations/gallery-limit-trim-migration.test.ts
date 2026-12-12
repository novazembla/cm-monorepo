/**
 * The migration that trims galleries to ten images (`20261212120000_gallery_limit_trim`): of every
 * location or event gallery over ten it keeps the first ten in gallery order (order number, then id)
 * and lets go of the rest. A removed image that nothing else uses is marked DELETED, as a removal in
 * the admin app does; one that another gallery (within its first ten), a tour stop, a hero image or a
 * profile uses keeps its status. Galleries of ten or fewer and tour stop galleries stay as they are,
 * and a second run changes nothing.
 *
 * The scratch database gets the real schema (`prisma migrate deploy`, which has run this migration on
 * empty tables), then the rows are written and the migration file's SQL runs again. The scratch
 * database is in this run's Testcontainers Postgres and is dropped afterwards.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import pg from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../../src/generated/prisma/client";
import { ImageStatus } from "@culturemap/core";
import { PRISMA_MIGRATIONS_DIR, migrateDeploy } from "../../support/container";
import { assertTestDatabaseUrl } from "../../support/env";

const adminUrl = inject("dbAdminUrl");
const scratchDb = `cm_test_${9200 + Number(process.env.VITEST_POOL_ID ?? "1")}`;
const scratchUrl = adminUrl.replace(/\/postgres$/, `/${scratchDb}`);
const sql = readFileSync(
  path.join(
    PRISMA_MIGRATIONS_DIR,
    "20261212120000_gallery_limit_trim",
    "migration.sql"
  ),
  "utf8"
);

const withClient = async <T>(url: string, fn: (c: pg.Client) => Promise<T>) => {
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  try {
    return await fn(c);
  } finally {
    await c.end();
  }
};

let prisma: PrismaClient;

beforeAll(async () => {
  assertTestDatabaseUrl(scratchUrl, adminUrl);
  await withClient(adminUrl, async (c) => {
    await c.query(`DROP DATABASE IF EXISTS "${scratchDb}" WITH (FORCE)`);
    await c.query(`CREATE DATABASE "${scratchDb}"`);
  });
  migrateDeploy(scratchUrl);
  prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: scratchUrl }),
  });
}, 120_000);

afterAll(async () => {
  await prisma?.$disconnect();
  await withClient(adminUrl, (c) =>
    c.query(`DROP DATABASE IF EXISTS "${scratchDb}" WITH (FORCE)`)
  );
});

let counter = 0;

/**
 * `count` images with order numbers that do not follow the ids: the images at the `cut` positions (of
 * creation order) get the last order numbers, the others count down from nine, so the first ten in
 * gallery order are the kept ones in reverse creation order.
 */
const makeImages = async (ownerId: number, count: number, cut: number[]) => {
  const images: { id: number }[] = [];
  let kept = 0;
  for (let index = 0; index < count; index += 1) {
    counter += 1;
    const cutRank = cut.indexOf(index);
    const orderNumber = cutRank >= 0 ? 10 + cutRank : 9 - kept++;
    images.push(
      await prisma.image.create({
        data: {
          nanoid: `trim-${counter}`,
          meta: {},
          status: ImageStatus.READY,
          orderNumber,
          ownerId,
        },
        select: { id: true },
      })
    );
  }
  return images;
};

const connectIds = (images: { id: number }[]) => ({
  connect: images.map((i) => ({ id: i.id })),
});

const galleryOf = async (
  model: "location" | "event" | "tourStop",
  id: number
) => {
  const row = await (
    prisma[model] as unknown as {
      findUniqueOrThrow(a: object): Promise<{ images: { id: number }[] }>;
    }
  ).findUniqueOrThrow({
    where: { id },
    include: { images: { orderBy: [{ orderNumber: "asc" }, { id: "asc" }] } },
  });
  return row.images.map((i) => i.id);
};

const statusOf = async (id: number) =>
  (await prisma.image.findUniqueOrThrow({ where: { id } })).status;

const snapshot = async () => ({
  location:
    await prisma.$queryRaw`SELECT "A", "B" FROM "_ImageToLocation" ORDER BY "A", "B"`,
  event:
    await prisma.$queryRaw`SELECT "A", "B" FROM "_EventToImage" ORDER BY "A", "B"`,
  stop: await prisma.$queryRaw`SELECT "A", "B" FROM "_ImageToTourStop" ORDER BY "A", "B"`,
  images: await prisma.image.findMany({
    select: { id: true, status: true },
    orderBy: { id: "asc" },
  }),
});

describe("migration: galleries hold at most ten images", () => {
  it("keeps the first ten of a gallery in gallery order, deletes the cut images nothing else uses, keeps the others, and a second run changes nothing", async () => {
    const user = await prisma.user.create({
      data: {
        email: "owner@trim.local",
        firstName: "Owner",
        lastName: "Trim",
        password: "x",
      },
    });
    const place = (title: string) => ({
      title_de: title,
      title_en: title,
      slug_de: title,
      slug_en: title,
      status: 4,
      ownerId: user.id,
    });
    const eventData = (title: string) => ({
      title_de: title,
      title_en: title,
      slug_de: title,
      slug_en: title,
      status: 4,
      ownerId: user.id,
    });

    // location one: twelve images, the cut ones are image 1 (used nowhere else) and image 7 (the hero image of another location)
    const l1Images = await makeImages(user.id, 12, [1, 7]);
    const l1 = await prisma.location.create({
      data: { ...place("l1"), images: connectIds(l1Images) },
    });
    const heroOfOther = await prisma.location.create({
      data: { ...place("l-hero"), heroImageId: l1Images[7].id },
    });

    // location two: the cut images are image 0 (also in the first ten of location three) and image 2 (used nowhere else)
    const l2Images = await makeImages(user.id, 12, [0, 2]);
    const l2 = await prisma.location.create({
      data: { ...place("l2"), images: connectIds(l2Images) },
    });
    const l3Images = await makeImages(user.id, 9, []);
    const l3 = await prisma.location.create({
      data: {
        ...place("l3"),
        images: connectIds([...l3Images, l2Images[0]]),
      },
    });

    // event one: the cut images are image 3 (used nowhere else) and image 9 (in a tour stop gallery)
    const e1Images = await makeImages(user.id, 12, [3, 9]);
    const e1 = await prisma.event.create({
      data: { ...eventData("e1"), images: connectIds(e1Images) },
    });
    const tour = await prisma.tour.create({
      data: {
        title_de: "t",
        title_en: "t",
        slug_de: "t",
        slug_en: "t",
        path: {},
        status: 4,
        ownerId: user.id,
      },
    });
    const stopOfE1 = await prisma.tourStop.create({
      data: {
        number: 1,
        locationId: l1.id,
        tourId: tour.id,
        ownerId: user.id,
        images: { connect: [{ id: e1Images[9].id }] },
      },
    });

    // event two: eleven images, the cut one is the profile image of a user
    const e2Images = await makeImages(user.id, 11, [5]);
    const e2 = await prisma.event.create({
      data: { ...eventData("e2"), images: connectIds(e2Images) },
    });
    await prisma.user.update({
      where: { id: user.id },
      data: { profileImageId: e2Images[5].id },
    });

    // location five: the cut images are image 0 (the hero image of an event) and image 1 (also cut from the gallery of event four)
    const l5Images = await makeImages(user.id, 12, [0, 1]);
    const l5 = await prisma.location.create({
      data: { ...place("l5"), images: connectIds(l5Images) },
    });
    const heroOfEvent = await prisma.event.create({
      data: { ...eventData("e-hero"), heroImageId: l5Images[0].id },
    });
    const e4Own = await makeImages(user.id, 10, []);
    const e4 = await prisma.event.create({
      data: {
        ...eventData("e4"),
        images: connectIds([...e4Own, l5Images[1]]),
      },
    });

    // galleries that stay: ten images, three images, a tour stop gallery of twelve
    const l4Images = await makeImages(user.id, 10, []);
    const l4 = await prisma.location.create({
      data: { ...place("l4"), images: connectIds(l4Images) },
    });
    const e3Images = await makeImages(user.id, 3, []);
    const e3 = await prisma.event.create({
      data: { ...eventData("e3"), images: connectIds(e3Images) },
    });
    const stopImages = await makeImages(user.id, 12, []);
    const bigStop = await prisma.tourStop.create({
      data: {
        number: 2,
        locationId: l4.id,
        tourId: tour.id,
        ownerId: user.id,
        images: connectIds(stopImages),
      },
    });
    const before = {
      l4: await galleryOf("location", l4.id),
      e3: await galleryOf("event", e3.id),
      stop: await galleryOf("tourStop", bigStop.id),
    };

    await withClient(scratchUrl, (c) => c.query(sql));

    const keptInOrder = (images: { id: number }[], cut: number[]) =>
      images
        .map((image, index) => ({ id: image.id, index }))
        .filter((image) => !cut.includes(image.index))
        .map((image) => image.id)
        .reverse();

    // the first ten in gallery order stay
    expect(await galleryOf("location", l1.id)).toEqual(
      keptInOrder(l1Images, [1, 7])
    );
    expect(await galleryOf("location", l2.id)).toEqual(
      keptInOrder(l2Images, [0, 2])
    );
    expect(await galleryOf("event", e1.id)).toEqual(
      keptInOrder(e1Images, [3, 9])
    );
    expect(await galleryOf("event", e2.id)).toEqual(keptInOrder(e2Images, [5]));
    expect((await galleryOf("location", l1.id)).length).toBe(10);

    // a cut image that nothing else uses is deleted
    expect(
      await Promise.all(
        [l1Images[1], l2Images[2], e1Images[3]].map((i) => statusOf(i.id))
      )
    ).toEqual([ImageStatus.DELETED, ImageStatus.DELETED, ImageStatus.DELETED]);

    // a cut image that is still used elsewhere keeps its status and its other uses
    expect(
      await Promise.all(
        [l1Images[7], l2Images[0], e1Images[9], e2Images[5]].map((i) =>
          statusOf(i.id)
        )
      )
    ).toEqual([
      ImageStatus.READY,
      ImageStatus.READY,
      ImageStatus.READY,
      ImageStatus.READY,
    ]);
    expect(
      (
        await prisma.location.findUniqueOrThrow({
          where: { id: heroOfOther.id },
        })
      ).heroImageId
    ).toBe(l1Images[7].id);
    expect(await galleryOf("location", l3.id)).toContain(l2Images[0].id);
    expect(await galleryOf("tourStop", stopOfE1.id)).toEqual([e1Images[9].id]);
    expect(
      (await prisma.user.findUniqueOrThrow({ where: { id: user.id } }))
        .profileImageId
    ).toBe(e2Images[5].id);

    // an image cut from two galleries and used nowhere else is deleted, one that is an event's hero image stays
    expect(await galleryOf("location", l5.id)).toEqual(
      keptInOrder(l5Images, [0, 1])
    );
    expect(await galleryOf("event", e4.id)).toEqual(
      [...e4Own.map((i) => i.id)].reverse()
    );
    expect(await statusOf(l5Images[1].id)).toBe(ImageStatus.DELETED);
    expect(await statusOf(l5Images[0].id)).toBe(ImageStatus.READY);
    expect(
      (await prisma.event.findUniqueOrThrow({ where: { id: heroOfEvent.id } }))
        .heroImageId
    ).toBe(l5Images[0].id);

    // the galleries that were within the limit, and the tour stop gallery, are as they were
    expect({
      l4: await galleryOf("location", l4.id),
      e3: await galleryOf("event", e3.id),
      stop: await galleryOf("tourStop", bigStop.id),
    }).toEqual(before);
    expect(await Promise.all(stopImages.map((i) => statusOf(i.id)))).toEqual(
      Array(12).fill(ImageStatus.READY)
    );

    // a second run changes nothing
    const once = await snapshot();
    await withClient(scratchUrl, (c) => c.query(sql));
    expect(await snapshot()).toEqual(once);
  }, 60_000);
});
