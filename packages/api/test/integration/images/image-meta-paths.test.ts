/**
 * Server file paths in an image's `meta` and the housekeeping run that deletes image files.
 *
 * Intended behaviour: the file paths in `meta` (`originalFilePath`, `uploadFolder`) are set by the
 * server when the file is uploaded. A client cannot change them, so the housekeeping run only
 * ever deletes the image's own uploaded files.
 *
 * One housekeeping run is called directly; `child_process` is mocked for the whole file because
 * that run would otherwise spawn the import/export scripts detached.
 */
import { describe, expect, it, vi } from "vitest";
import { EventEmitter } from "node:events";
import { existsSync, writeFileSync } from "node:fs";
import { startTestApi } from "../../support/api";
import { getFactories, testDb } from "../../support/db";
import { ImageStatus } from "../../support/factories";
import { apiModule } from "../../support/interleave";
import { sandboxPath } from "../../support/sandbox";
import { IMAGE_DELETE, IMAGE_UPDATE } from "./documents";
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

describe("image meta file paths", () => {
  it("a contributor who rewrites originalFilePath of an own image and deletes it cannot make housekeeping delete another file", async () => {
    const api = await startTestApi();
    const contributor = await api.loginAs("contributor");
    const victim = sandboxPath("not-an-upload.txt");
    writeFileSync(victim, "a file the API process can write, but no upload");
    const { id } = await getFactories().image({ ownerId: contributor.user.id });
    const before = expectFound(
      await testDb().image.findUnique({ where: { id } }),
      "before"
    );

    await api.gql(
      IMAGE_UPDATE,
      {
        id,
        data: {
          ownerId: contributor.user.id,
          meta: { ...(before.meta as object), originalFilePath: victim },
        },
      },
      { as: contributor }
    );
    await api.gql(IMAGE_DELETE, { id }, { as: contributor });
    const cron = await apiModule<
      typeof import("../../../src/cron-jobs/cronDbHouseKeeping")
    >("cron-jobs/cronDbHouseKeeping");
    await cron.cronDbHouseKeepingRun();

    expect(existsSync(victim)).toBe(true);
  });

  it("deleting an own image that keeps its server-set path removes the row in the next housekeeping run", async () => {
    const api = await startTestApi();
    const contributor = await api.loginAs("contributor");
    const { id } = await getFactories().image({ ownerId: contributor.user.id });

    const del = await api.gql(IMAGE_DELETE, { id }, { as: contributor });
    expect(del.errors).toBeUndefined();
    expect((await testDb().image.findUnique({ where: { id } }))?.status).toBe(
      ImageStatus.DELETED
    );
    const cron = await apiModule<
      typeof import("../../../src/cron-jobs/cronDbHouseKeeping")
    >("cron-jobs/cronDbHouseKeeping");
    await cron.cronDbHouseKeepingRun();

    expect(await testDb().image.findUnique({ where: { id } })).toBeNull();
  });

  it("a contributor cannot change any server-set key of the meta of an own image (uploadFolder, availableSizes, originalFilePath), and the image stays as it was", async () => {
    const api = await startTestApi();
    const contributor = await api.loginAs("contributor");
    const { id } = await getFactories().image({ ownerId: contributor.user.id });
    const before = expectFound(
      await testDb().image.findUnique({ where: { id } }),
      "before"
    );
    const meta = before.meta as Record<string, unknown>;

    const answers: unknown[] = [];
    for (const changed of [
      { uploadFolder: "/../../etc" },
      { availableSizes: { x: { url: "/../../etc/hosts" } } },
      { originalFilePath: "/etc/hosts" },
      { injected: true },
    ]) {
      const res = await api.gql(
        IMAGE_UPDATE,
        {
          id,
          data: { ownerId: contributor.user.id, meta: { ...meta, ...changed } },
        },
        { as: contributor }
      );
      answers.push([
        res.errors?.[0]?.message,
        res.errors?.[0]?.extensions?.code,
      ]);
    }
    expect(answers).toEqual(
      Array(4).fill(["Invalid meta input", "BAD_USER_INPUT"])
    );
    expect((await testDb().image.findUnique({ where: { id } }))?.meta).toEqual(
      before.meta
    );
  });

  it("the server itself (system ability) still writes the meta of an image, as the upload and the conversion do", async () => {
    await startTestApi();
    const { id } = await getFactories().image();
    const { defineSystemAbility } = await import("@culturemap/core");
    const imageDao =
      await apiModule<typeof import("../../../src/dao/image")>("dao/image");
    await imageDao.daoImage.update(defineSystemAbility(), id, {
      meta: { originalFilePath: "/tmp/server-set.jpg" },
    });

    expect(
      (
        (await testDb().image.findUniqueOrThrow({ where: { id } })).meta as {
          originalFilePath: string;
        }
      ).originalFilePath
    ).toBe("/tmp/server-set.jpg");
  });
});
