/**
 * Deleting an Image row that is still connected as a hero or profile image.
 *
 * Intended behaviour (owner decision, plan round two §4.2): deleting an image sets the hero or
 * profile image relation to null. It never deletes content or users.
 *
 * The housekeeping case calls one housekeeping run directly; `child_process` is mocked for the
 * whole file because that run would otherwise spawn the import/export scripts detached.
 */
import { describe, expect, it, vi } from "vitest";
import { EventEmitter } from "node:events";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { ImageStatus, PublishStatus } from "../../support/factories";
import { apiModule } from "../../support/interleave";
import { expectFound } from "../../support/graphql-result";

const fakeSpawn = () => {
  const child = new EventEmitter() as EventEmitter & {
    unref: () => void;
    pid: number;
  };
  child.unref = () => undefined;
  child.pid = 0;
  return child;
};
vi.mock("child_process", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  spawn: vi.fn(fakeSpawn),
}));
vi.mock("node:child_process", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  spawn: vi.fn(fakeSpawn),
}));

/** One row of every content type, each with its own hero image. */
async function contentWithHeroImages() {
  const f = getFactories();
  const db = testDb();
  const { editor } = getBaseline().users;
  const hero = async () => (await f.image({ ownerId: editor.id })).id;

  const event = await f.event({ ownerId: editor.id, heroImage: true });
  const eventImage = expectFound(
    (await db.event.findUniqueOrThrow({ where: { id: event.id } })).heroImageId,
    "eventImage"
  );

  const location = await f.location({ ownerId: editor.id });
  const locationImage = await hero();
  await db.location.update({
    where: { id: location.id },
    data: { heroImage: { connect: { id: locationImage } } },
  });

  const pageImage = await hero();
  const page = await db.page.create({
    data: {
      title_de: "Seite",
      slug_de: "seite",
      status: PublishStatus.PUBLISHED,
      ownerId: editor.id,
      heroImageId: pageImage,
    },
  });

  const tourImage = await hero();
  const tour = await db.tour.create({
    data: {
      title_de: "Tour",
      slug_de: "tour",
      path: [],
      status: PublishStatus.PUBLISHED,
      ownerId: editor.id,
      heroImageId: tourImage,
    },
  });

  const tourStopImage = await hero();
  const tourStop = await db.tourStop.create({
    data: {
      title_de: "Halt",
      locationId: location.id,
      tourId: tour.id,
      ownerId: editor.id,
      heroImageId: tourStopImage,
    },
  });

  return {
    images: [eventImage, locationImage, pageImage, tourImage, tourStopImage],
    rows: {
      event: event.id,
      location: location.id,
      page: page.id,
      tour: tour.id,
      tourStop: tourStop.id,
    },
  };
}

async function heroImageIds(
  rows: Awaited<ReturnType<typeof contentWithHeroImages>>["rows"]
) {
  const db = testDb();
  return {
    event: (await db.event.findUnique({ where: { id: rows.event } }))
      ?.heroImageId,
    location: (await db.location.findUnique({ where: { id: rows.location } }))
      ?.heroImageId,
    page: (await db.page.findUnique({ where: { id: rows.page } }))?.heroImageId,
    tour: (await db.tour.findUnique({ where: { id: rows.tour } }))?.heroImageId,
    tourStop: (await db.tourStop.findUnique({ where: { id: rows.tourStop } }))
      ?.heroImageId,
  };
}

describe("deleting a connected Image row", () => {
  it("deleting hero image rows keeps the event, location, page, tour and tour stop; their heroImageId becomes null", async () => {
    const { images, rows } = await contentWithHeroImages();

    for (const id of images) await testDb().image.delete({ where: { id } });

    // undefined = the row itself is gone, null = it survived without a hero image
    expect(await heroImageIds(rows)).toEqual({
      event: null,
      location: null,
      page: null,
      tour: null,
      tourStop: null,
    });
  });

  it("deleting a user's profile image row keeps the user and the user's content; profileImageId becomes null", async () => {
    const f = getFactories();
    const user = await f.user({ role: "contributor" });
    const { id: imageId } = await f.image({
      ownerId: getBaseline().users.editor.id,
      type: "profile",
    });
    await testDb().user.update({
      where: { id: user.id },
      data: { profileImage: { connect: { id: imageId } } },
    });
    const ownEvent = await f.event({ ownerId: user.id });

    await testDb().image.delete({ where: { id: imageId } });

    const row = await testDb().user.findUnique({ where: { id: user.id } });
    expect(row).not.toBeNull();
    expect(row?.profileImageId).toBeNull();
    expect(
      await testDb().event.findUnique({ where: { id: ownEvent.id } })
    ).not.toBeNull();
  });

  it("a housekeeping run that removes a DELETED image still connected as hero image keeps the event", async () => {
    const { editor } = getBaseline().users;
    const ev = await getFactories().event({
      ownerId: editor.id,
      heroImage: true,
    });
    const heroImageId = expectFound(
      (
        await testDb().event.findUniqueOrThrow({
          where: { id: ev.id },
        })
      ).heroImageId,
      "heroImageId"
    );
    // DELETED without disconnecting, as a direct status write (e.g. through a suggestion's heroImage.update) leaves it
    await testDb().image.update({
      where: { id: heroImageId },
      data: { status: ImageStatus.DELETED },
    });
    const cron = await apiModule<
      typeof import("../../../src/cron-jobs/cronDbHouseKeeping")
    >("cron-jobs/cronDbHouseKeeping");

    await cron.cronDbHouseKeepingRun();

    expect(
      await testDb().image.findUnique({ where: { id: heroImageId } })
    ).toBeNull();
    const row = await testDb().event.findUnique({ where: { id: ev.id } });
    expect(row).not.toBeNull();
    expect(row?.heroImageId).toBeNull();
  });
});
