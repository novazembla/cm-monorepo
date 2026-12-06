/**
 * Signed JWTs of any type and expiry for tests (the real `generateToken` of the token service, signed with
 * the API's secret), optionally with the matching `Token` row the API checks for refresh, reset and verify tokens.
 * `f.token(...)` writes a random string, not a JWT – use this helper whenever the API has to verify the token.
 *
 *   import { makeToken } from "../../support/tokens";
 *   const reset = await makeToken({ userId: base.users.editor.id, type: "resetPassword", row: true });   // works with authPasswordReset
 *   const old = await makeToken({ userId, type: "resetPassword", row: true, expired: true });           // exp one minute in the past
 *   const refresh = await makeToken({ userId, type: "refresh", row: true, expiresInMs: 5_000 });        // cookie: `refreshToken=${refresh}`
 *   const other = await makeToken({ userId, type: "access", secret: "another secret" });                // refused by the API
 *   const noRole = await makeToken({ userId, type: "access", role: "editor" });                         // role claim of your choice
 *
 * Options:
 * - `userId` (required), `type` (default "access"; "access" | "refresh" | "preview" | "resetPassword" | "verifyEmail").
 * - `role`: the role in the payload. Default: the user's role from the database for access, refresh and preview
 *   (the role "api" if the user does not exist), and "api" for resetPassword and verifyEmail, as the API itself issues them.
 * - `expires` (a Date), `expiresInMs` (relative to `new Date()`), or `expired: true` (one minute ago). Default: the API's
 *   configured lifetime of that type (`jwt.expiration`). `new Date()` follows the fake clock of `time.ts`.
 * - `scope` (default "backend"), `firstName`, `lastName` (only in the payload when given), `secret` (default: the API's JWT secret).
 * - `row: true` also inserts the `Token` row (`token`, `type`, `userId`, `expires`) through the test's own Prisma client.
 *
 * Share tokens (the access or preview token of an edit link's session):
 *   const t = await makeShareToken({ linkId, sessionId, subject: "Location", recordId });          // type "share"
 *   const p = await makeShareToken({ linkId, sessionId, subject: "Location", recordId, type: "preview" });
 *   const old = await makeShareToken({ ..., expired: true });  // or `expires`, `secret` (another one is refused), `claims` (replaces the share claim)
 *
 * Limits: reads the API config and the token service through `apiModule`, so call it after the first `startTestApi()` of the
 * file (the config is then the one the API uses). The JWT's `iat` follows the fake clock; the row's `createdAt`/`updatedAt` do not.
 */
import { addDays, addMinutes } from "date-fns";
import jwt from "jsonwebtoken";
import { testDb } from "./db";
import { apiModule } from "./interleave";

export type TokenType =
  | "access"
  | "refresh"
  | "preview"
  | "resetPassword"
  | "verifyEmail";

export interface MakeTokenOptions {
  userId: number;
  type?: TokenType;
  role?: string | null;
  expires?: Date;
  expiresInMs?: number;
  expired?: boolean;
  scope?: string;
  firstName?: string;
  lastName?: string;
  secret?: string;
  row?: boolean;
}

type GenerateTokenArgs = Parameters<
  typeof import("../../src/services/serviceToken").generateToken
>;

export async function makeToken(o: MakeTokenOptions): Promise<string> {
  const type = o.type ?? "access";
  const tokenService = await apiModule<
    typeof import("../../src/services/serviceToken")
  >("services/serviceToken");
  const { getApiConfig } =
    await apiModule<typeof import("../../src/config")>("config");
  const lifetime = getApiConfig().jwt.expiration;

  const now = new Date();
  const expires =
    o.expires ??
    (o.expired
      ? addMinutes(now, -1)
      : o.expiresInMs !== undefined
        ? new Date(now.getTime() + o.expiresInMs)
        : {
            access: addMinutes(now, lifetime.access),
            preview: addMinutes(now, lifetime.preview),
            refresh: addDays(now, lifetime.refresh),
            resetPassword: addMinutes(now, lifetime.passwordReset),
            verifyEmail: addDays(now, lifetime.emailConfirmation),
          }[type]);

  let role = o.role;
  if (role === undefined) {
    if (type === "resetPassword" || type === "verifyEmail") role = "api";
    else
      role =
        (
          await testDb().user.findUnique({
            where: { id: o.userId },
            select: { role: true },
          })
        )?.role ?? "api";
  }

  const token = tokenService.generateToken(
    o.scope ?? "backend",
    {
      id: o.userId,
      ...(o.firstName ? { firstName: o.firstName } : {}),
      ...(o.lastName ? { lastName: o.lastName } : {}),
    } as GenerateTokenArgs[1],
    role as GenerateTokenArgs[2],
    expires,
    type,
    o.secret
  );

  if (o.row)
    await testDb().token.create({
      data: { token, type, userId: o.userId, expires },
    });
  return token;
}

export interface MakeShareTokenOptions {
  linkId: number;
  sessionId: number;
  subject: "Location" | "Event";
  recordId: number;
  /** "share" (default) is the access token of the session, "preview" the limited preview token. */
  type?: "share" | "preview";
  expires?: Date;
  expired?: boolean;
  secret?: string;
  /** replaces the share claim, for tokens with a broken one */
  claims?: unknown;
}

/** A signed token of an edit link's session, with the API's secret and the lifetime of its type unless told otherwise. */
export async function makeShareToken(
  o: MakeShareTokenOptions
): Promise<string> {
  const { getApiConfig } =
    await apiModule<typeof import("../../src/config")>("config");
  const config = getApiConfig();
  const type = o.type ?? "share";
  const now = new Date();
  const expires =
    o.expires ??
    (o.expired
      ? addMinutes(now, -1)
      : addMinutes(
          now,
          type === "share"
            ? config.jwt.expiration.access
            : config.jwt.expiration.preview
        ));

  return jwt.sign(
    {
      type,
      scope: "backend",
      share:
        "claims" in o
          ? o.claims
          : {
              linkId: o.linkId,
              sessionId: o.sessionId,
              subject: o.subject,
              recordId: o.recordId,
            },
      iat: Math.floor(now.getTime() / 1000),
      exp: Math.floor(expires.getTime() / 1000),
    },
    o.secret ?? config.jwt.secret
  );
}
