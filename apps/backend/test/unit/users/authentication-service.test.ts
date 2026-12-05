/**
 * Token handling of the admin app: reading the payload of a token, the in-memory token holders and the
 * `authRefresh` cookie. Tokens come from the fake-token helper (unsigned JWTs with the API's payload).
 *
 * Targets:
 * - apps/backend/src/services/authentication.ts › getTokenPayload
 * - apps/backend/src/services/authentication.ts › setAuthToken
 * - apps/backend/src/services/authentication.ts › getAuthToken
 * - apps/backend/src/services/authentication.ts › setPreviewToken
 * - apps/backend/src/services/authentication.ts › getPreviewToken
 * - apps/backend/src/services/authentication.ts › removePreviewToken
 * - apps/backend/src/services/authentication.ts › removeAuthToken
 * - apps/backend/src/services/authentication.ts › setRefreshCookie
 * - apps/backend/src/services/authentication.ts › getRefreshCookie
 * - apps/backend/src/services/authentication.ts › removeRefreshCookie
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeJwt, fakeAuthTokens } from "../../support/tokens";
import {
  getAuthToken,
  getPreviewToken,
  getRefreshCookie,
  getTokenPayload,
  removeAuthToken,
  removePreviewToken,
  removeRefreshCookie,
  setAuthToken,
  setPreviewToken,
  setRefreshCookie,
} from "~/services/authentication";

const HOUR = 3_600_000;
const iso = (ms: number) => new Date(Date.now() + ms).toISOString();
const user = {
  id: 3,
  role: "editor",
  roles: ["editor"],
  permissions: ["userRead"],
  scope: "backend",
  firstName: "A",
  lastName: "B",
};
const claims = (overrides: Record<string, unknown> = {}) => ({
  user,
  iat: Math.floor(Date.now() / 1000),
  exp: Math.floor((Date.now() + HOUR) / 1000),
  type: "access",
  ...overrides,
});
const tokenOf = (payload: Record<string, unknown>, expires = iso(HOUR)) => ({
  token: fakeJwt(payload),
  expires,
});

describe("getTokenPayload", () => {
  it("returns the payload of a valid token (U-UN11)", () => {
    const token = tokenOf(claims());
    expect(getTokenPayload(token)?.user).toMatchObject({
      id: 3,
      role: "editor",
    });
  });

  it("returns null for no token (U-UN11)", () => {
    expect(
      getTokenPayload(null as unknown as Parameters<typeof getTokenPayload>[0])
    ).toBeNull();
  });

  it("returns null when the token's `expires` is in the past, even for a valid JWT (U-UN11)", () => {
    expect(getTokenPayload(tokenOf(claims(), iso(-1000)))).toBeNull();
  });

  it("returns null when the JWT's `exp` is in the past (U-UN11)", () => {
    expect(
      getTokenPayload(
        tokenOf(claims({ exp: Math.floor((Date.now() - 5000) / 1000) }))
      )
    ).toBeNull();
  });

  it("returns null without `roles`, without `permissions` and without `user.id` (U-UN11)", () => {
    for (const missing of ["roles", "permissions", "id"]) {
      const u: Record<string, unknown> = { ...user };
      delete u[missing];
      expect(
        getTokenPayload(tokenOf(claims({ user: u }))),
        `without ${missing}`
      ).toBeNull();
    }
  });

  it("returns null when `roles` or `permissions` is not a list (U-UN11)", () => {
    expect(
      getTokenPayload(tokenOf(claims({ user: { ...user, roles: "editor" } })))
    ).toBeNull();
    expect(
      getTokenPayload(
        tokenOf(claims({ user: { ...user, permissions: "userRead" } }))
      )
    ).toBeNull();
  });

  it("returns null without a `user` claim (U-UN11)", () => {
    expect(getTokenPayload(tokenOf(claims({ user: undefined })))).toBeNull();
  });

  it("returns null for a string that is not a JWT (U-UN11)", () => {
    const error = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    expect(
      getTokenPayload({ token: "not-a-jwt", expires: iso(HOUR) })
    ).toBeNull();
    error.mockRestore();
    warn.mockRestore();
  });

  it("a string that is not a JWT is logged once as a warning, not as an error (U-UN11)", () => {
    const error = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    getTokenPayload({ token: "not-a-jwt", expires: iso(HOUR) });
    const calls = {
      warn: warn.mock.calls.length,
      error: error.mock.calls.length,
    };
    error.mockRestore();
    warn.mockRestore();
    expect(calls).toEqual({ warn: 1, error: 0 });
  });
});

describe("token holders", () => {
  afterEach(() => removeAuthToken());

  it("start empty (U-UN11)", () => {
    expect(getAuthToken()).toBeNull();
    expect(getPreviewToken()).toBeNull();
  });

  it("keep the access and the preview token apart (U-UN11)", () => {
    const t = fakeAuthTokens("editor");
    setAuthToken(t.access);
    setPreviewToken(t.preview);
    expect(getAuthToken()).toBe(t.access);
    expect(getPreviewToken()).toBe(t.preview);
  });

  it("removePreviewToken clears only the preview token (U-UN11)", () => {
    const t = fakeAuthTokens("editor");
    setAuthToken(t.access);
    setPreviewToken(t.preview);
    removePreviewToken();
    expect(getPreviewToken()).toBeNull();
    expect(getAuthToken()).toBe(t.access);
  });

  it("removeAuthToken clears both tokens (U-UN11)", () => {
    const t = fakeAuthTokens("editor");
    setAuthToken(t.access);
    setPreviewToken(t.preview);
    removeAuthToken();
    expect(getAuthToken()).toBeNull();
    expect(getPreviewToken()).toBeNull();
  });
});

describe("authRefresh cookie", () => {
  beforeEach(() => removeRefreshCookie());
  afterEach(() => removeRefreshCookie());

  it("is empty before it is set (U-UN11)", () => {
    expect(getRefreshCookie()).toBeUndefined();
  });

  it("holds the expiry of the refresh token after it is set and is gone after removal (U-UN11)", () => {
    const expires = iso(24 * HOUR);
    setRefreshCookie({ token: "ignored", expires });
    expect(getRefreshCookie()).toBe(expires);
    removeRefreshCookie();
    expect(getRefreshCookie()).toBeUndefined();
  });
});
