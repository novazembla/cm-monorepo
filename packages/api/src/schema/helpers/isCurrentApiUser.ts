import type { ResolverContext } from "../context";
import { authorizationRejected, refreshRequired } from "../../errors";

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
