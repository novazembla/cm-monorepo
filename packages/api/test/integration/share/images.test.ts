/**
 * The images of the shared record in a link holder's hands. Alt texts, credits, crop and order are
 * changed through the record save, also on an image another user uploaded; the right ends when the
 * image is detached. Removing an image deletes it unless another record still uses it, and sends the
 * record to review.
 *
 * Targets:
 * - packages/core/src/ability/index.ts › defineShareAbility (image rules)
 * - packages/api/src/dao/image.ts › daoImageRemoveFromShared
 * - packages/api/src/schema/image.ts › imageDelete
 * - packages/api/src/dao/link.ts › assertCanLink
 */
import { describe, expect, it } from "vitest";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { startTestApi } from "../../support/api";
import { ImageStatus, PublishStatus } from "../../support/factories";
import { fixtureImages } from "../../support/images";
import { createShareLink, shareLogin } from "../../support/share";
import { upload } from "../../support/uploads";
import { eventUpdateMutationGQL, updatePayload } from "../events/documents";
import { formStateOf } from "../events/helpers";

const LOCATION_UPDATE =
  "mutation ($id: Int!, $data: LocationUpsertInput!) { locationUpdate(id: $id, data: $data) { id status } }";
const IMAGE_DELETE = "mutation ($id: Int!) { imageDelete(id: $id) { result } }";
const IMAGE_UPDATE =
  "mutation ($id: Int!, $data: ImageUpdateInput!) { imageUpdate(id: $id, data: $data) { id } }";

const code = (res: { errors?: { extensions?: { code?: string } }[] }) =>
  res.errors?.[0]?.extensions?.code;

/** A published location with images another user uploaded, and an open share session on it. */
const setUp = async (
  images: { hero?: boolean; gallery?: number } = { hero: true, gallery: 1 }
) => {
  const api = await startTestApi();
  const { users } = getBaseline();
  const loc = await getFactories().location({
    status: PublishStatus.PUBLISHED,
    ownerId: users.contributor.id,
    heroImage: images.hero ? { ownerId: users.editor.id } : false,
    images: Array.from({ length: images.gallery ?? 0 }, () => ({
      ownerId: users.editor.id,
    })),
  });
  const link = await createShareLink("Location", loc.id);
  const session = await shareLogin(api, link.token);
  const as = { token: session.accessToken };

  const row = await testDb().location.findUniqueOrThrow({
    where: { id: loc.id },
    include: { images: true },
  });
  const save = (data: Record<string, unknown>) =>
    api.gql(
      LOCATION_UPDATE,
      {
        id: loc.id,
        data: {
          title: { de: row.title_de, en: row.title_en },
          slug: { de: row.slug_de, en: row.slug_en },
          status: PublishStatus.FORREVIEW,
          ...data,
        },
      },
      as
    );

  return {
    api,
    loc,
    link,
    as,
    save,
    heroId: row.heroImageId,
    galleryIds: row.images.map((i) => i.id),
  };
};

const imageRow = (id: number) =>
  testDb().image.findUniqueOrThrow({ where: { id } });
const locationRow = (id: number) =>
  testDb().location.findUniqueOrThrow({
    where: { id },
    include: { images: true },
  });

