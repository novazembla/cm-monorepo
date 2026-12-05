/**
 * The JWTs the API issues and verifies, and the user it builds from an access token. The clock is frozen,
 * so expiry values are exact. No database: `tokenVerifyInDB` needs the token table and is covered by the
 * integration tests.
 *
 * Targets:
 * - packages/api/src/services/serviceToken.ts › generateToken
 * - packages/api/src/services/serviceToken.ts › tokenVerify
 * - packages/api/src/services/serviceAuth.ts › authAuthenticateUserByToken
 */
import { describe, expect, it } from "vitest";
import jwt from "jsonwebtoken";
import { roles } from "@culturemap/core";
import { getApiConfig } from "../../../src/config";
import { generateToken, tokenVerify } from "../../../src/services/serviceToken";
import { authAuthenticateUserByToken } from "../../../src/services/serviceAuth";
import { FIXED_NOW, freezeDate } from "../../support/time";

const MINUTE = 60_000;
const later = () => new Date(FIXED_NOW.getTime() + 30 * MINUTE);
const person = { id: 7, firstName: "Ada", lastName: "Lovelace" };
interface DecodedToken {
  type?: string;
  iat?: number;
  exp?: number;
  user: {
    role?: string;
    roles?: string[];
    permissions: string[];
    [key: string]: unknown;
  };
}
const decode = (token: string) => jwt.decode(token) as DecodedToken;

const verifyError = (token: string) => {
  try {
    tokenVerify(token);
  } catch (e) {
    return e as { statusCode?: number; message?: string };
  }
  return null;
};

describe("generateToken payload", () => {
  it("an access token carries the user, the role, the extended roles and permissions, the type and the times (U-UN4)", () => {
    freezeDate(FIXED_NOW);
    const expires = later();
    const payload = decode(
      generateToken("backend", person, "editor", expires, "access")
    );

    expect(payload.type).toBe("access");
    expect(payload.iat).toBe(FIXED_NOW.getTime() / 1000);
    expect(payload.exp).toBe(expires.getTime() / 1000);
    expect(payload.user).toEqual({
      id: 7,
      scope: "backend",
      firstName: "Ada",
      lastName: "Lovelace",
      role: "editor",
      roles: roles.getExtendedRoles("editor"),
      permissions: roles.getExtendedPermissions("editor"),
    });
  });

  it("a refresh token carries only the refresh role and its minimal permissions, and no role claim (U-UN4)", () => {
    freezeDate(FIXED_NOW);
    const payload = decode(
      generateToken("backend", { id: 7 }, "administrator", later(), "refresh")
    );

    expect(payload.type).toBe("refresh");
    expect(payload.user).toEqual({
      id: 7,
      scope: "backend",
      roles: ["refresh"],
      permissions: roles.getExtendedPermissions("refresh"),
    });
  });

  it("a preview token carries only the read permissions of the role and the preview role (U-UN4)", () => {
    freezeDate(FIXED_NOW);
    const payload = decode(
      generateToken("backend", person, "administrator", later(), "preview")
    );

    expect(payload.type).toBe("preview");
    expect(payload.user.role).toBeUndefined();
    expect(payload.user.roles).toEqual(["preview"]);
    expect(payload.user.permissions.length).toBeGreaterThan(0);
    expect(
      payload.user.permissions.every((p: string) => p.includes("Read"))
    ).toBe(true);
    expect(payload.user.permissions).toEqual(
      roles
        .getExtendedPermissions("administrator")
        .filter((p) => p.includes("Read"))
    );
  });

  it("a token without a role carries only the id, the scope and the names, whatever its type (U-UN4)", () => {
    freezeDate(FIXED_NOW);
    for (const type of ["access", "refresh", "preview"]) {
      const payload = decode(
        generateToken("backend", person, null, later(), type)
      );
      expect(payload.user).toEqual({
        id: 7,
        scope: "backend",
        firstName: "Ada",
        lastName: "Lovelace",
      });
    }
  });

  it("a reset or verification token carries the id and the scope and the role is not exposed (U-UN4)", () => {
    freezeDate(FIXED_NOW);
    for (const type of ["resetPassword", "verifyEmail"]) {
      const payload = decode(
        generateToken("backend", { id: 7 }, "api", later(), type)
      );
      expect(payload.type).toBe(type);
      expect(payload.user).toEqual({ id: 7, scope: "backend" });
    }
  });

  it("a name that is empty is left out of the payload (U-UN4)", () => {
    freezeDate(FIXED_NOW);
    const payload = decode(
      generateToken(
        "backend",
        { id: 7, firstName: "", lastName: "" },
        "editor",
        later(),
        "access"
      )
    );
    expect(payload.user).not.toHaveProperty("firstName");
    expect(payload.user).not.toHaveProperty("lastName");
  });
});

