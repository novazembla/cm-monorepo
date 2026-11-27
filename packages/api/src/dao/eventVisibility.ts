import { PublishStatus } from "@culturemap/core";

import { startOfBerlinDay } from "./housekeeping.js";

/**
 * The events the public sees as current: published, with a last day that is
 * not over in Berlin. An event without dates is never current. The map and
 * the quick search both use this one condition.
 */
export const daoEventCurrentWhere = (at: Date = new Date()) => ({
  status: PublishStatus.PUBLISHED,
  lastEventDate: {
    gte: startOfBerlinDay(at),
  },
});
