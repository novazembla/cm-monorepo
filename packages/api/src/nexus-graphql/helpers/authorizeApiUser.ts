import type { PermissionNames } from "@culturemap/core";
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

export default authorizeApiUser;
