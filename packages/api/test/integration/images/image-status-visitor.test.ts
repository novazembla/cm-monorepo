/**
 * The status of an image is answered to the callers who may ask for it. A visitor (no login, or the
 * role `user`) gets an answer for an image that a published record uses, in any status (a
 * processing one turns ready), and for a suggestion image only with the claim key that the upload
 * answered. Any other image answers as an id that does not exist, so a caller cannot probe ids.
 * Contributor, editor and administrator ask for every image.
 *
 * Targets:
 * - packages/api/src/dao/image.ts › daoImageGetStatusById
 * - packages/api/src/dao/publicImages.ts › statusImagesWhere
 * - packages/api/src/schema/image.ts › imageStatus
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getFactories, testDb } from "../../support/db";
import { ImageStatus, PublishStatus } from "../../support/factories";
import { createShareLink, shareLogin } from "../../support/share";
import { suggestionClaimKey } from "../../support/suggestion-claim";

const STATUS = `query ($id: Int!, $claimKey: String) { imageStatus(id: $id, claimKey: $claimKey) { id status } }`;

const setUp = async () => {
  const api = await startTestApi();
  const f = getFactories();

  const live = await f.location({
    status: PublishStatus.PUBLISHED,
    images: [{ status: ImageStatus.PROCESSING }, { status: ImageStatus.ERROR }],
  });
  const liveRow = await testDb().location.findUniqueOrThrow({
    where: { id: live.id },
    include: { images: { orderBy: { id: "asc" } } },
  });
  const [processing, failed] = liveRow.images.map((i) => i.id);

  const draft = await f.location({
    status: PublishStatus.DRAFT,
    heroImage: true,
  });
  const draftOnly = (
    await testDb().location.findUniqueOrThrow({ where: { id: draft.id } })
  ).heroImageId as number;

  const unused = (await f.image()).id;
  const suggestion = await f.image({ type: "suggestion" });
  const otherSuggestion = await f.image({ type: "suggestion" });

  const ask = async (
    id: number,
    options: Parameters<typeof api.gql>[2] = {},
    claimKey?: string
  ) => {
    const res = await api.gql(STATUS, { id, claimKey }, options);
    return {
      status: (res.data as { imageStatus?: { status: number } } | null)
        ?.imageStatus?.status,
      error: res.errors?.map((e) => ({
        message: e.message,
        code: e.extensions?.code,
      })),
    };
  };
  const missing = (await ask(999999)).error;

  return {
    api,
    ask,
    missing,
    processing,
    failed,
    draftOnly,
    unused,
    suggestion,
    otherSuggestion,
    keyOf: (image: { id: number; nanoid: string }) => suggestionClaimKey(image),
  };
};

describe("imageStatus for a visitor", () => {
  it("answers an image that a published record uses, in any status", async () => {
    const { ask, processing, failed } = await setUp();

    expect((await ask(processing)).status).toBe(ImageStatus.PROCESSING);
    expect((await ask(failed)).status).toBe(ImageStatus.ERROR);
  });

  it("answers an image that only a draft uses, and an unused one, as an id that does not exist", async () => {
    const { ask, missing, draftOnly, unused } = await setUp();

    expect((await ask(draftOnly)).error).toEqual(missing);
    expect((await ask(unused)).error).toEqual(missing);
    expect(missing).toEqual([{ message: "Not found", code: "NOT_FOUND" }]);
  });

  it("answers a suggestion image with its claim key only", async () => {
    const { ask, missing, suggestion, otherSuggestion, keyOf } = await setUp();

    expect((await ask(suggestion.id)).error).toEqual(missing);
    expect(
      (await ask(suggestion.id, {}, await keyOf(otherSuggestion))).error
    ).toEqual(missing);
    expect((await ask(suggestion.id, {}, "nonsense")).error).toEqual(missing);
    expect((await ask(suggestion.id, {}, await keyOf(suggestion))).status).toBe(
      ImageStatus.READY
    );
  });

  it("answers a suggestion image that a published record uses, without a claim key", async () => {
    const { ask, missing, draftOnly } = await setUp();
    const f = getFactories();
    const used = await f.location({
      status: PublishStatus.PUBLISHED,
      heroImage: true,
      images: 1,
    });
    const usedRow = await testDb().location.findUniqueOrThrow({
      where: { id: used.id },
      include: { images: true },
    });
    const hero = { id: usedRow.heroImageId as number };
    const galleryImage = usedRow.images[0];
    const draft = await f.location({
      status: PublishStatus.DRAFT,
      heroImage: true,
    });
    const draftHero = {
      id: (
        await testDb().location.findUniqueOrThrow({ where: { id: draft.id } })
      ).heroImageId as number,
    };
    await testDb().image.updateMany({
      where: { id: { in: [hero.id, galleryImage.id, draftHero.id] } },
      data: { type: "suggestion" },
    });

    expect((await ask(hero.id)).status).toBe(ImageStatus.READY);
    expect((await ask(galleryImage.id)).status).toBe(ImageStatus.READY);
    expect((await ask(draftHero.id)).error).toEqual(missing);
    expect((await ask(draftOnly)).error).toEqual(missing);
  });

  it("serves the role user like a visitor", async () => {
    const { api, ask, missing, processing, draftOnly, suggestion, keyOf } =
      await setUp();
    const user = { as: await api.loginAs("user") };

    expect((await ask(processing, user)).status).toBe(ImageStatus.PROCESSING);
    expect((await ask(draftOnly, user)).error).toEqual(missing);
    expect((await ask(suggestion.id, user)).error).toEqual(missing);
    expect(
      (await ask(suggestion.id, user, await keyOf(suggestion))).status
    ).toBe(ImageStatus.READY);
  });
});

describe("imageStatus for the staff", () => {
  it.each(["contributor", "editor", "administrator"] as const)(
    "answers a %s every image, without a claim key",
    async (role) => {
      const { api, ask, draftOnly, unused, suggestion } = await setUp();
      const as = { as: await api.loginAs(role) };

      expect((await ask(draftOnly, as)).status).toBe(ImageStatus.READY);
      expect((await ask(unused, as)).status).toBe(ImageStatus.READY);
      expect((await ask(suggestion.id, as)).status).toBe(ImageStatus.READY);
    }
  );
});

describe("imageStatus for the holder of an edit link", () => {
  it("answers an image of the shared record and any other unpublished record's image as an id that does not exist", async () => {
    const { api, ask, missing, draftOnly } = await setUp();
    const f = getFactories();
    const shared = await f.location({
      status: PublishStatus.DRAFT,
      heroImage: true,
      images: 1,
    });
    const sharedRow = await testDb().location.findUniqueOrThrow({
      where: { id: shared.id },
      include: { images: true },
    });
    const link = await createShareLink("Location", shared.id);
    const as = { token: (await shareLogin(api, link.token)).accessToken };

    expect((await ask(sharedRow.heroImageId as number, as)).status).toBe(
      ImageStatus.READY
    );
    expect((await ask(sharedRow.images[0].id, as)).status).toBe(
      ImageStatus.READY
    );
    expect((await ask(draftOnly, as)).error).toEqual(missing);
  });
});
