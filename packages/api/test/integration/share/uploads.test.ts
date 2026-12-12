/**
 * The upload routes with a link holder's token. Only `/image` takes it, and only for the shared
 * record: the `connectWith` must name that record by one of its own image relations. The image
 * belongs to the editor or administrator who made the link, and the upload sends the record to
 * review. Every refusal stores nothing.
 *
 * Targets:
 * - packages/api/src/uploads/createUploadRoute.ts › uploadOwnerId, createUploadRoute
 * - packages/api/src/uploads/shareConnect.ts › isSharedConnectWith
 * - packages/api/src/routes/image.ts › imageUploadSpec
 * - packages/api/src/dao/shareLink.ts › daoShareRecordChanged
 */
import { describe, expect, it } from "vitest";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { startTestApi } from "../../support/api";
import { PublishStatus } from "../../support/factories";
import { fixtureImages } from "../../support/images";
import { createShareLink, shareLogin } from "../../support/share";
import { listStoredFiles, storedUploads, upload } from "../../support/uploads";

const setUp = async (subject: "Location" | "Event" = "Location") => {
  const api = await startTestApi();
  const { users } = getBaseline();
  const record =
    subject === "Location"
      ? await getFactories().location({
          status: PublishStatus.PUBLISHED,
          ownerId: users.contributor.id,
        })
      : await getFactories().event({
          status: PublishStatus.PUBLISHED,
          ownerId: users.contributor.id,
        });
  const link = await createShareLink(subject, record.id, {
    createdById: users.administrator.id,
  });
  const session = await shareLogin(api, link.token);
  const img = await fixtureImages();
  return {
    api,
    record,
    link,
    img,
    token: session.accessToken,
    creatorId: users.administrator.id,
  };
};

const statusOf = async (subject: "Location" | "Event", id: number) =>
  subject === "Location"
    ? (await testDb().location.findUniqueOrThrow({ where: { id } })).status
    : (await testDb().event.findUniqueOrThrow({ where: { id } })).status;

