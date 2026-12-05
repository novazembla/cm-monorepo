/**
 * GraphQL `userProfileImageDelete`: only the user who holds the profile image may delete it, and
 * a delete disconnects the image from the user and marks it DELETED.
 *
 * The resolver disconnects the caller's profile image but marks the image of the argument
 * DELETED, so the access test checks both: the victim's image stays READY and connected, and the
 * caller's own profile image stays connected too.
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../../support/api";
import { getBaseline, getFactories, testDb } from "../../../support/db";
import { ImageStatus } from "../../../support/factories";

const USER_PROFILE_IMAGE_DELETE = /* GraphQL */ `
  mutation userProfileImageDelete($scope: String!, $id: Int!) {
    userProfileImageDelete(scope: $scope, id: $id) { result }
  }
`;

/** Creates a READY image owned by the user and sets it as the user's profile image. */
const giveProfileImage = async (userId: number) => {
  const { id } = await getFactories().image({
    ownerId: userId,
    type: "profile",
  });
  await testDb().user.update({
    where: { id: userId },
    data: { profileImageId: id },
  });
  return id;
};

describe("userProfileImageDelete", () => {
  it("a user cannot delete another user's profile image: rejected, the image stays READY and connected", async () => {
    const api = await startTestApi();
    const { editor, contributor } = getBaseline().users;
    const victimImageId = await giveProfileImage(contributor.id);
    const ownImageId = await giveProfileImage(editor.id);
    const session = await api.loginAs("editor");

    const res = await api.gql<{ userProfileImageDelete: { result: boolean } }>(
      USER_PROFILE_IMAGE_DELETE,
      { scope: "backend", id: victimImageId },
      { as: session }
    );

    expect(res.errors?.length ?? 0).toBeGreaterThan(0);
    expect(res.data?.userProfileImageDelete ?? null).toBeNull();
    expect(
      await testDb().image.findUnique({ where: { id: victimImageId } })
    ).toMatchObject({ status: ImageStatus.READY });
    expect(
      await testDb().user.findUnique({ where: { id: contributor.id } })
    ).toMatchObject({ profileImageId: victimImageId });
    expect(
      await testDb().user.findUnique({ where: { id: editor.id } })
    ).toMatchObject({ profileImageId: ownImageId });
    expect(
      await testDb().image.findUnique({ where: { id: ownImageId } })
    ).toMatchObject({ status: ImageStatus.READY });
  });

  it("after a user deletes their own profile image, the image is DELETED and the user's profileImageId is null", async () => {
    const api = await startTestApi();
    const { contributor } = getBaseline().users;
    const imageId = await giveProfileImage(contributor.id);
    const session = await api.loginAs("contributor");

    const res = await api.gql<{ userProfileImageDelete: { result: boolean } }>(
      USER_PROFILE_IMAGE_DELETE,
      { scope: "backend", id: imageId },
      { as: session }
    );

    expect(res.errors).toBeUndefined();
    expect(res.data?.userProfileImageDelete).toEqual({ result: true });
    expect(
      await testDb().image.findUnique({ where: { id: imageId } })
    ).toMatchObject({ status: ImageStatus.DELETED });
    expect(
      await testDb().user.findUnique({ where: { id: contributor.id } })
    ).toMatchObject({ profileImageId: null });
  });
});
