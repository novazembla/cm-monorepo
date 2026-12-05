/**
 * `createApiUserFromUser` turns a database user row into the API user of a request context.
 *
 * Targets:
 * - packages/api/src/utils/apiUser.ts › createApiUserFromUser
 */
import { describe, expect, it } from "vitest";
import { roles } from "@culturemap/core";
import { createApiUserFromUser } from "../../../src/utils/apiUser";

/** The database user row the function takes; the tests give it only the fields that matter. */
type UserRow = Parameters<typeof createApiUserFromUser>[0];

describe("createApiUserFromUser", () => {
  it("returns null for a missing user and for a user without an id (U-UN7)", () => {
    expect(createApiUserFromUser(null as unknown as UserRow)).toBeNull();
    expect(createApiUserFromUser(undefined as unknown as UserRow)).toBeNull();
    expect(
      createApiUserFromUser({ id: 0, role: "editor" } as UserRow)
    ).toBeNull();
  });

  it("gives a user the roles and permissions of the user's role, in scope api (U-UN7)", () => {
    const user = createApiUserFromUser({ id: 12, role: "editor" } as UserRow);
    expect(user).toMatchObject({
      id: 12,
      role: "editor",
      roles: roles.getExtendedRoles("editor"),
      permissions: roles.getExtendedPermissions("editor"),
      scope: "api",
    });
    expect(user?.can("userRead")).toBe(
      roles.getExtendedPermissions("editor").includes("userRead")
    );
    expect(user?.is("editor")).toBe(true);
  });

  it("gives an administrator more permissions than a contributor (U-UN7)", () => {
    const admin = createApiUserFromUser({
      id: 1,
      role: "administrator",
    } as UserRow);
    const contributor = createApiUserFromUser({
      id: 3,
      role: "contributor",
    } as UserRow);
    expect(admin?.can("userRead")).toBe(true);
    expect(contributor?.can("userRead")).toBe(false);
  });

  it("gives a user without a role no roles and no permissions (U-UN7)", () => {
    const user = createApiUserFromUser({
      id: 4,
      role: null,
    } as unknown as UserRow);
    expect(user?.roles).toEqual([]);
    expect(user?.permissions).toEqual([]);
    expect(user?.can("userRead")).toBe(false);
  });
});
