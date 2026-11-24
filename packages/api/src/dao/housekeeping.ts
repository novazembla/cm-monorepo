import { PublishStatus } from "@culturemap/core";
import type { AppAbility, AppSubjectName } from "@culturemap/core";

import { authorizationRejected } from "../errors/index.js";
import { getPrismaClient } from "../db/client.js";
import { abilityWhere, andWhere } from "./ability.js";

/**
 * The cron jobs act as the system; any other caller only touches the rows its
 * rules allow: the rules' `where` is added to the job's own filter.
 */
type Where = Record<string, any>;

const limitedTo = (
  ability: AppAbility,
  action: "update" | "delete",
  model: AppSubjectName,
  where: Record<string, any>
) => {
  const policy = abilityWhere(ability, action, model);
  if (policy === null) throw authorizationRejected();

  return andWhere(where, policy);
};

/** Events whose last date is over a day past and that did not come from an import go to the trash. */
export const daoEventTrashExpired = async (
  ability: AppAbility
): Promise<number> => {
  const result = await getPrismaClient().event.updateMany({
    data: {
      status: PublishStatus.TRASHED,
    },
    where: limitedTo(ability, "update", "Event", {
      isImported: false,
      status: {
        not: PublishStatus.TRASHED,
      },
      lastEventDate: {
        // delete all events that had their last event yesterday
        lt: new Date(new Date().getTime() - 1000 * 60 * 60 * 24),
      },
    }),
  });

  return result.count;
};

/** Trashed events that were updated or ended more than a week ago are deleted for good. */
export const daoEventPurgeTrashed = async (
  ability: AppAbility
): Promise<number> => {
  const result = await getPrismaClient().event.deleteMany({
    where: limitedTo(ability, "delete", "Event", {
      status: PublishStatus.TRASHED,
      OR: [
        {
          updatedAt: {
            lt: new Date(new Date().getTime() - 1000 * 60 * 60 * 24 * 7),
          },
        },
        {
          lastEventDate: {
            lt: new Date(new Date().getTime() - 1000 * 60 * 60 * 24 * 7),
          },
        },
      ],
    }),
  });

  return result.count;
};

/** Trashed pages, locations or tours that were updated more than a week ago are deleted for good. */
export const daoTrashedPurge = async (
  ability: AppAbility,
  model: "Page" | "Location" | "Tour"
): Promise<number> => {
  const prisma = getPrismaClient();
  const delegate: {
    deleteMany: (args: { where: Where }) => Promise<{ count: number }>;
  } = {
    Page: prisma.page,
    Location: prisma.location,
    Tour: prisma.tour,
  }[model];

  const result = await delegate.deleteMany({
    where: limitedTo(ability, "delete", model, {
      status: PublishStatus.TRASHED,
      updatedAt: {
        lt: new Date(new Date().getTime() - 1000 * 60 * 60 * 24 * 7),
      },
      // a location that a tour stop uses stays
      ...(model === "Location" ? { tourStops: { none: {} } } : {}),
    }),
  });

  return result.count;
};

const defaults = {
  daoEventTrashExpired,
  daoEventPurgeTrashed,
  daoTrashedPurge,
};

export default defaults;
