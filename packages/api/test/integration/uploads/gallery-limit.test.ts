/**
 * An upload into a gallery that holds ten images is refused with 400 "A gallery holds at most 10 images.",
 * and nothing stays: no row, no file. Two uploads at nine images, and an upload next to a save, end with
 * exactly one refusal and a gallery of ten. Tour stop galleries are not limited.
 *
 * Targets:
 * - packages/api/src/dao/image.ts › daoImageCreateForUpload
 * - packages/api/src/dao/galleryLimit.ts
 * - packages/api/src/dao/model.ts › update (the locked, counted save)
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import type { TestApi, Session } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { PublishStatus } from "../../support/factories";
import { fixtureImages } from "../../support/images";
import { apiModule, apiPrisma, holdAfter } from "../../support/interleave";
import { eventUpdateMutationGQL } from "../events/documents";
import { createShareLink, shareLogin } from "../../support/share";
import { listStoredFiles, upload } from "../../support/uploads";

const MESSAGE = "A gallery holds at most 10 images.";

type Kind = "locations" | "events";

const record = (kind: Kind, images: number) =>
  kind === "locations"
    ? getFactories().location({ images })
    : getFactories().event({ images });

const galleryCount = async (kind: Kind, id: number) =>
  kind === "locations"
    ? testDb().image.count({ where: { locations: { some: { id } } } })
    : testDb().image.count({ where: { events: { some: { id } } } });

const send = async (
  api: TestApi,
  kind: Kind,
  id: number,
  as: Session | { token: string }
) => {
  const img = await fixtureImages();
  return upload(api, "/image", {
    file: { path: img.jpeg, type: "image/jpeg" },
    fields: { connectWith: { [kind]: { connect: { id } } } },
    ...("token" in as ? { token: as.token } : { as }),
  });
};

/** Starts polling for a request that waits on a lock of another connection of this database. */
const lockWaiter = () => {
  let stopped = false;
  const seen = (async () => {
    const prisma = await apiPrisma();
    while (!stopped) {
      const rows = await prisma.$queryRaw<{ n: number }[]>`
        SELECT count(*)::int AS n FROM pg_stat_activity
        WHERE datname = current_database() AND pid <> pg_backend_pid() AND wait_event_type = 'Lock'`;
      if (rows[0].n > 0) return true;
      await new Promise((resolve) => setImmediate(resolve));
    }
    return false;
  })();
  return {
    seen,
    stop: () => {
      stopped = true;
    },
  };
};

describe("an upload into a full gallery", () => {
  for (const kind of ["locations", "events"] as const) {
    it(`is refused with 400 for ${kind}: no row, no file, the gallery keeps its ten images`, async () => {
      const api = await startTestApi();
      const editor = await api.loginAs("editor");
      const rec = await record(kind, 10);
      const imagesBefore = await testDb().image.count();
      const filesBefore = listStoredFiles();

      const res = await send(api, kind, rec.id, editor);

      expect(res.status).toBe(400);
      expect(res.json<{ message: string }>().message).toBe(MESSAGE);
      expect(await testDb().image.count()).toBe(imagesBefore);
      expect(listStoredFiles()).toEqual(filesBefore);
      expect(await galleryCount(kind, rec.id)).toBe(10);
    });

    it(`takes the tenth image of a gallery of nine for ${kind}`, async () => {
      const api = await startTestApi();
      const editor = await api.loginAs("editor");
      const rec = await record(kind, 9);

      const res = await send(api, kind, rec.id, editor);

      expect(res.status).toBe(200);
      expect(await galleryCount(kind, rec.id)).toBe(10);
    });
  }

  it("is refused for a link holder of a full event gallery, with nothing stored", async () => {
    const api = await startTestApi();
    const { users } = getBaseline();
    const ev = await getFactories().event({
      status: PublishStatus.PUBLISHED,
      ownerId: users.contributor.id,
      images: 10,
    });
    const link = await createShareLink("Event", ev.id, {
      createdById: users.administrator.id,
    });
    const session = await shareLogin(api, link.token);
    const imagesBefore = await testDb().image.count();
    const filesBefore = listStoredFiles();

    const res = await send(api, "events", ev.id, {
      token: session.accessToken,
    });

    expect(res.status).toBe(400);
    expect(await testDb().image.count()).toBe(imagesBefore);
    expect(listStoredFiles()).toEqual(filesBefore);
    expect(await galleryCount("events", ev.id)).toBe(10);
  });

  it("is not limited for a tour stop gallery", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const f = getFactories();
    const loc = await f.location();
    const tour = await f.tour();
    const stop = await f.tourStop({
      tourId: tour.id,
      locationId: loc.id,
      images: 10,
    });
    const img = await fixtureImages();

    const res = await upload(api, "/image", {
      file: { path: img.jpeg, type: "image/jpeg" },
      fields: { connectWith: { tourStops: { connect: { id: stop.id } } } },
      as: editor,
    });

    expect(res.status).toBe(200);
    expect(
      await testDb().image.count({
        where: { tourStops: { some: { id: stop.id } } },
      })
    ).toBe(11);
  });
});

