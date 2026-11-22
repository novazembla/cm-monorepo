import type {
  AppAction,
  AppSubjectName,
  PermissionNames,
} from "@culturemap/core";
import type { NexusResolverContext } from "../context";
import { authorizationRejected, refreshRequired } from "../../errors";

export const authorizeApiUser = (
  ctx: NexusResolverContext,
  permissions: PermissionNames | PermissionNames[],
  allowPassThrough: boolean = false,
  doingRefresh?: boolean
) => {
  // A public field lets every caller through, anonymous or logged in: the
  // resolver then filters by what the caller may see. Only a caller that
  // has no valid access token but a valid refresh cookie is not served,
  // because the admin app must refresh its token first.
  if (
    !!!doingRefresh &&
    allowPassThrough &&
    (ctx.tokenInfo.validAccessTokenProvided ||
      !ctx.tokenInfo.validRefreshTokenProvided)
  )
    return true;

  if (!!doingRefresh && !ctx.tokenInfo.validRefreshTokenProvided)
    throw authorizationRejected();

  if (
    !!!doingRefresh &&
    !ctx.tokenInfo.validAccessTokenProvided &&
    ctx.tokenInfo.validRefreshTokenProvided
  )
    throw refreshRequired();

  if (!ctx.apiUser) throw authorizationRejected();

  if (
    !(typeof ctx?.apiUser?.can === "function" && ctx.apiUser.can(permissions))
  )
    throw authorizationRejected();

  return true;
};

/**
 * Lets a logged-in caller through when their rules allow the action on the
 * subject at all (some row or none: the data layer decides which). A caller
 * with only a refresh cookie must refresh first.
 */
export const authorizeAbility = (
  ctx: NexusResolverContext,
  action: AppAction,
  subject: AppSubjectName | Record<string, unknown>
) => {
  if (
    !ctx.tokenInfo.validAccessTokenProvided &&
    ctx.tokenInfo.validRefreshTokenProvided
  )
    throw refreshRequired();

  if (!ctx.apiUser || !ctx.tokenInfo.validAccessTokenProvided)
    throw authorizationRejected();

  if (!ctx.ability.can(action, subject)) throw authorizationRejected();

  return true;
};

export default authorizeApiUser;