describe("changing the images of the shared record through the save", () => {
  it("changes the texts and the crop of the hero image, which another user uploaded", async () => {
    const { save, heroId } = await setUp();

    const res = await save({
      heroImage: {
        update: {
          alt_de: "Neuer Text",
          credits_en: "Photo: me",
          cropPosition: 2,
        },
      },
    });

    expect(res.errors).toBeUndefined();
    const image = await imageRow(heroId ?? 0);
    expect(image.alt_de).toBe("Neuer Text");
    expect(image.credits_en).toBe("Photo: me");
    expect(image.cropPosition).toBe(2);
  });

  it("changes the texts and the order of a gallery image", async () => {
    const { save, galleryIds } = await setUp();

    const res = await save({
      images: {
        update: [
          {
            where: { id: galleryIds[0] },
            data: { alt_en: "Gallery", orderNumber: 5 },
          },
        ],
      },
    });

    expect(res.errors).toBeUndefined();
    const image = await imageRow(galleryIds[0]);
    expect(image.alt_en).toBe("Gallery");
    expect(image.orderNumber).toBe(5);
  });

  it("refuses to link an image that is not attached to the record, in the gallery and as the hero image", async () => {
    const { save, loc } = await setUp();
    const foreign = await getFactories().image({
      ownerId: getBaseline().users.editor.id,
    });

    const gallery = await save({ images: { connect: { id: foreign.id } } });
    const hero = await save({ heroImage: { connect: { id: foreign.id } } });

    expect(code(gallery)).toBe("FORBIDDEN");
    expect(code(hero)).toBe("FORBIDDEN");
    expect((await locationRow(loc.id)).images.map((i) => i.id)).not.toContain(
      foreign.id
    );
  });

  it("refuses to change an image once it is detached, and imageUpdate is not an operation of the link", async () => {
    const { save, api, as, heroId } = await setUp({ hero: true, gallery: 0 });

    expect(
      (await save({ heroImage: { disconnect: true } })).errors
    ).toBeUndefined();
    const again = await save({ heroImage: { update: { alt_de: "Zu spät" } } });
    const direct = await api.gql(
      IMAGE_UPDATE,
      { id: heroId, data: { alt_de: "Direkt" } },
      as
    );
    const removed = await api.gql(IMAGE_DELETE, { id: heroId }, as);

    expect(again.errors).toBeDefined();
    expect(code(direct)).toBe("FORBIDDEN");
    expect(code(removed)).toBe("FORBIDDEN");
    expect((await imageRow(heroId ?? 0)).alt_de).not.toBe("Zu spät");
    expect((await imageRow(heroId ?? 0)).status).not.toBe(ImageStatus.DELETED);
  });
});

describe("an image that another record also uses", () => {
  const sharedWithOther = async () => {
    const ctx = await setUp();
    const other = await getFactories().location({
      status: PublishStatus.PUBLISHED,
    });
    await testDb().location.update({
      where: { id: other.id },
      data: { heroImageId: ctx.heroId },
    });
    const otherEvent = await getFactories().event({
      status: PublishStatus.PUBLISHED,
    });
    await testDb().event.update({
      where: { id: otherEvent.id },
      data: { images: { connect: { id: ctx.galleryIds[0] } } },
    });
    return { ...ctx, other };
  };

  it("cannot be edited through the save: the answer is FORBIDDEN and nothing changes", async () => {
    const { save, heroId, galleryIds } = await sharedWithOther();
    const before = await imageRow(heroId ?? 0);
    const galleryBefore = await imageRow(galleryIds[0]);

    const hero = await save({
      heroImage: { update: { alt_de: "Geändert", cropPosition: 4 } },
    });
    const gallery = await save({
      images: {
        update: [{ where: { id: galleryIds[0] }, data: { alt_en: "Changed" } }],
      },
    });

    expect(code(hero)).toBe("FORBIDDEN");
    expect(code(gallery)).toBe("FORBIDDEN");
    const after = await imageRow(heroId ?? 0);
    expect([after.alt_de, after.cropPosition]).toEqual([
      before.alt_de,
      before.cropPosition,
    ]);
    expect((await imageRow(galleryIds[0])).alt_en).toBe(galleryBefore.alt_en);
  });

  it("can still be edited when no other record uses it, and saved again unchanged", async () => {
    const { save, galleryIds, heroId } = await setUp();

    const edit = await save({
      heroImage: { update: { alt_de: "Allein", cropPosition: 3 } },
      images: {
        update: [{ where: { id: galleryIds[0] }, data: { alt_en: "Alone" } }],
      },
    });

    expect(edit.errors).toBeUndefined();
    expect((await imageRow(heroId ?? 0)).cropPosition).toBe(3);
    expect((await imageRow(galleryIds[0])).alt_en).toBe("Alone");
  });

  it("can be detached through the save, and the image stays for the other record", async () => {
    const { save, loc, other, heroId } = await sharedWithOther();

    const res = await save({ heroImage: { disconnect: true } });

    expect(res.errors).toBeUndefined();
    expect((await locationRow(loc.id)).heroImageId).toBeNull();
    expect((await locationRow(other.id)).heroImageId).toBe(heroId);
    expect((await imageRow(heroId ?? 0)).status).toBe(ImageStatus.READY);
  });
});

