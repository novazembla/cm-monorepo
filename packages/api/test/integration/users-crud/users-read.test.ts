/**
 * Targets:
 * - packages/api/src/schema/user.ts › Query (`userRead`, `userProfileRead`)
 * - packages/api/src/schema/user.ts › ProfileUser (`profileImage` resolver)
 * - packages/api/src/schema/user.ts › UserBaseNode (`resolveType`)
 * - packages/api/src/services/serviceUser.ts › userRead
 * - packages/api/src/schema/helpers/isCurrentApiUser.ts › isCurrentApiUser
 *
 * Reading one user: the administrator's `userRead`, each role's own `userProfileRead`, the
 * profile image field, and the refresh error that the admin app reacts to.
 */
import type { OneData } from "./types";
import { expectData } from "../../support/graphql-result";
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { makeToken } from "../../support/tokens";
import { ROLES } from "../../support/baseline";
import { ImageStatus } from "../../support/factories";
import { USER_PROFILE_READ, USER_READ, isDenied, isRefused } from "./documents";
import { expectFound } from "../../support/graphql-result";

const SCOPE = "backend";

describe("userRead (administrator)", () => {
  it("an administrator reads any user with role, ban flag, owns flags and timestamps, and never the password (U-B9)", async () => {
    const api = await startTestApi();
    const admin = await api.loginAs("administrator");
    const target = await getFactories().user({
      role: "contributor",
      firstName: "Lena",
      lastName: "Lesbar",
      userBanned: true,
      ownsEventImports: true,
      ownsContentOnDelete: true,
      ownsSubmittedSuggestions: true,
      emailVerified: false,
    });
    const res = await api.gql(
      USER_READ,
      { scope: SCOPE, id: target.id },
      { as: admin }
    );
    const resData =
      expectData<OneData<"userRead", { createdAt: string; updatedAt: string }>>(
        res
      );
    expect(res.errors).toBeUndefined();
    expect(resData.userRead).toMatchObject({
      id: target.id,
      firstName: "Lena",
      lastName: "Lesbar",
      email: target.email,
      emailVerified: false,
      role: "contributor",
      userBanned: true,
      ownsEventImports: true,
      ownsContentOnDelete: true,
      ownsSubmittedSuggestions: true,
      profileImageId: null,
    });
    expect(Number.isNaN(Date.parse(resData.userRead.createdAt))).toBe(false);
    expect(Number.isNaN(Date.parse(resData.userRead.updatedAt))).toBe(false);
    expect(JSON.stringify(res.data)).not.toContain("password");
  });

  it("editor, contributor and user are refused, for a foreign id and for their own id (U-B10)", async () => {
    const api = await startTestApi();
    const base = getBaseline().users;
    for (const role of ["editor", "contributor", "user"] as const) {
      const s = await api.loginAs(role);
      const foreign = await api.gql(
        USER_READ,
        { scope: SCOPE, id: base.administrator.id },
        { as: s }
      );
      expect(isDenied(foreign, "userRead")).toBe(true);
      const own = await api.gql(
        USER_READ,
        { scope: SCOPE, id: base[role].id },
        { as: s }
      );
      expect(isDenied(own, "userRead")).toBe(true);
    }
  });

  it("an anonymous caller is refused (U-B10)", async () => {
    const api = await startTestApi();
    const res = await api.gql(USER_READ, {
      scope: SCOPE,
      id: getBaseline().users.editor.id,
    });
    expect(isRefused(res, "userRead")).toBe(true);
  });

  it("an unknown id gives a not-found error and no data (U-B10)", async () => {
    const api = await startTestApi();
    const admin = await api.loginAs("administrator");
    const res = await api.gql(
      USER_READ,
      { scope: SCOPE, id: 99999 },
      { as: admin }
    );
    expect(res.data ?? null).toBeNull();
    expect(res.errors).toHaveLength(1);
    expect(res.errors?.[0]).toMatchObject({
      message: "Not found",
      path: ["userRead"],
    });
  });

  it("an unknown id is answered with code NOT_FOUND, not INTERNAL_SERVER_ERROR (U-B10)", async () => {
    const api = await startTestApi();
    const admin = await api.loginAs("administrator");
    const res = await api.gql(
      USER_READ,
      { scope: SCOPE, id: 99999 },
      { as: admin }
    );
    expect(res.errors?.[0]?.extensions?.code).toBe("NOT_FOUND");
  });
});

