/**
 * Images of deleted content. A content record (event, location, tour, page, tour stop) that is
 * deleted by its owner, or purged from the trash by the daily clean-up, leaves no used image
 * behind: its hero image and its gallery images are marked DELETED in the same step, so the
 * housekeeping removes their files. One table per way of deleting, one row per kind of record.
 *
 * Deletes are sent as the admin app sends them, as editor. Purges run `cronDbClearItems`
 * once; ages are written into the DB directly as the last setup step (Prisma's `@updatedAt`
 * is set to "now" on every write).
 *
 * An image that a record outside the deleted ones still uses stays READY, and a delete that is
 * refused leaves its images alone.
 */
import type { DocumentNode } from "graphql";
import { describe, expect, it } from "vitest";
import {
  eventDeleteMutationGQL,
  locationDeleteMutationGQL,
  tourDeleteMutationGQL,
  tourStopDeleteMutationGQL,
} from "@culturemap/core";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories, sql, testDb } from "../../support/db";
import { ImageStatus, PublishStatus } from "../../support/factories";
import { apiModule } from "../../support/interleave";
import { ago, days } from "../../support/time";
import {
  dropSection,
  patchEvent,
  pick,
  variant,
} from "../../fixtures/berlin-de/variants";
import {
  base as berlinBase,
  eventHash,
  freezeAt,
  importOwner,
  role,
  sync,
} from "../berlin-de/sync-helpers";

const PAGE_DELETE = "mutation ($id: Int!) { pageDelete(id: $id) { result } }";

const clearItems = async () =>
  (
    await apiModule<typeof import("../../../src/cron-jobs/cronDbClearItems")>(
      "cron-jobs/cronDbClearItems"
    )
  ).cronDbClearItems();

/** Images of `ids` that are still there and not DELETED (removed rows count as gone). */
async function imagesLeft(ids: number[]) {
  const rows = await testDb().image.findMany({
    where: { id: { in: ids } },
    select: { id: true, status: true },
  });
  return rows.filter((r) => r.status !== ImageStatus.DELETED);
}

/** An event with a hero image and two gallery images (the event factory has no gallery option). */
async function eventWithImages(o: { status?: number } = {}) {
  const f = getFactories();
  const ev = await f.event({ heroImage: true, status: o.status });
  const row = await testDb().event.findUniqueOrThrow({ where: { id: ev.id } });
  if (!row.heroImageId) throw new Error("setup: the event has no image");
  const gallery = [
    await f.image({ withFiles: true }),
    await f.image({ withFiles: true }),
  ];
  await testDb().event.update({
    where: { id: ev.id },
    data: { images: { connect: gallery.map((g) => ({ id: g.id })) } },
  });

  return {
    id: ev.id,
    heroImageId: row.heroImageId,
    galleryIds: gallery.map((g) => g.id),
  };
}

const statusOf = async (id: number) =>
  (await testDb().image.findUnique({ where: { id }, select: { status: true } }))
    ?.status;

const setAge = (table: "Event" | "Page" | "Location" | "Tour", id: number) =>
  sql(`UPDATE "${table}" SET "updatedAt" = $1 WHERE id = $2`, [
    ago(days(91)),
    id,
  ]);

interface DeleteRow {
  label: string;
  /** Creates the record with its images; returns the ids of its images and the delete to send. */
  seed: () => Promise<{
    imageIds: number[];
    mutation: DocumentNode | string;
    variables: Record<string, unknown>;
    gone: () => Promise<boolean>;
  }>;
}