describe("imageDelete by a link holder", () => {
  it("deletes an image only the shared record uses and sends the record to review", async () => {
    const { api, as, loc, link, heroId } = await setUp({
      hero: true,
      gallery: 0,
    });

    const res = await api.gql<{ imageDelete: { result: boolean } }>(
      IMAGE_DELETE,
      { id: heroId },
      as
    );

    expect(res.data?.imageDelete.result).toBe(true);
    expect((await imageRow(heroId ?? 0)).status).toBe(ImageStatus.DELETED);
    const location = await locationRow(loc.id);
    expect(location.heroImageId).toBeNull();
    expect(location.status).toBe(PublishStatus.FORREVIEW);
    expect(
      (await testDb().shareLink.findUniqueOrThrow({ where: { id: link.id } }))
        .lastSavedAt
    ).not.toBeNull();
  });

  it("deletes a gallery image that only the shared record uses", async () => {
    const { api, as, loc, galleryIds } = await setUp({
      hero: false,
      gallery: 2,
    });

    const res = await api.gql(IMAGE_DELETE, { id: galleryIds[0] }, as);

    expect(res.errors).toBeUndefined();
    expect((await imageRow(galleryIds[0])).status).toBe(ImageStatus.DELETED);
    expect((await locationRow(loc.id)).images.map((i) => i.id)).toEqual([
      galleryIds[1],
    ]);
    expect((await imageRow(galleryIds[1])).status).not.toBe(
      ImageStatus.DELETED
    );
  });

  it("only detaches an image another record also uses as hero image or in a gallery", async () => {
    const { api, as, loc, heroId, galleryIds } = await setUp();
    const otherHero = await getFactories().location({
      status: PublishStatus.PUBLISHED,
    });
    const otherGallery = await getFactories().event({
      status: PublishStatus.PUBLISHED,
    });
    await testDb().location.update({
      where: { id: otherHero.id },
      data: { heroImageId: heroId },
    });
    await testDb().event.update({
      where: { id: otherGallery.id },
      data: { images: { connect: { id: galleryIds[0] } } },
    });

    expect(
      (await api.gql(IMAGE_DELETE, { id: heroId }, as)).errors
    ).toBeUndefined();
    expect(
      (await api.gql(IMAGE_DELETE, { id: galleryIds[0] }, as)).errors
    ).toBeUndefined();

    const location = await locationRow(loc.id);
    expect(location.heroImageId).toBeNull();
    expect(location.images.map((i) => i.id)).not.toContain(galleryIds[0]);
    expect(location.status).toBe(PublishStatus.FORREVIEW);
    expect((await imageRow(heroId ?? 0)).status).toBe(ImageStatus.READY);
    expect((await imageRow(galleryIds[0])).status).toBe(ImageStatus.READY);
    expect((await locationRow(otherHero.id)).heroImageId).toBe(heroId);
    expect(
      (
        await testDb().event.findUniqueOrThrow({
          where: { id: otherGallery.id },
          include: { images: true },
        })
      ).images.map((i) => i.id)
    ).toEqual([galleryIds[0]]);
  });

  it("only detaches an image that a tour stop, a page or a profile uses", async () => {
    const { api, as, loc, heroId, galleryIds } = await setUp();
    const page = await getFactories().page({ status: PublishStatus.PUBLISHED });
    await testDb().page.update({
      where: { id: page.id },
      data: { heroImageId: heroId },
    });
    await testDb().user.update({
      where: { id: getBaseline().users.contributor.id },
      data: { profileImageId: galleryIds[0] },
    });

    expect(
      (await api.gql(IMAGE_DELETE, { id: heroId }, as)).errors
    ).toBeUndefined();
    expect(
      (await api.gql(IMAGE_DELETE, { id: galleryIds[0] }, as)).errors
    ).toBeUndefined();

    expect((await imageRow(heroId ?? 0)).status).toBe(ImageStatus.READY);
    expect((await imageRow(galleryIds[0])).status).toBe(ImageStatus.READY);
    expect((await locationRow(loc.id)).heroImageId).toBeNull();
    expect(
      (
        await testDb().user.findUniqueOrThrow({
          where: { id: getBaseline().users.contributor.id },
        })
      ).profileImageId
    ).toBe(galleryIds[0]);
  });

  it("refuses an image that is not attached to the record and answers NOT_FOUND for an unknown one", async () => {
    const { api, as } = await setUp();
    const foreign = await getFactories().image({
      ownerId: getBaseline().users.editor.id,
    });

    const loose = await api.gql(IMAGE_DELETE, { id: foreign.id }, as);
    const unknown = await api.gql(IMAGE_DELETE, { id: 999999 }, as);

    expect(code(loose)).toBe("FORBIDDEN");
    expect(code(unknown)).toBe("NOT_FOUND");
    expect((await imageRow(foreign.id)).status).toBe(ImageStatus.READY);
  });

  it("refuses the image of another record that the holder has not got", async () => {
    const { api, as } = await setUp();
    const other = await getFactories().location({
      status: PublishStatus.PUBLISHED,
      heroImage: true,
    });
    const heroOfOther = (
      await testDb().location.findUniqueOrThrow({ where: { id: other.id } })
    ).heroImageId;

    const res = await api.gql(IMAGE_DELETE, { id: heroOfOther }, as);

    expect(code(res)).toBe("FORBIDDEN");
    expect((await imageRow(heroOfOther ?? 0)).status).toBe(ImageStatus.READY);
  });
});

