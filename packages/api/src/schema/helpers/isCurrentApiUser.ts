import type { ResolverContext } from "../context.js";
import { authorizationRejected, refreshRequired } from "../../errors/index.js";

export const isCurrentApiUser = (ctx: ResolverContext, userId: number) => {
  if (
    !ctx.tokenInfo.validAccessTokenProvided &&
    ctx.tokenInfo.validRefreshTokenProvided
  )
    throw refreshRequired();

  if (!(ctx.apiUser && ctx.apiUser.id === userId))
    throw authorizationRejected();

  return true;
};

export default isCurrentApiUser;