describe("userProfileRead", () => {
  it("each role reads its own profile with id, names, e-mail, verification flag and image id (U-B11)", async () => {
    const api = await startTestApi();
    const base = getBaseline().users;
    for (const role of ROLES) {
      const s = await api.loginAs(role);
      const res = await api.gql(
        USER_PROFILE_READ,
        { scope: SCOPE, id: base[role].id },
        { as: s }
      );
      const resData = expectData<OneData<"userProfileRead">>(res);
      expect(res.errors).toBeUndefined();
      expect(resData.userProfileRead).toEqual({
        id: base[role].id,
        firstName: base[role].firstName,
        lastName: base[role].lastName,
        email: base[role].email,
        emailVerified: true,
        profileImageId: null,
        profileImage: null,
      });
    }
  });

  it("a foreign id is refused for every role, the administrator included (U-B11)", async () => {
    const api = await startTestApi();
    const base = getBaseline().users;
    const other = await getFactories().user({ role: "user" });
    for (const role of ROLES) {
      const s = await api.loginAs(role);
      const foreign = await api.gql(
        USER_PROFILE_READ,
        { scope: SCOPE, id: other.id },
        { as: s }
      );
      expect(isDenied(foreign, "userProfileRead")).toBe(true);
      const otherRole = expectFound(
        ROLES.find((r) => r !== role),
        "another role"
      );
      const second = await api.gql(
        USER_PROFILE_READ,
        { scope: SCOPE, id: base[otherRole].id },
        { as: s }
      );
      expect(isDenied(second, "userProfileRead")).toBe(true);
    }
  });

  it("an anonymous caller is refused (U-B11)", async () => {
    const api = await startTestApi();
    const res = await api.gql(USER_PROFILE_READ, {
      scope: SCOPE,
      id: getBaseline().users.user.id,
    });
    expect(isRefused(res, "userProfileRead")).toBe(true);
  });

  it("an expired access token with a valid refresh cookie gets the refresh error (U-B13)", async () => {
    const api = await startTestApi();
    const editor = getBaseline().users.editor;
    const expired = await makeToken({
      userId: editor.id,
      type: "access",
      expired: true,
    });
    const refresh = await makeToken({
      userId: editor.id,
      type: "refresh",
      row: true,
    });
    const res = await api.gql(
      USER_PROFILE_READ,
      { scope: SCOPE, id: editor.id },
      { token: expired, cookie: `refreshToken=${refresh}` }
    );
    expect(res.data ?? null).toBeNull();
    expect(res.errors).toEqual([
      expect.objectContaining({
        message: "Authentication failed (maybe refresh)",
        extensions: expect.objectContaining({ code: "UNAUTHENTICATED" }),
      }),
    ]);
  });

  it("only a refresh cookie and no access token gets the same refresh error (U-B13)", async () => {
    const api = await startTestApi();
    const editor = getBaseline().users.editor;
    const refresh = await makeToken({
      userId: editor.id,
      type: "refresh",
      row: true,
    });
    const res = await api.gql(
      USER_PROFILE_READ,
      { scope: SCOPE, id: editor.id },
      { cookie: `refreshToken=${refresh}` }
    );
    expect(res.errors?.[0]).toMatchObject({
      message: "Authentication failed (maybe refresh)",
      extensions: { code: "UNAUTHENTICATED" },
    });
  });
});

describe("ProfileUser.profileImage", () => {
  it("returns the image with status and meta when the user has a profile image (U-B12)", async () => {
    const api = await startTestApi();
    const editor = getBaseline().users.editor;
    const image = await getFactories().image({
      ownerId: editor.id,
      type: "profile",
      withFiles: true,
    });
    await testDb().user.update({
      where: { id: editor.id },
      data: { profileImageId: image.id },
    });
    const s = await api.loginAs("editor");
    const res = await api.gql(
      USER_PROFILE_READ,
      { scope: SCOPE, id: editor.id },
      { as: s }
    );
    const resData = expectData<OneData<"userProfileRead">>(res);
    expect(res.errors).toBeUndefined();
    expect(resData.userProfileRead.profileImageId).toBe(image.id);
    expect(resData.userProfileRead.profileImage).toMatchObject({
      id: image.id,
      status: ImageStatus.READY,
      meta: { mimeType: "image/jpeg", availableSizes: expect.anything() },
    });
  });

  it("is null for a user without a profile image (U-B12)", async () => {
    const api = await startTestApi();
    const s = await api.loginAs("contributor");
    const res = await api.gql(
      USER_PROFILE_READ,
      { scope: SCOPE, id: s.user.id },
      { as: s }
    );
    const resData = expectData<OneData<"userProfileRead">>(res);
    expect(resData.userProfileRead.profileImage).toBeNull();
    expect(resData.userProfileRead.profileImageId).toBeNull();
  });
});