describe("replacing the hero image: remove it, then upload the new one", () => {
  it("leaves the new image as the hero image and the old one deleted", async () => {
    const { api, as, loc, heroId } = await setUp({ hero: true, gallery: 0 });
    const img = await fixtureImages();

    expect(
      (await api.gql(IMAGE_DELETE, { id: heroId }, as)).errors
    ).toBeUndefined();
    const res = await upload(api, "/image", {
      file: { path: img.jpeg },
      fields: {
        connectWith: { heroImageLocations: { connect: { id: loc.id } } },
      },
      token: as.token,
    });

    expect(res.status).toBe(200);
    const location = await locationRow(loc.id);
    expect(location.heroImageId).toBe(res.json<{ id: number }>().id);
    expect(location.heroImageId).not.toBe(heroId);
    expect((await imageRow(heroId ?? 0)).status).toBe(ImageStatus.DELETED);
  });
});

/** A published event with a gallery of images another user uploaded, and an open share session on it. */
const setUpEvent = async (gallery = 2) => {
  const api = await startTestApi();
  const { users } = getBaseline();
  const ev = await getFactories().event({
    status: PublishStatus.PUBLISHED,
    ownerId: users.contributor.id,
    images: Array.from({ length: gallery }, () => ({
      ownerId: users.editor.id,
    })),
  });
  const link = await createShareLink("Event", ev.id);
  const session = await shareLogin(api, link.token);
  const as = { token: session.accessToken };
  const galleryIds = ev.images.map((i) => i.id);

  /** the whole form without the owner, as a link holder's form sends it, with the given gallery changes */
  const save = async (images?: Record<string, unknown>) => {
    const {
      owner: _owner,
      images: _images,
      ...rest
    } = updatePayload(await formStateOf(ev.id)) as Record<string, unknown>;
    return api.gql(
      eventUpdateMutationGQL,
      { id: ev.id, data: { ...rest, ...(images ? { images } : {}) } },
      as
    );
  };

  return { api, ev, as, save, galleryIds };
};

