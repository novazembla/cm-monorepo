/**
 * The user objects of the API and the admin app with their `is`, `has` and `can` checks.
 *
 * Targets:
 * - packages/core/src/apiuser/index.ts › createAuthenticatedApiUser
 * - packages/core/src/apiuser/index.ts › createAuthenticatedAppUser
 * - packages/core/src/apiuser/index.ts › is
 * - packages/core/src/apiuser/index.ts › has
 * - packages/core/src/apiuser/index.ts › can
 */
import { describe, expect, it } from "vitest";
import {
  createAuthenticatedApiUser,
  createAuthenticatedAppUser,
  type PermissionNames,
  type RoleNames,
} from "@culturemap/core";

const apiUser = () =>
  createAuthenticatedApiUser(
    4,
    "editor",
    ["editor", "contributor", "user"],
    ["userRead", "eventRead"] as PermissionNames[],
    "api"
  );

describe("createAuthenticatedApiUser", () => {
  it("keeps the data it is given (U-UN8)", () => {
    expect(apiUser()).toMatchObject({
      id: 4,
      role: "editor",
      roles: ["editor", "contributor", "user"],
      permissions: ["userRead", "eventRead"],
      scope: "api",
    });
  });

  it("`is` compares only the role, not the inherited roles (U-UN8)", () => {
    const user = apiUser();
    expect(user.is("editor")).toBe(true);
    expect(user.is("contributor")).toBe(false);
    expect(user.is("administrator")).toBe(false);
  });

  it("`has` checks the roles list, with one name or with a list where any name matches (U-UN8)", () => {
    const user = apiUser();
    expect(user.has("contributor")).toBe(true);
    expect(user.has("administrator")).toBe(false);
    expect(user.has(["administrator", "user"])).toBe(true);
    expect(user.has(["administrator", "api"])).toBe(false);
    expect(user.has([])).toBe(false);
  });

  it("`can` checks the permissions, with one name or with a list where any name matches (U-UN8)", () => {
    const user = apiUser();
    expect(user.can("userRead")).toBe(true);
    expect(user.can("userDelete" as PermissionNames)).toBe(false);
    expect(user.can(["userDelete", "eventRead"] as PermissionNames[])).toBe(
      true
    );
    expect(user.can(["userDelete", "userUpdate"] as PermissionNames[])).toBe(
      false
    );
    expect(user.can([])).toBe(false);
  });
});

describe("createAuthenticatedAppUser", () => {
  const data = {
    id: 9,
    role: "contributor" as const,
    roles: ["contributor", "user"] as RoleNames[],
    permissions: ["eventRead"] as PermissionNames[],
    firstName: "Ada",
    lastName: "Lovelace",
    scope: "api" as const,
  };

  it("takes the scope from the second argument and keeps the names (U-UN8)", () => {
    const user = createAuthenticatedAppUser(data, "backend");
    expect(user).toMatchObject({
      id: 9,
      role: "contributor",
      firstName: "Ada",
      lastName: "Lovelace",
      scope: "backend",
    });
  });

  it("answers `is`, `has` and `can` like the API user (U-UN8)", () => {
    const user = createAuthenticatedAppUser(data, "backend");
    expect(user.is("contributor")).toBe(true);
    expect(user.is("user")).toBe(false);
    expect(user.has(["administrator", "user"])).toBe(true);
    expect(user.has("administrator")).toBe(false);
    expect(user.can(["userRead", "eventRead"] as PermissionNames[])).toBe(true);
    expect(user.can("userRead")).toBe(false);
  });
});
