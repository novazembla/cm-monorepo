/**
 * A save that leaves more than ten images in the gallery of a location or event is refused with
 * BAD_USER_INPUT and "A gallery holds at most 10 images."; the gallery and the image texts stay as they
 * were. The count is of the gallery the save leaves, so swapping one image on a full gallery passes. A
 * create with eleven is refused too. Tour stop galleries are not limited. A save held before its write
 * does not slip past an upload that fills the gallery meanwhile.
 *
 * Targets:
 * - packages/api/src/dao/model.ts › create, update
 * - packages/api/src/dao/galleryLimit.ts
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getFactories, testDb } from "../../support/db";
import { fixtureImages } from "../../support/images";
import { apiModule, holdCall } from "../../support/interleave";
import { upload } from "../../support/uploads";
import {
  UPDATE_STOP,
  updatePayload as stopPayload,
} from "../tour-stops/documents";
import {
  eventCreateMutationGQL,
  eventUpdateMutationGQL,
} from "../events/documents";
import { createPayload as eventCreatePayload } from "../events/documents";

const MESSAGE = "A gallery holds at most 10 images.";
const LOCATION_UPDATE =
  "mutation ($id: Int!, $data: LocationUpsertInput!) { locationUpdate(id: $id, data: $data) { id } }";
const LOCATION_CREATE =
  "mutation ($data: LocationUpsertInput!) { locationCreate(data: $data) { id } }";

const ids = (rows: { id: number }[]) => rows.map((r) => ({ id: r.id }));
const codeOf = (res: { errors?: { extensions?: { code?: string } }[] }) =>
  res.errors?.[0]?.extensions?.code;

type Kind = "location" | "event";

/** The save of one record with the given gallery input and what it needs besides. */
const setUp = async (kind: Kind, images: number) => {
  const api = await startTestApi();
  const editor = await api.loginAs("editor");
  const f = getFactories();
  const rec =
    kind === "location"
      ? await f.location({ images })
      : await f.event({ images });
  const row =
    kind === "location"
      ? await testDb().location.findUniqueOrThrow({ where: { id: rec.id } })
      : await testDb().event.findUniqueOrThrow({ where: { id: rec.id } });

  const save = (galleryInput: Record<string, unknown>) =>
    api.gql(
      kind === "location" ? LOCATION_UPDATE : eventUpdateMutationGQL,
      {
        id: rec.id,
        data: {
          title: { de: row.title_de, en: row.title_en },
          slug: { de: row.slug_de, en: row.slug_en },
          status: row.status,
          ...(kind === "event"
            ? {
                isFree: false,
                ticketFee: "",
                organiser: "",
                dates: [],
              }
            : {}),
          images: galleryInput,
        },
      },
      { as: editor }
    );
  const gallery = async () =>
    (kind === "location"
      ? await testDb().image.findMany({
          where: { locations: { some: { id: rec.id } } },
          orderBy: { id: "asc" },
        })
      : await testDb().image.findMany({
          where: { events: { some: { id: rec.id } } },
          orderBy: { id: "asc" },
        })
    ).map((i) => i.id);

  return { api, editor, rec, row, save, gallery, f };
};

describe.each(["location", "event"] as const)("a %s save", (kind) => {
  it("with eleven images through set is refused: the gallery and the texts stay", async () => {
    const { save, gallery, f } = await setUp(kind, 10);
    const before = await gallery();
    const extra = await f.image({ alt: { de: "Alt", en: "Old" } });

    const res = await save({
      set: [...before.map((id) => ({ id })), { id: extra.id }],
      update: [{ where: { id: extra.id }, data: { alt_de: "Neu" } }],
    });

    expect(codeOf(res)).toBe("BAD_USER_INPUT");
    expect(res.errors?.[0]?.message).toBe(MESSAGE);
    expect(await gallery()).toEqual(before);
    expect(
      (await testDb().image.findUniqueOrThrow({ where: { id: extra.id } }))
        .alt_de
    ).toBe("Alt");
  });

  it("that connects an eleventh image to a gallery of ten is refused", async () => {
    const { save, gallery, f } = await setUp(kind, 10);
    const before = await gallery();
    const extra = await f.image();

    const res = await save({ connect: [{ id: extra.id }] });

    expect(codeOf(res)).toBe("BAD_USER_INPUT");
    expect(res.errors?.[0]?.message).toBe(MESSAGE);
    expect(await gallery()).toEqual(before);
  });

  it("with ten images passes", async () => {
    const { save, gallery, f } = await setUp(kind, 9);
    const extra = await f.image();
    const before = await gallery();

    const res = await save({
      set: [...before.map((id) => ({ id })), { id: extra.id }],
    });

    expect(res.errors).toBeUndefined();
    expect(await gallery()).toEqual([...before, extra.id]);
  });

  it("that lets go of one image and connects another on a gallery of ten passes", async () => {
    const { save, gallery, f } = await setUp(kind, 10);
    const before = await gallery();
    const extra = await f.image();

    const res = await save({
      disconnect: [{ id: before[0] }],
      connect: [{ id: extra.id }],
    });

    expect(res.errors).toBeUndefined();
    expect(await gallery()).toEqual([...before.slice(1), extra.id]);
  });
});

