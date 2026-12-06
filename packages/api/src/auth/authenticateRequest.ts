import jwt from "jsonwebtoken";
import type { JwtPayload } from "jsonwebtoken";
import type { Request } from "express";
import type { AuthenticatedApiUser } from "@culturemap/core";

import { getApiConfig } from "../config/index.js";
import { daoTokenAccessState } from "../dao/token.js";
import { authApiUserFromPayload } from "../services/serviceAuth.js";
import { TokenTypes } from "../utils/enums.js";

/**
 * Who a request is, from the two credentials it can carry: the access (or
 * preview) token in the Authorization header and the refresh cookie. Nothing
 * here refuses a request; the caller decides what to do with the answer.
 */

export interface RequestAuth {
  bearer: {
    provided: boolean;
    outcome:
      | "none"
      | "accepted"
      | "expired"
      | "invalid"
      | "wrong-type"
      | "revoked"
      | "preview-not-allowed";
    /** the type a verified token carries; for a token that fails the signature check, the type it claims */
    tokenType?: string;
    token?: string;
    expires?: Date;
    /** the token version of an accepted token */
    tokenVersion?: number;
  };
  /** from an accepted bearer only */
  apiUser: AuthenticatedApiUser | null;
  refresh: {
    provided: boolean;
    valid: boolean;
    apiUser: AuthenticatedApiUser | null;
    token?: string;
  };
}

/** Signature and expiry of a token, without any database read. */
export const classifyToken = (
  token: string
): { status: "valid" | "expired" | "invalid"; payload?: JwtPayload } => {
  try {
    const secret = getApiConfig().jwt.secret;
    if (!secret) return { status: "invalid" };

    const payload = jwt.verify(token, secret, { ignoreExpiration: true });
    if (typeof payload !== "object" || payload === null)
      return { status: "invalid" };

    if (Date.now() >= (payload.exp ?? 0) * 1000)
      return { status: "expired", payload };

    return { status: "valid", payload };
  } catch (err) {
    return { status: "invalid" };
  }
};

/** An access token carries the version of its user; a token without one counts as 0. */
export const tokenVersionOf = (payload: JwtPayload): number =>
  typeof payload.tv === "number" ? payload.tv : 0;

const bearerToken = (header: string): string =>
  header.indexOf("Bearer") > -1 ? header.replace(/(Bearer:? )/g, "") : header;

export const authenticateRequest = async (
  req: Pick<Request, "headers" | "cookies">,
  { previewAllowed }: { previewAllowed: boolean }
): Promise<RequestAuth> => {
  const auth: RequestAuth = {
    bearer: { provided: false, outcome: "none" },
    apiUser: null,
    refresh: { provided: false, valid: false, apiUser: null },
  };

  const header = req?.headers?.authorization ?? "";
  if (header) {
    const token = bearerToken(header);
    auth.bearer = { provided: true, outcome: "invalid", token };

    const { status, payload } = classifyToken(token);
    if (payload) {
      auth.bearer.tokenType = payload.type;
      if (typeof payload.exp === "number")
        auth.bearer.expires = new Date(payload.exp * 1000);
    }
    // A token that fails the check keeps the type it claims (nothing else of it is used), so
    // the refusal can tell a broken preview link from a broken admin session.
    if (status === "invalid") {
      const claimed = jwt.decode(token);
      if (
        claimed &&
        typeof claimed === "object" &&
        typeof claimed.type === "string"
      )
        auth.bearer.tokenType = claimed.type;
    }

    if (status === "expired") {
      auth.bearer.outcome = "expired";
    } else if (status === "valid" && payload) {
      if (payload.type === TokenTypes.PREVIEW && !previewAllowed) {
        auth.bearer.outcome = "preview-not-allowed";
      } else if (
        payload.type !== TokenTypes.ACCESS &&
        payload.type !== TokenTypes.PREVIEW
      ) {
        auth.bearer.outcome = "wrong-type";
      } else {
        const apiUser = authApiUserFromPayload(payload);
        if (apiUser) {
          const state = await daoTokenAccessState(apiUser.id, token);
          if (
            !state ||
            state.userBanned ||
            state.tokens.length > 0 ||
            tokenVersionOf(payload) !== state.tokenVersion
          ) {
            auth.bearer.outcome = "revoked";
          } else {
            auth.bearer.outcome = "accepted";
            auth.bearer.tokenVersion = state.tokenVersion;
            auth.apiUser = apiUser;
          }
        }
      }
    }
  }

  const cookie = req?.cookies?.refreshToken ?? "";
  if (cookie) {
    auth.refresh = {
      provided: true,
      valid: false,
      apiUser: null,
      token: cookie,
    };

    const { status, payload } = classifyToken(cookie);
    if (status === "valid" && payload?.type === TokenTypes.REFRESH) {
      const apiUser = authApiUserFromPayload(payload);
      if (apiUser) {
        auth.refresh.valid = true;
        auth.refresh.apiUser = apiUser;
      }
    }
  }

  return auth;
};
