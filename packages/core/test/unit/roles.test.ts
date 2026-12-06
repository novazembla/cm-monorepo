/**
 * C5 (test plan Appendix B, contract): the role → permission matrix
 * (`roles.getExtendedPermissions(role)` for every role name). Permissions are
 * sorted, so the snapshot shows the set, not the insertion order.
 * Snapshot: __snapshots__/roles.test.ts.snap.
 */
import { describe, expect, it } from "vitest";
import { roles, type RoleNames } from "@culturemap/core";

/** Every member of the RoleNames union (packages/core/src/roles/index.ts). `test` is declared but never added. */
const ROLE_NAMES: RoleNames[] = [
  "administrator",
  "editor",
  "contributor",
  "user",
  "preview",
  "refresh",
  "api",
  "share",
  "test",
];

describe("contract: role permissions (C5)", () => {
  it("C5 getExtendedPermissions(role) for every role matches the snapshot", () => {
    const matrix = Object.fromEntries(
      ROLE_NAMES.map((r) => [r, [...roles.getExtendedPermissions(r)].sort()])
    );
    expect(matrix).toMatchSnapshot();
  });

  it("C5 every registered role is covered by the matrix", () => {
    expect(Object.keys(roles.roles).sort()).toEqual(
      ROLE_NAMES.filter((r) => r !== "test").sort()
    );
  });
});