describe("tokenVerify", () => {
  it("returns the payload of a token signed with the API secret (U-UN4)", () => {
    freezeDate(FIXED_NOW);
    const payload = tokenVerify(
      generateToken("backend", person, "editor", later(), "access")
    );
    expect(payload?.user).toMatchObject({ id: 7, role: "editor" });
  });

  it("rejects a token signed with another secret with 401 (U-UN4)", () => {
    freezeDate(FIXED_NOW);
    const token = generateToken(
      "backend",
      person,
      "administrator",
      later(),
      "access",
      "another secret"
    );
    const error = verifyError(token);
    expect(error?.statusCode).toBe(401);
    expect(error?.message).toBe("Token not authorized (invalid signature)");
  });

  it("rejects an unsigned token (alg none) with 401 (U-UN4)", () => {
    freezeDate(FIXED_NOW);
    const b64 = (o: object) =>
      Buffer.from(JSON.stringify(o)).toString("base64url");
    const claims = {
      user: { id: 1, scope: "backend", role: "administrator" },
      exp: later().getTime() / 1000,
      type: "access",
    };
    const error = verifyError(
      `${b64({ alg: "none", typ: "JWT" })}.${b64(claims)}.`
    );
    expect(error?.statusCode).toBe(401);
    expect(error?.message).toMatch(/^Token not authorized \(/);
  });

  it("rejects an expired token with 401 and the text of the library's expiry error (U-UN4)", () => {
    freezeDate(FIXED_NOW);
    const token = generateToken(
      "backend",
      person,
      "editor",
      new Date(FIXED_NOW.getTime() - MINUTE),
      "access"
    );
    const error = verifyError(token);
    expect(error?.statusCode).toBe(401);
    expect(error?.message).toBe("Token not authorized (jwt expired)");
  });

  it("rejects a string that is not a JWT with 401 (U-UN4)", () => {
    const error = verifyError("not-a-token");
    expect(error?.statusCode).toBe(401);
    expect(error?.message).toBe("Token not authorized (jwt malformed)");
  });
});

describe("authAuthenticateUserByToken", () => {
  const signed = (user: Record<string, unknown>) =>
    jwt.sign(
      { user, exp: later().getTime() / 1000, type: "access" },
      getApiConfig().jwt.secret as string
    );

  const complete = {
    id: 7,
    scope: "backend",
    role: "editor",
    roles: ["editor"],
    permissions: ["userRead"],
  };

  it("builds the API user of a complete access token (U-UN5)", () => {
    freezeDate(FIXED_NOW);
    const user = authAuthenticateUserByToken(
      generateToken("backend", person, "editor", later(), "access")
    );
    expect(user).toMatchObject({ id: 7, role: "editor", scope: "backend" });
    expect(user?.can("userRead")).toBe(
      roles.getExtendedPermissions("editor").includes("userRead")
    );
  });

  it("returns null for a payload without roles, without permissions, without scope or without an id (U-UN5)", () => {
    freezeDate(FIXED_NOW);
    for (const missing of ["roles", "permissions", "scope", "id"]) {
      const user: Record<string, unknown> = { ...complete };
      delete user[missing];
      expect(
        authAuthenticateUserByToken(signed(user)),
        `without ${missing}`
      ).toBeNull();
    }
  });

  it("returns null for a token without a role (only id and scope) (U-UN5)", () => {
    freezeDate(FIXED_NOW);
    expect(
      authAuthenticateUserByToken(
        generateToken("backend", person, null, later(), "access")
      )
    ).toBeNull();
  });

  it("returns null for a payload without a user, for a bad signature, an expired token and a non-JWT (U-UN5)", () => {
    freezeDate(FIXED_NOW);
    const secret = getApiConfig().jwt.secret as string;
    expect(
      authAuthenticateUserByToken(
        jwt.sign({ exp: later().getTime() / 1000 }, secret)
      )
    ).toBeNull();
    expect(
      authAuthenticateUserByToken(
        generateToken(
          "backend",
          person,
          "editor",
          later(),
          "access",
          "another secret"
        )
      )
    ).toBeNull();
    expect(
      authAuthenticateUserByToken(
        generateToken(
          "backend",
          person,
          "editor",
          new Date(FIXED_NOW.getTime() - MINUTE),
          "access"
        )
      )
    ).toBeNull();
    expect(authAuthenticateUserByToken("not-a-token")).toBeNull();
  });
});