describe("an upload by a link holder", () => {
  it("becomes the hero image of the shared location, owned by the link's creator, and sends the record to review", async () => {
    const { api, record, link, img, token, creatorId } = await setUp();

    const res = await upload(api, "/image", {
      file: { path: img.jpeg },
      fields: {
        connectWith: { heroImageLocations: { connect: { id: record.id } } },
      },
      token,
    });

    expect(res.status).toBe(200);
    const { id } = res.json<{ id: number }>();
    const image = await testDb().image.findUniqueOrThrow({ where: { id } });
    expect(image.ownerId).toBe(creatorId);
    const location = await testDb().location.findUniqueOrThrow({
      where: { id: record.id },
    });
    expect(location.heroImageId).toBe(id);
    expect(location.status).toBe(PublishStatus.FORREVIEW);
    expect(
      (await testDb().shareLink.findUniqueOrThrow({ where: { id: link.id } }))
        .lastSavedAt
    ).not.toBeNull();
  });

  it("joins the gallery of the shared location", async () => {
    const { api, record, img, token } = await setUp();

    const res = await upload(api, "/image", {
      file: { path: img.png },
      fields: { connectWith: { locations: { connect: { id: record.id } } } },
      token,
    });

    expect(res.status).toBe(200);
    const gallery = await testDb().location.findUniqueOrThrow({
      where: { id: record.id },
      include: { images: true },
    });
    expect(gallery.images.map((i) => i.id)).toEqual([
      res.json<{ id: number }>().id,
    ]);
    expect(gallery.status).toBe(PublishStatus.FORREVIEW);
  });

  it("becomes the hero image of the shared event", async () => {
    const { api, record, img, token, creatorId } = await setUp("Event");

    const res = await upload(api, "/image", {
      file: { path: img.jpeg },
      fields: {
        connectWith: { heroImageEvents: { connect: { id: record.id } } },
      },
      token,
    });

    expect(res.status).toBe(200);
    const event = await testDb().event.findUniqueOrThrow({
      where: { id: record.id },
    });
    expect(event.heroImageId).toBe(res.json<{ id: number }>().id);
    expect(event.status).toBe(PublishStatus.FORREVIEW);
    expect(
      (
        await testDb().image.findUniqueOrThrow({
          where: { id: event.heroImageId ?? 0 },
        })
      ).ownerId
    ).toBe(creatorId);
  });

  it("joins the gallery of the shared event, and a link to another event's gallery is refused", async () => {
    const { api, record, img, token } = await setUp("Event");
    const other = await getFactories().event();

    const res = await upload(api, "/image", {
      file: { path: img.png },
      fields: { connectWith: { events: { connect: { id: record.id } } } },
      token,
    });

    expect(res.status).toBe(200);
    const gallery = await testDb().event.findUniqueOrThrow({
      where: { id: record.id },
      include: { images: true },
    });
    expect(gallery.images.map((i) => i.id)).toEqual([
      res.json<{ id: number }>().id,
    ]);
    expect(gallery.status).toBe(PublishStatus.FORREVIEW);

    const filesBefore = listStoredFiles();
    const imagesBefore = (await storedUploads()).images.length;
    const refusedUpload = await upload(api, "/image", {
      file: { path: img.jpeg },
      fields: { connectWith: { events: { connect: { id: other.id } } } },
      token,
    });
    expect(refusedUpload.status).toBe(400);
    expect(listStoredFiles()).toEqual(filesBefore);
    expect((await storedUploads()).images).toHaveLength(imagesBefore);
  });

  const refused: [string, (id: number) => unknown, number][] = [
    ["no connectWith", () => undefined, 400],
    ["an empty connectWith", () => ({}), 400],
    ["the word null", () => "null", 400],
    [
      "another location",
      () => ({ heroImageLocations: { connect: { id: 999999 } } }),
      400,
    ],
    [
      "the shared record and another one",
      (id) => ({ heroImageLocations: { connect: [{ id }, { id: 999999 }] } }),
      400,
    ],
    [
      "a key of another kind of record",
      (id) => ({ heroImageEvents: { connect: { id } } }),
      400,
    ],
    ["a tour stop", (id) => ({ tourStops: { connect: { id } } }), 400],
    [
      "the shared record next to a profile",
      (id) => ({
        heroImageLocations: { connect: { id } },
        profileImageUsers: { connect: { id: getBaseline().users.editor.id } },
      }),
      400,
    ],
  ];

  for (const [label, connectWith, status] of refused)
    it(`answers ${status} and stores nothing with ${label}`, async () => {
      const { api, record, img, token } = await setUp();
      const filesBefore = listStoredFiles();

      const res = await upload(api, "/image", {
        file: { path: img.jpeg },
        fields: { connectWith: connectWith(record.id) },
        token,
      });

      expect(res.status).toBe(status);
      expect((await storedUploads()).images).toHaveLength(0);
      expect(listStoredFiles()).toEqual(filesBefore);
      expect(await statusOf("Location", record.id)).toBe(
        PublishStatus.PUBLISHED
      );
    });

  it("refuses /profileImage, /file and /import with 403 and stores nothing", async () => {
    const { api, record, img, token } = await setUp();
    const filesBefore = listStoredFiles();

    const profile = await upload(api, "/profileImage", {
      file: { path: img.jpeg },
      token,
    });
    const file = await upload(api, "/file", {
      file: { content: "%PDF-1.4", filename: "a.pdf", type: "application/pdf" },
      token,
    });
    const csv = await upload(api, "/import", {
      file: { content: "a,b\n1,2\n", filename: "a.csv", type: "text/csv" },
      token,
    });

    expect([profile.status, file.status, csv.status]).toEqual([403, 403, 403]);
    expect(listStoredFiles()).toEqual(filesBefore);
    expect((await storedUploads()).fileRows).toHaveLength(0);
    expect(await statusOf("Location", record.id)).toBe(PublishStatus.PUBLISHED);
  });

  it("is refused with 401 once the link is revoked", async () => {
    const { api, record, link, img, token } = await setUp();
    await testDb().shareLink.update({
      where: { id: link.id },
      data: { revokedAt: new Date() },
    });

    const res = await upload(api, "/image", {
      file: { path: img.jpeg },
      fields: {
        connectWith: { heroImageLocations: { connect: { id: record.id } } },
      },
      token,
    });

    expect(res.status).toBe(401);
    expect((await storedUploads()).images).toHaveLength(0);
  });
});
