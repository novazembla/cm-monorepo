import type { PermissionNames } from "@culturemap/core";
import type { ResolverContext } from "../context.js";

export const apiUserCan = (
  ctx: ResolverContext,
  permissions: PermissionNames | PermissionNames[]
) => {
  if (!ctx.tokenInfo.validAccessTokenProvided) return false;

  if (!ctx.apiUser) return false;

  if (
    !(typeof ctx?.apiUser?.can === "function" && ctx.apiUser.can(permissions))
  )
    return false;

  return true;
};

export default apiUserCan;
