/**
 * The GraphQL authorization helpers, called with a fake resolver context (no server, no DB).
 *
 * Targets:
 * - packages/api/src/schema/helpers/authorizeApiUser.ts › authorizeApiUser
 * - packages/api/src/schema/helpers/isCurrentApiUser.ts › isCurrentApiUser
 * - packages/api/src/schema/helpers/isNotCurrentApiUser.ts › isNotCurrentApiUser
 * - packages/api/src/schema/helpers/apiUserCan.ts › apiUserCan
 */
import { describe, expect, it } from "vitest";
import {
  createAuthenticatedApiUser,
  roles,
  type RoleNames,
} from "@culturemap/core";
import authorizeApiUser from "../../../src/schema/helpers/authorizeApiUser";
import isCurrentApiUser from "../../../src/schema/helpers/isCurrentApiUser";
import isNotCurrentApiUser from "../../../src/schema/helpers/isNotCurrentApiUser";
import apiUserCan from "../../../src/schema/helpers/apiUserCan";

const userOf = (id: number, role: RoleNames) =>
  createAuthenticatedApiUser(
    id,
    role,
    roles.getExtendedRoles(role),
    roles.getExtendedPermissions(role),
    "backend"
  );

type CtxOptions = {
  access?: boolean;
  refresh?: boolean;
  user?: ReturnType<typeof userOf> | null;
};

const ctxOf = ({
  access = false,
  refresh = false,
  user = null,
}: CtxOptions = {}) =>
  ({
    tokenInfo: {
      validAccessTokenProvided: access,
      validRefreshTokenProvided: refresh,
    },
    apiUser: user,
  }) as unknown as Parameters<typeof authorizeApiUser>[0];

const message = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return (e as Error).message;
  }
  return undefined;
};

describe("authorizeApiUser", () => {
  it("lets an anonymous caller pass when pass-through is allowed (U-UN1)", () => {
    expect(authorizeApiUser(ctxOf(), "userRead", true)).toBe(true);
  });

  it("refuses an anonymous caller when pass-through is not allowed (U-UN1)", () => {
    expect(message(() => authorizeApiUser(ctxOf(), "userRead"))).toBe(
      "GQL authorization rejected"
    );
  });

  it("refuses a valid access token without a user (U-UN1)", () => {
    expect(
      message(() => authorizeApiUser(ctxOf({ access: true }), "userRead"))
    ).toBe("GQL authorization rejected");
  });

  it("refuses a user who lacks the permission (U-UN1)", () => {
    const ctx = ctxOf({ access: true, user: userOf(5, "contributor") });
    expect(message(() => authorizeApiUser(ctx, "userRead"))).toBe(
      "GQL authorization rejected"
    );
  });

  it("accepts a user who has the permission (U-UN1)", () => {
    const ctx = ctxOf({ access: true, user: userOf(1, "administrator") });
    expect(authorizeApiUser(ctx, "userRead")).toBe(true);
  });

  it("accepts a user who has any one permission of a list (U-UN1)", () => {
    const ctx = ctxOf({ access: true, user: userOf(1, "administrator") });
    expect(
      authorizeApiUser(ctx, ["userRead", "noSuchPermission" as never])
    ).toBe(true);
  });

  it("asks for a refresh when only the refresh token is valid (U-UN1)", () => {
    const ctx = ctxOf({ refresh: true });
    expect(message(() => authorizeApiUser(ctx, "userRead"))).toBe(
      "Authentication failed (maybe refresh)"
    );
  });

  it("does not let pass-through bypass the refresh answer when a refresh token is valid (U-UN1)", () => {
    const ctx = ctxOf({ refresh: true });
    expect(message(() => authorizeApiUser(ctx, "userRead", true))).toBe(
      "Authentication failed (maybe refresh)"
    );
  });

  it("refuses a refresh call without a valid refresh token, even with pass-through (U-UN1)", () => {
    expect(
      message(() => authorizeApiUser(ctxOf(), "userRead", true, true))
    ).toBe("GQL authorization rejected");
    expect(
      message(() =>
        authorizeApiUser(
          ctxOf({ access: true, user: userOf(1, "administrator") }),
          "userRead",
          false,
          true
        )
      )
    ).toBe("GQL authorization rejected");
  });

  it("checks the user and the permission for a refresh call with a valid refresh token (U-UN1)", () => {
    const refreshUser = userOf(3, "refresh");
    expect(
      message(() =>
        authorizeApiUser(
          ctxOf({ refresh: true }),
          "authRefresh" as never,
          false,
          true
        )
      )
    ).toBe("GQL authorization rejected");
    const permission = roles.getExtendedPermissions("refresh")[0];
    expect(
      authorizeApiUser(
        ctxOf({ refresh: true, user: refreshUser }),
        permission,
        false,
        true
      )
    ).toBe(true);
    expect(
      message(() =>
        authorizeApiUser(
          ctxOf({ refresh: true, user: refreshUser }),
          "userRead",
          false,
          true
        )
      )
    ).toBe("GQL authorization rejected");
  });
});