type Limit = typeof import("../../../src/dao/galleryLimit");

/** a save of a location that connects one image, as the admin form's gallery step does */
const saveConnecting = async (
  api: TestApi,
  editor: Session,
  id: number,
  imageId: number,
  kind: Kind = "locations"
) => {
  const row =
    kind === "locations"
      ? await testDb().location.findUniqueOrThrow({ where: { id } })
      : await testDb().event.findUniqueOrThrow({ where: { id } });
  return api.gql<unknown>(
    kind === "locations"
      ? "mutation ($id: Int!, $data: LocationUpsertInput!) { locationUpdate(id: $id, data: $data) { id } }"
      : eventUpdateMutationGQL,
    {
      id,
      data: {
        title: { de: row.title_de, en: row.title_en },
        slug: { de: row.slug_de, en: row.slug_en },
        status: row.status,
        ...(kind === "events"
          ? {
              isFree: false,
              ticketFee: "",
              organiser: "",
              // the stored dates as the form sends them back: a save without them would delete them
              dates: (
                await testDb().eventDate.findMany({ where: { eventId: id } })
              ).map((d) => ({
                id: d.id,
                date: d.date.toISOString(),
                begin: d.begin.toISOString(),
                end: d.end.toISOString(),
              })),
            }
          : {}),
        images: { connect: [{ id: imageId }] },
      },
    },
    { as: editor }
  );
};

/**
 * Waits until the second write has ended or is blocked on a lock of the first, which the test holds
 * open after its count and before its commit. Without a lock the second write counts ten (the first
 * is not committed), commits, and the first commits too: eleven images.
 */
const untilEndedOrBlocked = async (second: Promise<unknown>) => {
  const waiter = lockWaiter();
  try {
    await Promise.race([second, waiter.seen]);
  } finally {
    waiter.stop();
  }
};

