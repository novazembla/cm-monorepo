import type { NexusResolverContext } from "../context";
import { authorizationRejected, refreshRequired } from "../../errors";

export const isNotCurrentApiUser = (
  ctx: NexusResolverContext,
  userId: number
) => {
  if (
    !ctx.tokenInfo.validAccessTokenProvided &&
    ctx.tokenInfo.validRefreshTokenProvided
  )
    throw refreshRequired();

  if (!ctx.apiUser || ctx.apiUser.id === userId) throw authorizationRejected();

  return true;
};

export default isNotCurrentApiUser;