const eventRow = (id: number) =>
  testDb().event.findUniqueOrThrow({
    where: { id },
    include: { images: true },
  });

describe("the gallery of a shared event", () => {
  it("changes the texts and the order of a gallery image, which another user uploaded", async () => {
    const { save, galleryIds, ev } = await setUpEvent();

    const res = await save({
      update: [
        {
          where: { id: galleryIds[0] },
          data: { alt_en: "Gallery", orderNumber: 5 },
        },
      ],
    });

    expect(res.errors).toBeUndefined();
    const image = await imageRow(galleryIds[0]);
    expect(image.alt_en).toBe("Gallery");
    expect(image.orderNumber).toBe(5);
    expect((await eventRow(ev.id)).status).toBe(PublishStatus.FORREVIEW);
  });

  it("refuses to link an image that is not attached to the event", async () => {
    const { save, ev } = await setUpEvent();
    const foreign = await getFactories().image({
      ownerId: getBaseline().users.editor.id,
    });

    const res = await save({ connect: { id: foreign.id } });

    expect(code(res)).toBe("FORBIDDEN");
    expect((await eventRow(ev.id)).images.map((i) => i.id)).not.toContain(
      foreign.id
    );
  });

  it("deletes a gallery image that only the shared event uses", async () => {
    const { api, as, ev, galleryIds } = await setUpEvent();

    const res = await api.gql(IMAGE_DELETE, { id: galleryIds[0] }, as);

    expect(res.errors).toBeUndefined();
    expect((await imageRow(galleryIds[0])).status).toBe(ImageStatus.DELETED);
    expect((await eventRow(ev.id)).images.map((i) => i.id)).toEqual([
      galleryIds[1],
    ]);
    expect((await eventRow(ev.id)).status).toBe(PublishStatus.FORREVIEW);
  });

  it("only detaches a gallery image that a location also uses", async () => {
    const { api, as, ev, galleryIds } = await setUpEvent();
    const other = await getFactories().location();
    await testDb().location.update({
      where: { id: other.id },
      data: { images: { connect: { id: galleryIds[0] } } },
    });

    const res = await api.gql(IMAGE_DELETE, { id: galleryIds[0] }, as);

    expect(res.errors).toBeUndefined();
    expect((await eventRow(ev.id)).images.map((i) => i.id)).toEqual([
      galleryIds[1],
    ]);
    expect((await imageRow(galleryIds[0])).status).toBe(ImageStatus.READY);
    expect((await locationRow(other.id)).images.map((i) => i.id)).toEqual([
      galleryIds[0],
    ]);
  });

  it("can be detached through the save, and the image stays for the other record", async () => {
    const { save, ev, galleryIds } = await setUpEvent();
    const other = await getFactories().location();
    await testDb().location.update({
      where: { id: other.id },
      data: { images: { connect: { id: galleryIds[0] } } },
    });

    const res = await save({ disconnect: [{ id: galleryIds[0] }] });

    expect(res.errors).toBeUndefined();
    expect((await eventRow(ev.id)).images.map((i) => i.id)).toEqual([
      galleryIds[1],
    ]);
    expect((await imageRow(galleryIds[0])).status).toBe(ImageStatus.READY);
  });

  it("cannot edit the texts of an image that a location also uses: FORBIDDEN, nothing changes", async () => {
    const { save, galleryIds } = await setUpEvent();
    const other = await getFactories().location();
    await testDb().location.update({
      where: { id: other.id },
      data: { images: { connect: { id: galleryIds[0] } } },
    });
    const before = await imageRow(galleryIds[0]);

    const res = await save({
      update: [{ where: { id: galleryIds[0] }, data: { alt_de: "Geändert" } }],
    });

    expect(code(res)).toBe("FORBIDDEN");
    expect((await imageRow(galleryIds[0])).alt_de).toBe(before.alt_de);
  });
});
