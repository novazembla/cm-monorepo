import httpStatus from "http-status";

import { getApiConfig } from "../../config/index.js";
import { ApiError } from "../../utils/index.js";

/**
 * The `where` of a single-record read (`event`, `location`, `page`, `tour`):
 * the slug in any active language and/or the id. Without either the read has
 * no criteria and answers "Not found" for every caller, whatever the rules
 * would let the caller see.
 */
export const singleRecordWhere = (args: {
  slug?: string | null;
  id?: number | null;
}): Record<string, unknown> => {
  const where: Record<string, unknown>[] = [];

  if (args.slug && args.slug.trim() !== "") {
    where.push({
      OR: getApiConfig().activeLanguages.map((lang) => ({
        [`slug_${lang}`]: args.slug,
      })),
    });
  }

  if (args.id) where.push({ id: args.id });

  if (where.length === 0) throw new ApiError(httpStatus.NOT_FOUND, "Not found");

  return where.length > 1 ? { AND: where } : where[0];
};
