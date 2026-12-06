import { PublishStatus } from "@culturemap/core";

import { daoShareLinkTouch } from "../../dao/shareLink.js";
import type { ResolverContext } from "../context.js";

/**
 * What a link holder saves is stored for review, whatever status the form sent: the status is set
 * here, and the holder's rules refuse every other value as well. Other callers' data is unchanged.
 */
export const withShareReview = <T extends { status?: number | null }>(
  ctx: ResolverContext,
  data: T
): T => (ctx.auth.share ? { ...data, status: PublishStatus.FORREVIEW } : data);

/** After a save by a link holder: the link notes when it last saved. Written after the record, so the record's own change time is not later. */
export const shareSaved = async (ctx: ResolverContext): Promise<void> => {
  if (ctx.auth.share)
    await daoShareLinkTouch(ctx.auth.share.linkId, "lastSavedAt");
};