describe("isCurrentApiUser and isNotCurrentApiUser", () => {
  it("isCurrentApiUser accepts the own id and refuses a foreign id (U-UN2)", () => {
    const ctx = ctxOf({ access: true, user: userOf(7, "editor") });
    expect(isCurrentApiUser(ctx, 7)).toBe(true);
    expect(message(() => isCurrentApiUser(ctx, 8))).toBe(
      "GQL authorization rejected"
    );
  });

  it("isCurrentApiUser refuses a caller without a user (U-UN2)", () => {
    expect(message(() => isCurrentApiUser(ctxOf({ access: true }), 7))).toBe(
      "GQL authorization rejected"
    );
    expect(message(() => isCurrentApiUser(ctxOf(), 7))).toBe(
      "GQL authorization rejected"
    );
  });

  it("isNotCurrentApiUser accepts a foreign id and refuses the own id (U-UN2)", () => {
    const ctx = ctxOf({ access: true, user: userOf(7, "editor") });
    expect(isNotCurrentApiUser(ctx, 8)).toBe(true);
    expect(message(() => isNotCurrentApiUser(ctx, 7))).toBe(
      "GQL authorization rejected"
    );
  });

  it("isNotCurrentApiUser refuses a caller without a user (U-UN2)", () => {
    expect(message(() => isNotCurrentApiUser(ctxOf({ access: true }), 8))).toBe(
      "GQL authorization rejected"
    );
    expect(message(() => isNotCurrentApiUser(ctxOf(), 8))).toBe(
      "GQL authorization rejected"
    );
  });

  it("isCurrentApiUser throws Authentication failed (maybe refresh) when only the refresh token is valid, instead of returning an Error (U-UN2)", () => {
    const ctx = ctxOf({ refresh: true, user: userOf(7, "editor") });
    expect(message(() => isCurrentApiUser(ctx, 7))).toBe(
      "Authentication failed (maybe refresh)"
    );
  });

  it("isNotCurrentApiUser throws Authentication failed (maybe refresh) when only the refresh token is valid, instead of returning an Error (U-UN2)", () => {
    const ctx = ctxOf({ refresh: true, user: userOf(7, "editor") });
    expect(message(() => isNotCurrentApiUser(ctx, 8))).toBe(
      "Authentication failed (maybe refresh)"
    );
  });
});

describe("apiUserCan", () => {
  it("is false without a valid access token, even with a user (U-UN3)", () => {
    expect(
      apiUserCan(ctxOf({ user: userOf(1, "administrator") }), "userRead")
    ).toBe(false);
    expect(
      apiUserCan(
        ctxOf({ refresh: true, user: userOf(1, "administrator") }),
        "userRead"
      )
    ).toBe(false);
  });

  it("is false without a user (U-UN3)", () => {
    expect(apiUserCan(ctxOf({ access: true }), "userRead")).toBe(false);
  });

  it("is false for a user without a `can` function (U-UN3)", () => {
    const ctx = {
      tokenInfo: { validAccessTokenProvided: true },
      apiUser: { id: 1, permissions: ["userRead"] },
    } as unknown as Parameters<typeof apiUserCan>[0];
    expect(apiUserCan(ctx, "userRead")).toBe(false);
  });

  it("is false when the user lacks the permission and true when the user has it (U-UN3)", () => {
    expect(
      apiUserCan(
        ctxOf({ access: true, user: userOf(5, "contributor") }),
        "userRead"
      )
    ).toBe(false);
    expect(
      apiUserCan(
        ctxOf({ access: true, user: userOf(1, "administrator") }),
        "userRead"
      )
    ).toBe(true);
  });
});