describe("writes into a gallery of nine at the same time, the first held after its count and before its commit", () => {
  for (const kind of ["locations", "events"] as const) {
    it(`two uploads into ${kind}: exactly one is refused with 400, the gallery holds ten, no row or file is left over`, async () => {
      const api = await startTestApi();
      const editor = await api.loginAs("editor");
      const rec = await record(kind, 9);
      const imagesBefore = await testDb().image.count();
      const filesBefore = listStoredFiles();
      const hold = holdAfter(
        await apiModule<Limit>("dao/galleryLimit"),
        "daoGalleryAssertWithinLimit"
      );

      const first = send(api, kind, rec.id, editor);
      await hold.reached;
      const second = send(api, kind, rec.id, editor);
      await untilEndedOrBlocked(second);
      hold.release();
      const results = await Promise.all([first, second]);

      expect(results.map((r) => r.status).sort()).toEqual([200, 400]);
      const refused = results.find((r) => r.status === 400);
      expect(refused?.json<{ message: string }>().message).toBe(MESSAGE);
      expect(await galleryCount(kind, rec.id)).toBe(10);
      expect(await testDb().image.count()).toBe(imagesBefore + 1);
      expect(listStoredFiles().length).toBe(filesBefore.length + 1);
    });
  }

  for (const kind of ["locations", "events"] as const) {
    it(`two saves of ${kind}, each connecting a different image: exactly one is refused with BAD_USER_INPUT, the gallery holds ten`, async () => {
      const api = await startTestApi();
      const editor = await api.loginAs("editor");
      const f = getFactories();
      const rec = await record(kind, 9);
      const [one, two] = [await f.image(), await f.image()];
      const hold = holdAfter(
        await apiModule<Limit>("dao/galleryLimit"),
        "daoGalleryAssertWithinLimit"
      );

      const first = saveConnecting(api, editor, rec.id, one.id, kind);
      await hold.reached;
      const second = saveConnecting(api, editor, rec.id, two.id, kind);
      await untilEndedOrBlocked(second);
      hold.release();
      const results = await Promise.all([first, second]);

      const refused = results.filter((r) => r.errors?.length);
      expect(refused).toHaveLength(1);
      expect(refused[0].errors?.[0]?.extensions?.code).toBe("BAD_USER_INPUT");
      expect(refused[0].errors?.[0]?.message).toBe(MESSAGE);
      expect(await galleryCount(kind, rec.id)).toBe(10);
    });
  }

  it("an upload and a save that connects one more image: exactly one is refused, the gallery holds ten", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const f = getFactories();
    const loc = await f.location({ images: 9 });
    const extra = await f.image();
    const imagesBefore = await testDb().image.count();
    const hold = holdAfter(
      await apiModule<Limit>("dao/galleryLimit"),
      "daoGalleryAssertWithinLimit"
    );

    const uploading = send(api, "locations", loc.id, editor);
    await hold.reached;
    const saving = saveConnecting(api, editor, loc.id, extra.id);
    await untilEndedOrBlocked(saving);
    hold.release();
    const [uploaded, saved] = await Promise.all([uploading, saving]);

    const uploadRefused = uploaded.status === 400;
    const saveRefused = !!saved.errors?.length;
    expect([uploadRefused, saveRefused].filter(Boolean)).toHaveLength(1);
    if (uploadRefused)
      expect(uploaded.json<{ message: string }>().message).toBe(MESSAGE);
    else {
      expect(saved.errors?.[0]?.extensions?.code).toBe("BAD_USER_INPUT");
      expect(saved.errors?.[0]?.message).toBe(MESSAGE);
    }
    expect(await galleryCount("locations", loc.id)).toBe(10);
    expect(await testDb().image.count()).toBe(
      imagesBefore + (uploadRefused ? 0 : 1)
    );
  });

  it("a save that connects the tenth image and an upload: exactly one is refused, the gallery holds ten", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const f = getFactories();
    const loc = await f.location({ images: 9 });
    const extra = await f.image();
    const imagesBefore = await testDb().image.count();
    const filesBefore = listStoredFiles();
    const hold = holdAfter(
      await apiModule<Limit>("dao/galleryLimit"),
      "daoGalleryAssertWithinLimit"
    );

    const saving = saveConnecting(api, editor, loc.id, extra.id);
    await hold.reached;
    const uploading = send(api, "locations", loc.id, editor);
    await untilEndedOrBlocked(uploading);
    hold.release();
    const [saved, uploaded] = await Promise.all([saving, uploading]);

    const uploadRefused = uploaded.status === 400;
    const saveRefused = !!saved.errors?.length;
    expect([uploadRefused, saveRefused].filter(Boolean)).toHaveLength(1);
    if (uploadRefused)
      expect(uploaded.json<{ message: string }>().message).toBe(MESSAGE);
    else {
      expect(saved.errors?.[0]?.extensions?.code).toBe("BAD_USER_INPUT");
      expect(saved.errors?.[0]?.message).toBe(MESSAGE);
    }
    expect(await galleryCount("locations", loc.id)).toBe(10);
    expect(await testDb().image.count()).toBe(
      imagesBefore + (uploadRefused ? 0 : 1)
    );
    expect(listStoredFiles().length).toBe(
      filesBefore.length + (uploadRefused ? 0 : 1)
    );
  });
});