describe("a create", () => {
  it("of a location with eleven images is refused and stores nothing; with ten it passes", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const images = await Promise.all(
      Array.from({ length: 11 }, () => getFactories().image())
    );
    const data = (list: { id: number }[]) => ({
      title: { de: "Neu", en: "New" },
      slug: { de: "neu", en: "new" },
      status: 1,
      owner: { connect: { id: editor.user.id } },
      images: { connect: ids(list) },
    });

    const refused = await api.gql(
      LOCATION_CREATE,
      { data: data(images) },
      { as: editor }
    );
    expect(codeOf(refused)).toBe("BAD_USER_INPUT");
    expect(refused.errors?.[0]?.message).toBe(MESSAGE);
    expect(await testDb().location.count()).toBe(0);

    const ok = await api.gql(
      LOCATION_CREATE,
      { data: data(images.slice(0, 10)) },
      { as: editor }
    );
    expect(ok.errors).toBeUndefined();
    expect(await testDb().location.count()).toBe(1);
  });

  it("of an event with eleven images is refused and stores nothing; with ten it passes", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const images = await Promise.all(
      Array.from({ length: 11 }, () => getFactories().image())
    );
    const data = (list: { id: number }[]) => ({
      ...eventCreatePayload({ ownerId: editor.user.id }),
      images: { connect: ids(list) },
    });

    const refused = await api.gql(
      eventCreateMutationGQL,
      { data: data(images) },
      { as: editor }
    );
    expect(codeOf(refused)).toBe("BAD_USER_INPUT");
    expect(refused.errors?.[0]?.message).toBe(MESSAGE);
    expect(await testDb().event.count()).toBe(0);

    const ok = await api.gql(
      eventCreateMutationGQL,
      { data: data(images.slice(0, 10)) },
      { as: editor }
    );
    expect(ok.errors).toBeUndefined();
    expect(await testDb().event.count()).toBe(1);
  });
});

describe("a tour stop", () => {
  it("saves a gallery of eleven images: its gallery is not limited", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const f = getFactories();
    const loc = await f.location();
    const tour = await f.tour();
    const stop = await f.tourStop({ tourId: tour.id, locationId: loc.id });
    const images = await Promise.all(
      Array.from({ length: 11 }, () => f.image())
    );

    const res = await api.gql(
      UPDATE_STOP,
      {
        id: stop.id,
        data: stopPayload({
          title: "Halt",
          locationId: loc.id,
          images: images.map((i) => ({ id: i.id, alt: "a", credits: "c" })),
        }),
      },
      { as: editor }
    );

    expect(res.errors).toBeUndefined();
    expect(
      await testDb().image.count({
        where: { tourStops: { some: { id: stop.id } } },
      })
    ).toBe(11);
  });
});

describe("a save held before its write", () => {
  it("does not slip past an upload that fills the gallery meanwhile: the save is refused and the gallery holds ten", async () => {
    const { api, editor, rec, row, f, gallery } = await setUp("location", 9);
    const extra = await f.image();
    const shared =
      await apiModule<typeof import("../../../src/dao/shared")>("dao/shared");
    // runs after the checks of the save and before its write
    const hold = holdCall(shared, "daoSharedCheckSlugUnique");

    const saving = api.gql(
      LOCATION_UPDATE,
      {
        id: rec.id,
        data: {
          title: { de: row.title_de, en: row.title_en },
          slug: { de: row.slug_de, en: row.slug_en },
          status: row.status,
          images: { connect: [{ id: extra.id }] },
        },
      },
      { as: editor }
    );
    await hold.reached;
    const img = await fixtureImages();
    const uploaded = await upload(api, "/image", {
      file: { path: img.jpeg, type: "image/jpeg" },
      fields: { connectWith: { locations: { connect: { id: rec.id } } } },
      as: editor,
    });
    expect(uploaded.status).toBe(200);
    hold.release();
    const saved = await saving;

    expect(codeOf(saved)).toBe("BAD_USER_INPUT");
    expect(await gallery()).toHaveLength(10);
    expect(await gallery()).not.toContain(extra.id);
  });
});