const DELETE_ROWS: DeleteRow[] = [
  {
    label: "event",
    seed: async () => {
      const ev = await eventWithImages();
      return {
        imageIds: [ev.heroImageId, ...ev.galleryIds],
        mutation: eventDeleteMutationGQL,
        variables: { id: ev.id },
        gone: async () =>
          (await testDb().event.findUnique({ where: { id: ev.id } })) === null,
      };
    },
  },
  {
    label: "location",
    seed: async () => {
      const loc = await getFactories().location({ heroImage: true, images: 2 });
      return {
        imageIds: [loc.heroImage?.id ?? 0, ...loc.images.map((i) => i.id)],
        mutation: locationDeleteMutationGQL,
        variables: { id: loc.id, scope: "backend" },
        gone: async () =>
          (await testDb().location.findUnique({ where: { id: loc.id } })) ===
          null,
      };
    },
  },
  {
    label: "tour",
    seed: async () => {
      const tour = await getFactories().tour({ heroImage: true });
      return {
        imageIds: [tour.heroImage?.id ?? 0],
        mutation: tourDeleteMutationGQL,
        variables: { id: tour.id },
        gone: async () =>
          (await testDb().tour.findUnique({ where: { id: tour.id } })) === null,
      };
    },
  },
  {
    label: "page",
    seed: async () => {
      const page = await getFactories().page({ heroImage: true });
      return {
        imageIds: [page.heroImage?.id ?? 0],
        mutation: PAGE_DELETE,
        variables: { id: page.id },
        gone: async () =>
          (await testDb().page.findUnique({ where: { id: page.id } })) === null,
      };
    },
  },
  {
    label: "tour stop",
    seed: async () => {
      const f = getFactories();
      const tour = await f.tour();
      const loc = await f.location();
      await f.tourStop({
        tourId: tour.id,
        locationId: loc.id,
        ownerFromTour: true,
        number: 1,
      });
      const stop = await f.tourStop({
        tourId: tour.id,
        locationId: loc.id,
        ownerFromTour: true,
        number: 2,
        heroImage: true,
        images: 2,
      });
      return {
        imageIds: [stop.heroImage?.id ?? 0, ...stop.images.map((i) => i.id)],
        mutation: tourStopDeleteMutationGQL,
        variables: { id: stop.id, scope: "backend" },
        gone: async () =>
          (await testDb().tourStop.findUnique({ where: { id: stop.id } })) ===
          null,
      };
    },
  },
];

describe("delete of a content record: its images", () => {
  it.each(DELETE_ROWS)(
    "$label: after the delete the hero image and the gallery images are marked DELETED or removed",
    async (row) => {
      const api = await startTestApi();
      const seeded = await row.seed();
      const editor = await api.loginAs("editor");

      const res = await api.gql(seeded.mutation, seeded.variables, {
        as: editor,
      });
      expect(res.errors).toBeUndefined();
      if (!(await seeded.gone())) throw new Error("setup: nothing was deleted");

      expect(seeded.imageIds.every((id) => id > 0)).toBe(true);
      expect(await imagesLeft(seeded.imageIds)).toEqual([]);
    }
  );
});

interface PurgeRow {
  label: string;
  /** Creates a record trashed 91 days ago with its images; returns the ids of its images. */
  seed: () => Promise<{ imageIds: number[]; gone: () => Promise<boolean> }>;
}

const PURGE_ROWS: PurgeRow[] = [
  {
    label: "an event",
    seed: async () => {
      const ev = await eventWithImages({ status: PublishStatus.TRASHED });
      await setAge("Event", ev.id);
      return {
        imageIds: [ev.heroImageId, ...ev.galleryIds],
        gone: async () =>
          (await testDb().event.findUnique({ where: { id: ev.id } })) === null,
      };
    },
  },
  {
    label: "a page",
    seed: async () => {
      const page = await getFactories().page({
        status: PublishStatus.TRASHED,
        heroImage: true,
      });
      await setAge("Page", page.id);
      return {
        imageIds: [page.heroImage?.id ?? 0],
        gone: async () =>
          (await testDb().page.findUnique({ where: { id: page.id } })) === null,
      };
    },
  },
  {
    label: "a location",
    seed: async () => {
      const loc = await getFactories().location({
        status: PublishStatus.TRASHED,
        heroImage: true,
        images: 2,
      });
      await setAge("Location", loc.id);
      return {
        imageIds: [loc.heroImage?.id ?? 0, ...loc.images.map((i) => i.id)],
        gone: async () =>
          (await testDb().location.findUnique({ where: { id: loc.id } })) ===
          null,
      };
    },
  },
  {
    label: "a tour",
    seed: async () => {
      const tour = await getFactories().tour({
        status: PublishStatus.TRASHED,
        heroImage: true,
      });
      await setAge("Tour", tour.id);
      return {
        imageIds: [tour.heroImage?.id ?? 0],
        gone: async () =>
          (await testDb().tour.findUnique({ where: { id: tour.id } })) === null,
      };
    },
  },
  {
    label: "a tour with stops (the stops' images)",
    seed: async () => {
      const f = getFactories();
      const tour = await f.tour({ status: PublishStatus.TRASHED });
      const imageIds: number[] = [];
      for (const number of [1, 2]) {
        const loc = await f.location({ title: `Ort ${number}` });
        const stop = await f.tourStop({
          tourId: tour.id,
          locationId: loc.id,
          ownerFromTour: true,
          number,
          heroImage: true,
          images: 2,
        });
        imageIds.push(stop.heroImage?.id ?? 0, ...stop.images.map((i) => i.id));
      }
      await setAge("Tour", tour.id);
      return {
        imageIds,
        gone: async () =>
          (await testDb().tour.findUnique({ where: { id: tour.id } })) === null,
      };
    },
  },
];

