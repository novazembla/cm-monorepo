/**
 * Fake auth tokens for the admin SPA (browser and unit tests). The JWTs are unsigned but decodable:
 * `authentication.getTokenPayload` (apps/backend/src/services/authentication.ts) accepts them because it only
 * decodes (jose `decodeJwt`) and checks `expires`, `exp` and `user.id/roles/permissions`. The API would refuse them;
 * they are for handler answers of `authLogin`, `authRefresh` and `userSignup` only.
 *
 *   const t = fakeAuthTokens("editor");                    // { access, preview, refresh } as `authLogin.tokens`
 *   handlers: { authLogin: { data: { authLogin: { tokens: t } } } }
 *   fakeAuthTokens("administrator", { user: { firstName: "Ada" } })   // payload user fields
 *   fakeAuthTokens("editor", { accessExpiresInMs: 60 * 60_000 })        // access/preview lifetime (default 30 min)
 *   fakeAuthTokens("editor", { refreshExpiresInMs: -1000 })             // refresh `expires` in the past
 *   fakeAuthTokens("editor", { expired: true })                         // access and preview expired (getTokenPayload → null)
 *   fakeTokenPayload(t.access.token)                                    // decoded payload (for asserts)
 *
 * Shapes (as the GraphQL selections of core `authLoginMutationGQL` / `authRefreshMutationGQL`):
 *   access  { token, expires }   payload { user: { id, scope, firstName, lastName, role, roles, permissions }, iat, exp, type: "access" }
 *   preview { token, expires }   payload user with roles ["preview"] and the role's read permissions (as the API's generateToken)
 *   refresh { expires }          (the selection has no refresh token; the API sets it as an http-only cookie)
 * Every call gives new token strings (a counter in `jti`), so a test can tell a refreshed token from the first one.
 *
 * Lifetimes: keep the access lifetime long (default 30 min). `services/user.ts › login` arms a timer that runs a
 * real `authRefresh` 10 s before the access token expires.
 */
import {
  roles,
  type AuthenticatedAppUserData,
  type RoleNames,
} from "@culturemap/core";
import { appUser, type Role } from "./data";

export interface FakeToken {
  token: string;
  expires: string;
}

export interface FakeAuthTokens {
  access: FakeToken;
  preview: FakeToken;
  refresh: { expires: string };
}

export interface FakeAuthTokensOptions {
  /** Fields merged into the payload user (e.g. `{ id: 12, firstName: "Ada" }`). */
  user?: Partial<AuthenticatedAppUserData>;
  /** Lifetime of the access and preview token (default 30 minutes). */
  accessExpiresInMs?: number;
  /** Lifetime of the refresh token's `expires` (default 7 days); negative = in the past. */
  refreshExpiresInMs?: number;
  /** Access and preview token already expired (one minute ago). */
  expired?: boolean;
}

/** The claims of a fake token; the fields the tests read are typed. */
export type FakeTokenPayload = Record<string, unknown> & {
  type: string;
  user: AuthenticatedAppUserData;
};

let counter = 0;

const base64url = (value: unknown) => {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
};

const fromBase64url = (part: string): FakeTokenPayload => {
  const b64 = part.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  return JSON.parse(
    new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)))
  );
};

/** An unsigned JWT (`alg: none`) with the given payload. */
export const fakeJwt = (payload: Record<string, unknown>): string =>
  `${base64url({ alg: "none", typ: "JWT" })}.${base64url(payload)}.fake-signature`;

/** The decoded payload of a fake (or real) JWT. */
export const fakeTokenPayload = (token: string): FakeTokenPayload =>
  fromBase64url(token.split(".")[1]);

export function fakeAuthTokens(
  role: Role,
  o: FakeAuthTokensOptions = {}
): FakeAuthTokens {
  const now = Date.now();
  const accessExpires = new Date(
    o.expired ? now - 60_000 : now + (o.accessExpiresInMs ?? 30 * 60_000)
  );
  const refreshExpires = new Date(
    now + (o.refreshExpiresInMs ?? 7 * 24 * 3600_000)
  );
  const user = appUser(role, o.user);
  const n = ++counter;
  const claims = (type: string, u: Record<string, unknown>) => ({
    user: u,
    iat: Math.floor(now / 1000),
    exp: accessExpires.getTime() / 1000,
    type,
    jti: `fake-${type}-${n}`,
  });
  const previewUser = {
    ...user,
    roles: ["preview"],
    permissions: roles
      .getExtendedPermissions(user.role as RoleNames)
      .filter((p) => p.indexOf("Read") > -1),
  };
  return {
    access: {
      token: fakeJwt(claims("access", { ...user })),
      expires: accessExpires.toISOString(),
    },
    preview: {
      token: fakeJwt(claims("preview", previewUser)),
      expires: accessExpires.toISOString(),
    },
    refresh: { expires: refreshExpires.toISOString() },
  };
}
