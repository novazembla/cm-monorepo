import type { Request, Response } from "express";
import { defineAbilityFor } from "@culturemap/core";
import type { AppAbility, AuthenticatedApiUser } from "@culturemap/core";

import { parse } from "graphql";

import { logger } from "../services/serviceLogging.js";
import { authenticateRequest } from "../auth/authenticateRequest.js";
import type { RequestAuth } from "../auth/authenticateRequest.js";
import { isPreviewOperation } from "../auth/previewOperations.js";

export interface ResolverContext {
  req: Request;
  res: Response;
  apiUser: AuthenticatedApiUser | null;
  /** what the caller may do: the rules of an accepted access token, else those of a guest */
  ability: AppAbility;
  queryStartsWith: string;
  tokenInfo: {
    accessTokenProvided: boolean;
    refreshTokenProvided: boolean;
    validAccessTokenProvided: boolean;
    validRefreshTokenProvided: boolean;
  };
  /** what the request's credentials amount to (see `authenticateRequest`) */
  auth: RequestAuth;
}

/** What the GraphQL server hands over about the request (the parameters of the operation, read from the body or the query string). */
export interface RequestParams {
  query?: string | null;
  operationName?: string | null;
}

export const context = async ({
  req,
  res,
  params,
}: {
  req: Request;
  res: Response;
  params?: RequestParams;
}): Promise<ResolverContext> => {
  const queryStartsWith = params?.query
    ? params.query
        .replace("\t", "")
        .replace("  ", " ")
        .replace("\n", "")
        .substring(0, 40)
    : "no query passed in the body";

  // a preview token counts only on the read queries the public frontend sends
  let previewAllowed = false;
  try {
    if (params?.query)
      previewAllowed = isPreviewOperation(
        parse(params.query),
        params.operationName
      );
  } catch (Err) {
    previewAllowed = false;
  }

  const auth = await authenticateRequest(req, { previewAllowed });

  const accessTokenProvided = auth.bearer.provided;
  const validAccessTokenProvided = auth.bearer.outcome === "accepted";
  const refreshTokenProvided = auth.refresh.provided;
  const validRefreshTokenProvided = auth.refresh.valid;

  if (accessTokenProvided && !validAccessTokenProvided)
    logger.warn(
      `Authentication token not accepted in context (${auth.bearer.outcome})`
    );
  if (refreshTokenProvided && !validRefreshTokenProvided)
    logger.warn("Refresh token invalid in context");

  // without an accepted access token the refresh user is the very basic user of the request
  const apiUser =
    auth.apiUser ?? (auth.refresh.valid ? auth.refresh.apiUser : null);

  if (!validAccessTokenProvided && apiUser)
    logger.info("Auth token potentially invalid. But refresh token valid.");

  if (accessTokenProvided || refreshTokenProvided)
    logger.debug(
      `Context: resolved ApiUser ID(${apiUser?.id}) AT: ${accessTokenProvided} RT: ${refreshTokenProvided}`
    );

  return {
    req,
    res,
    queryStartsWith,
    apiUser,
    ability: defineAbilityFor(validAccessTokenProvided ? auth.apiUser : null),
    auth,
    tokenInfo: {
      accessTokenProvided,
      refreshTokenProvided,
      validAccessTokenProvided,
      validRefreshTokenProvided,
    },
  };
};

export default context;