describe("purge of a trashed content record: its images", () => {
  it.each(PURGE_ROWS)(
    "after the purge of $label its hero image and gallery images are marked DELETED or removed",
    async (row) => {
      const seeded = await row.seed();

      await clearItems();

      if (!(await seeded.gone())) throw new Error("setup: nothing was purged");
      expect(seeded.imageIds.every((id) => id > 0)).toBe(true);
      expect(await imagesLeft(seeded.imageIds)).toEqual([]);
    }
  );
});

interface SharedRow {
  label: string;
  /** Makes one image of the event also used by something else; returns that image and the event's own other image. */
  share: (ev: Awaited<ReturnType<typeof eventWithImages>>) => Promise<{
    shared: number;
    own: number;
  }>;
}

const SHARED_ROWS: SharedRow[] = [
  {
    label: "a hero image another event uses",
    share: async (ev) => {
      const other = await getFactories().event();
      await testDb().event.update({
        where: { id: other.id },
        data: { heroImageId: ev.heroImageId },
      });
      return { shared: ev.heroImageId, own: ev.galleryIds[0] };
    },
  },
  {
    label: "a gallery image another event lists",
    share: async (ev) => {
      const other = await getFactories().event();
      await testDb().event.update({
        where: { id: other.id },
        data: { images: { connect: [{ id: ev.galleryIds[0] }] } },
      });
      return { shared: ev.galleryIds[0], own: ev.heroImageId };
    },
  },
  {
    label: "a user's profile image",
    share: async (ev) => {
      await testDb().user.update({
        where: { id: getBaseline().users.user.id },
        data: { profileImageId: ev.heroImageId },
      });
      return { shared: ev.heroImageId, own: ev.galleryIds[0] };
    },
  },
];

describe("delete of a content record: an image that is still used", () => {
  it.each(SHARED_ROWS)(
    "after the delete of an event, $label stays READY and its own other image is marked DELETED",
    async (row) => {
      const api = await startTestApi();
      const ev = await eventWithImages();
      const { shared, own } = await row.share(ev);
      const editor = await api.loginAs("editor");

      const res = await api.gql(
        eventDeleteMutationGQL,
        { id: ev.id },
        { as: editor }
      );
      expect(res.errors).toBeUndefined();

      expect({
        shared: await statusOf(shared),
        own: await statusOf(own),
      }).toEqual({ shared: ImageStatus.READY, own: ImageStatus.DELETED });
    }
  );
});

describe("purge of a trashed content record: an image that is still used", () => {
  it.each(SHARED_ROWS)(
    "after the purge of an event, $label stays READY and its own other image is marked DELETED",
    async (row) => {
      const ev = await eventWithImages({ status: PublishStatus.TRASHED });
      const { shared, own } = await row.share(ev);
      await setAge("Event", ev.id);

      await clearItems();

      if (await testDb().event.findUnique({ where: { id: ev.id } }))
        throw new Error("setup: nothing was purged");
      expect({
        shared: await statusOf(shared),
        own: await statusOf(own),
      }).toEqual({ shared: ImageStatus.READY, own: ImageStatus.DELETED });
    }
  );
});

interface RefusedRow {
  label: string;
  /** Creates a record whose delete is refused; returns the delete to send, who sends it, its images and whether the record is still there. */
  seed: () => Promise<{
    mutation: DocumentNode | string;
    variables: Record<string, unknown>;
    as: "editor" | "contributor";
    imageIds: number[];
    stays: () => Promise<boolean>;
  }>;
}

