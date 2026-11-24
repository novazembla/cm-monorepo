/**
 * The generic data layer's `create(ability, data, { server })`: values the calling service sets itself
 * may fill `serverWritten` columns (the `meta` of an image); the same column inside the client data is
 * still refused, and the caller's rights still decide on the merged row.
 *
 * Target: packages/api/src/dao/model.ts › defineModelDao › create, packages/api/src/dao/image.ts
 */
import { describe, expect, it } from "vitest";
import { defineAbilityFor } from "@culturemap/core";
import { startTestApi } from "../../support/api";
import { getBaseline, testDb } from "../../support/db";
import { apiModule } from "../../support/interleave";

type Dao = typeof import("../../../src/dao");
const dao = () => apiModule<Dao>("dao");

const abilityOfRole = async (
  role: "administrator" | "editor" | "contributor" | "user"
) => {
  const { createApiUserFromUser } =
    await apiModule<typeof import("../../../src/utils/apiUser")>(
      "utils/apiUser"
    );
  const user = await testDb().user.findUniqueOrThrow({
    where: { id: getBaseline().users[role].id },
  });
  return defineAbilityFor(createApiUserFromUser(user));
};

const meta = {
  uploadFolder: "/img/x",
  originalFileName: "a.jpg",
  originalFileUrl: "http://x/a.jpg",
  originalFilePath: "/tmp/a.jpg",
  mimeType: "image/jpeg",
  imageType: "normal",
  size: 1,
};

describe("create with server-supplied values", () => {
  it("a contributor's image create takes the server-supplied meta", async () => {
    await startTestApi();
    const { daoImage } = await dao();
    const { contributor } = getBaseline().users;
    const ability = await abilityOfRole("contributor");

    const image = await daoImage.create(
      ability,
      { owner: { connect: { id: contributor.id } }, type: "image", status: 0 },
      { server: { nanoid: "srv1", meta } }
    );

    expect(
      (await testDb().image.findUniqueOrThrow({ where: { id: image.id } })).meta
    ).toMatchObject({ originalFilePath: "/tmp/a.jpg" });
  });

  it("meta inside the client data is still refused with 422", async () => {
    await startTestApi();
    const { daoImage } = await dao();
    const { contributor } = getBaseline().users;
    const ability = await abilityOfRole("contributor");

    await expect(
      daoImage.create(ability, {
        owner: { connect: { id: contributor.id } },
        nanoid: "cli1",
        meta,
        status: 0,
      })
    ).rejects.toMatchObject({ statusCode: 422 });
    expect(await testDb().image.count()).toBe(0);
  });

  it("server-supplied values win over the same keys in the client data", async () => {
    await startTestApi();
    const { daoImage } = await dao();
    const { contributor } = getBaseline().users;
    const ability = await abilityOfRole("contributor");

    const image = await daoImage.create(
      ability,
      { owner: { connect: { id: contributor.id } }, nanoid: "cli2", status: 0 },
      { server: { nanoid: "srv2", meta } }
    );

    expect(
      (await testDb().image.findUniqueOrThrow({ where: { id: image.id } }))
        .nanoid
    ).toBe("srv2");
  });

  it("the caller's rights still decide: a caller without create on images is refused with server-supplied meta", async () => {
    await startTestApi();
    const { daoImage } = await dao();
    const { user } = getBaseline().users;
    const ability = await abilityOfRole("user");

    await expect(
      daoImage.create(
        ability,
        { owner: { connect: { id: user.id } }, status: 0 },
        { server: { nanoid: "srv3", meta } }
      )
    ).rejects.toBeTruthy();
    expect(await testDb().image.count()).toBe(0);
  });
});
