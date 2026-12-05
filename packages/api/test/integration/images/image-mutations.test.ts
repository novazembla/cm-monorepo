/**
 * GraphQL `imageUpdate` / `imageDelete`: ownership.
 *
 * Intended behaviour (plan round two §4.1): updating or deleting another user's image without
 * editor rights is rejected, and the image stays unchanged. A contributor may still change
 * their own images.
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { ImageStatus } from "../../support/factories";
import { IMAGE_DELETE, IMAGE_UPDATE } from "./documents";
import { expectFound } from "../../support/graphql-result";

describe("a contributor and another user's image", () => {
  it("imageUpdate by a contributor on an editor's image is rejected; meta and owner stay unchanged", async () => {
    const api = await startTestApi();
    const { editor } = getBaseline().users;
    const { id } = await getFactories().image({ ownerId: editor.id });
    const before = expectFound(
      await testDb().image.findUnique({ where: { id } }),
      "before"
    );
    const contributor = await api.loginAs("contributor");

    const res = await api.gql<{ imageUpdate: unknown }>(
      IMAGE_UPDATE,
      {
        id,
        data: {
          ownerId: contributor.user.id,
          meta: { ...(before.meta as object), originalFilePath: "/etc/hosts" },
        },
      },
      { as: contributor }
    );

    expect(res.errors?.length ?? 0).toBeGreaterThan(0);
    const after = await testDb().image.findUnique({ where: { id } });
    expect(after?.ownerId).toBe(editor.id);
    expect(after?.meta).toEqual(before.meta);
  });

  it("imageDelete by a contributor on the hero image of an editor's event is rejected; the image stays READY and connected", async () => {
    const api = await startTestApi();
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
    const contributor = await api.loginAs("contributor");

    const res = await api.gql(
      IMAGE_DELETE,
      { id: heroImageId },
      { as: contributor }
    );

    expect(res.errors?.length ?? 0).toBeGreaterThan(0);
    expect(
      (await testDb().image.findUnique({ where: { id: heroImageId } }))?.status
    ).toBe(ImageStatus.READY);
    expect(
      (await testDb().event.findUnique({ where: { id: ev.id } }))?.heroImageId
    ).toBe(heroImageId);
  });
});

describe("a contributor and their own image (correct today)", () => {
  it("imageUpdate by a contributor on their own image succeeds", async () => {
    const api = await startTestApi();
    const contributor = await api.loginAs("contributor");
    const { id } = await getFactories().image({ ownerId: contributor.user.id });
    const before = expectFound(
      await testDb().image.findUnique({ where: { id } }),
      "before"
    );

    const res = await api.gql<{ imageUpdate: unknown }>(
      IMAGE_UPDATE,
      { id, data: { ownerId: contributor.user.id, meta: before.meta } },
      { as: contributor }
    );

    expect(res.errors).toBeUndefined();
    expect(res.data?.imageUpdate).toEqual({ id, ownerId: contributor.user.id });
  });

  it("imageDelete by a contributor on their own image marks it DELETED", async () => {
    const api = await startTestApi();
    const contributor = await api.loginAs("contributor");
    const { id } = await getFactories().image({ ownerId: contributor.user.id });

    const res = await api.gql<{ imageDelete: unknown }>(
      IMAGE_DELETE,
      { id },
      { as: contributor }
    );

    expect(res.errors).toBeUndefined();
    expect(res.data?.imageDelete).toEqual({ result: true });
    expect((await testDb().image.findUnique({ where: { id } }))?.status).toBe(
      ImageStatus.DELETED
    );
  });
});