const REFUSED_ROWS: RefusedRow[] = [
  {
    label: "a contributor deleting another user's event",
    seed: async () => {
      const ev = await eventWithImages();
      return {
        mutation: eventDeleteMutationGQL,
        variables: { id: ev.id, scope: "backend" },
        as: "contributor",
        imageIds: [ev.heroImageId, ...ev.galleryIds],
        stays: async () =>
          (await testDb().event.findUnique({ where: { id: ev.id } })) !== null,
      };
    },
  },
  {
    label: "a tour that still has stops",
    seed: async () => {
      const f = getFactories();
      const tour = await f.tour({ heroImage: true });
      const loc = await f.location();
      await f.tourStop({
        tourId: tour.id,
        locationId: loc.id,
        ownerFromTour: true,
        number: 1,
      });
      return {
        mutation: tourDeleteMutationGQL,
        variables: { id: tour.id },
        as: "editor",
        imageIds: [tour.heroImage?.id ?? 0],
        stays: async () =>
          (await testDb().tour.findUnique({ where: { id: tour.id } })) !== null,
      };
    },
  },
  {
    label: "a location that a tour stop uses",
    seed: async () => {
      const f = getFactories();
      const loc = await f.location({ heroImage: true, images: 2 });
      const tour = await f.tour();
      await f.tourStop({ tourId: tour.id, locationId: loc.id, number: 1 });
      return {
        mutation: locationDeleteMutationGQL,
        variables: { id: loc.id, scope: "backend" },
        as: "editor",
        imageIds: [loc.heroImage?.id ?? 0, ...loc.images.map((i) => i.id)],
        stays: async () =>
          (await testDb().location.findUnique({ where: { id: loc.id } })) !==
          null,
      };
    },
  },
];

describe("refused delete of a content record: its images", () => {
  it.each(REFUSED_ROWS)(
    "$label: the record stays and its images stay READY",
    async (row) => {
      const api = await startTestApi();
      const seeded = await row.seed();
      const user = await api.loginAs(seeded.as);

      const res = await api.gql(seeded.mutation, seeded.variables, {
        as: user,
      });

      expect(res.errors?.length ?? 0).toBeGreaterThan(0);
      expect(seeded.imageIds.every((id) => id > 0)).toBe(true);
      expect({
        stays: await seeded.stays(),
        statuses: await Promise.all(seeded.imageIds.map(statusOf)),
      }).toEqual({
        stays: true,
        statuses: seeded.imageIds.map(() => ImageStatus.READY),
      });
    }
  );
});

describe("berlin.de sync: an imported event that left the feed", () => {
  it("its hero image and gallery images are marked DELETED or removed", async () => {
    freezeAt("08:00");
    await importOwner();
    const f = getFactories();
    const ev = await f.event({
      isImported: true,
      importedEventHash: eventHash(9000901),
      heroImage: true,
    });
    const row = await testDb().event.findUniqueOrThrow({
      where: { id: ev.id },
    });
    const gallery = await f.image({ withFiles: true });
    await testDb().event.update({
      where: { id: ev.id },
      data: { images: { connect: [{ id: gallery.id }] } },
    });
    const imageIds = [row.heroImageId ?? 0, gallery.id];

    await sync(
      variant(berlinBase(), pick([role("paid")]), dropSection("kategorien"))
    );

    if (await testDb().event.findUnique({ where: { id: ev.id } }))
      throw new Error("setup: the event was not deleted");
    expect(imageIds.every((id) => id > 0)).toBe(true);
    expect(await imagesLeft(imageIds)).toEqual([]);
  });

  it("the hero image of an imported event whose termine are all past is marked DELETED or removed", async () => {
    freezeAt("08:00");
    await importOwner();
    const f = getFactories();
    const feedId = role("paid");
    const ev = await f.event({
      isImported: true,
      importedEventHash: eventHash(feedId),
      heroImage: true,
    });
    const imageId =
      (await testDb().event.findUniqueOrThrow({ where: { id: ev.id } }))
        .heroImageId ?? 0;

    await sync(
      variant(
        berlinBase(),
        pick([feedId]),
        patchEvent(feedId, (event) => {
          for (const t of Object.values(
            event.termine as Record<string, Record<string, string>>
          )) {
            t.tag_von = "2000-01-01";
            t.tag_bis = "2000-01-01";
          }
        })
      )
    );

    if (await testDb().event.findUnique({ where: { id: ev.id } }))
      throw new Error("setup: the event was not deleted");
    expect(imageId).toBeGreaterThan(0);
    expect(await imagesLeft([imageId])).toEqual([]);
  });
});
