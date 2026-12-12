/**
 * The image list is public content: an anonymous caller is served the images of published records
 * that are on their way or ready, and nothing else. An image that only a draft uses, and a failed,
 * trashed or deleted one, stay with the editors.
 *
 * Targets:
 * - packages/api/src/schema/image.ts › images
 * - packages/api/src/dao/image.ts › daoImage (query)
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getFactories, testDb } from "../../support/db";
import { ImageStatus, PublishStatus } from "../../support/factories";
import { expectData } from "../../support/graphql-result";

const IMAGES = "query { images { images { id } } }";

describe("the image list for an anonymous caller", () => {
  it("[BUG] KB-ZX9NPC lists no image that only a draft uses and no failed, trashed or deleted image", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const published = await f.location({
      status: PublishStatus.PUBLISHED,
      heroImage: true,
      images: [
        { status: ImageStatus.ERROR },
        { status: ImageStatus.TRASHED },
        { status: ImageStatus.DELETED },
      ],
    });
    const draft = await f.location({
      status: PublishStatus.DRAFT,
      heroImage: true,
    });
    const row = (id: number) =>
      testDb().location.findUniqueOrThrow({
        where: { id },
        include: { images: true },
      });
    const draftOnly = (await row(draft.id)).heroImageId as number;
    const failed = (await row(published.id)).images.map((i) => i.id);
    const shown = (await row(published.id)).heroImageId as number;

    const { images } = expectData<{
      images: { images: { id: number }[] };
    }>(await api.gql(IMAGES));
    const listed = images.images.map((i) => i.id);

    expect(listed).toContain(shown);
    expect(listed).not.toContain(draftOnly);
    for (const id of failed) expect(listed).not.toContain(id);
  });
});
