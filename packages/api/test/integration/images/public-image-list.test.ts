/**
 * The image list serves each reader what the reader may see. A visitor (no login, or the role
 * `user`) is served the images that a published record uses, as a hero image or in a gallery, and
 * nothing else: no image that only a draft uses, no unused image, no failed, trashed or deleted
 * image, no profile image. A contributor, an editor and an administrator read every image. The
 * share session of an edit link may not run the query. An image
 * that is still processing is listed, as the website's status poll needs it. A client filter
 * cannot widen what a visitor is served.
 *
 * Targets:
 * - packages/api/src/schema/image.ts › images
 * - packages/api/src/dao/image.ts › daoImage (list restriction)
 * - packages/api/src/dao/publicImages.ts › listedImagesWhere
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getFactories, testDb } from "../../support/db";
import { ImageStatus, PublishStatus } from "../../support/factories";
import { expectData } from "../../support/graphql-result";
import { createShareLink, shareLogin } from "../../support/share";

const IMAGES =
  "query ($where: JSON) { images(where: $where) { totalCount images { id } } }";

const heroIdOf = async (
  model: "location" | "event" | "tour" | "page",
  id: number
): Promise<number> => {
  const row = (await (
    testDb()[model] as unknown as {
      findUniqueOrThrow(a: object): Promise<{ heroImageId: number }>;
    }
  ).findUniqueOrThrow({ where: { id } })) as { heroImageId: number };
  return row.heroImageId;
};

const setUp = async () => {
  const api = await startTestApi();
  const f = getFactories();
  const live = PublishStatus.PUBLISHED;
  const draft = PublishStatus.DRAFT;

  const loc = await f.location({
    status: live,
    heroImage: true,
    images: [
      {},
      { status: ImageStatus.PROCESSING },
      { status: ImageStatus.ERROR },
      { status: ImageStatus.TRASHED },
      { status: ImageStatus.DELETED },
    ],
  });
  const locRow = await testDb().location.findUniqueOrThrow({
    where: { id: loc.id },
    include: { images: { orderBy: { id: "asc" } } },
  });
  const [galleryReady, galleryProcessing, ...galleryFailed] = locRow.images.map(
    (i) => i.id
  );

  const draftLoc = await f.location({
    status: draft,
    heroImage: true,
    images: 1,
  });
  const draftRow = await testDb().location.findUniqueOrThrow({
    where: { id: draftLoc.id },
    include: { images: true },
  });

  const event = await f.event({ status: live, heroImage: true });
  const page = await f.page({ status: live, heroImage: true });
  const tour = await f.tour({ status: live, heroImage: true });
  const stop = await f.tourStop({
    tourId: tour.id,
    locationId: loc.id,
    heroImage: true,
    images: 1,
  });
  const stopRow = await testDb().tourStop.findUniqueOrThrow({
    where: { id: stop.id },
    include: { images: true },
  });
  const draftTour = await f.tour({ status: draft });
  const hiddenStop = await f.tourStop({
    tourId: draftTour.id,
    locationId: loc.id,
    heroImage: true,
  });
  const eventWithGallery = await f.event({ status: live, images: 1 });
  const eventGalleryImage = (
    await testDb().event.findUniqueOrThrow({
      where: { id: eventWithGallery.id },
      include: { images: true },
    })
  ).images[0].id;
  const draftLoc2 = await f.location({ status: draft });
  const stopAtDraftLocation = await f.tourStop({
    tourId: tour.id,
    locationId: draftLoc2.id,
    heroImage: true,
  });
  const unused = await f.image();
  const profile = await f.image();
  await testDb().user.update({
    where: { id: (await f.user({ role: "user" })).id },
    data: { profileImageId: profile.id },
  });

  const published = [
    await heroIdOf("location", loc.id),
    galleryReady,
    galleryProcessing,
    await heroIdOf("event", event.id),
    eventGalleryImage,
    await heroIdOf("page", page.id),
    await heroIdOf("tour", tour.id),
    ...[
      (await testDb().tourStop.findUniqueOrThrow({ where: { id: stop.id } }))
        .heroImageId as number,
    ],
    ...stopRow.images.map((i) => i.id),
  ];
  const hidden = {
    draftOnly: [
      draftRow.heroImageId as number,
      ...draftRow.images.map((i) => i.id),
    ],
    failed: galleryFailed,
    unused: unused.id,
    profile: profile.id,
    stopAtDraftLocation: (
      await testDb().tourStop.findUniqueOrThrow({
        where: { id: stopAtDraftLocation.id },
      })
    ).heroImageId as number,
    stopOfDraftTour: (
      await testDb().tourStop.findUniqueOrThrow({
        where: { id: hiddenStop.id },
      })
    ).heroImageId as number,
  };

  const listed = async (
    options: Parameters<typeof api.gql>[2] = {},
    where?: unknown
  ) => {
    const { images } = expectData<{
      images: { totalCount: number; images: { id: number }[] };
    }>(await api.gql(IMAGES, { where }, options));
    return { ids: images.images.map((i) => i.id), total: images.totalCount };
  };

  return { api, f, loc, published, hidden, listed, galleryProcessing };
};

describe("the image list", () => {
  it("lists no image that only a draft uses and no failed, trashed or deleted image, for a visitor", async () => {
    const { published, hidden, listed } = await setUp();
    const { ids, total } = await listed();

    expect([...ids].sort((a, b) => a - b)).toEqual(
      [...published].sort((a, b) => a - b)
    );
    expect(total).toBe(published.length);
    for (const id of [
      ...hidden.draftOnly,
      ...hidden.failed,
      hidden.unused,
      hidden.profile,
      hidden.stopOfDraftTour,
      hidden.stopAtDraftLocation,
    ])
      expect(ids).not.toContain(id);
  });

  it("lists a processing image of a published record for a visitor", async () => {
    const { galleryProcessing, listed } = await setUp();

    expect((await listed()).ids).toContain(galleryProcessing);
  });

  it("serves the role user like a visitor", async () => {
    const { api, published, listed } = await setUp();
    const user = await api.loginAs("user");
    const { ids } = await listed({ as: user });

    expect(ids.length).toBe(published.length);
  });

  it("a client filter cannot widen what a visitor is served", async () => {
    const { published, hidden, listed } = await setUp();
    const byStatus = await listed(
      {},
      { status: { in: [ImageStatus.ERROR, ImageStatus.DELETED] } }
    );
    const byId = await listed(
      {},
      { id: { in: [...hidden.draftOnly, hidden.unused, ...published] } }
    );

    expect(byStatus.ids).toEqual([]);
    expect(byStatus.total).toBe(0);
    expect(byId.ids.length).toBe(published.length);
  });

  it.each(["contributor", "editor", "administrator"] as const)(
    "serves a %s every image",
    async (role) => {
      const { api, published, hidden, listed } = await setUp();
      const session = await api.loginAs(role);
      const { ids } = await listed({ as: session });

      for (const id of [
        ...published,
        ...hidden.draftOnly,
        ...hidden.failed,
        hidden.unused,
        hidden.profile,
      ])
        expect(ids).toContain(id);
    }
  );

  it("is not open to the holder of an edit link at all (the share session may not run it)", async () => {
    const { api, f } = await setUp();
    const shared = await f.location({ status: PublishStatus.DRAFT });
    const link = await createShareLink("Location", shared.id);
    const session = await shareLogin(api, link.token);
    const res = await api.gql(IMAGES, {}, { token: session.accessToken });

    expect(res.errors?.[0]?.extensions?.code).toBe("FORBIDDEN");
  });
});
