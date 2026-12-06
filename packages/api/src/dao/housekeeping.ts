import { PublishStatus } from "@culturemap/core";
import type { AppAbility, AppSubjectName } from "@culturemap/core";

import { authorizationRejected } from "../errors/index.js";
import { getPrismaClient } from "../db/client.js";
import type { ApiPrismaClient } from "../db/client.js";
import type { Prisma } from "../generated/prisma/client.js";
import { abilityWhere, andWhere } from "./ability.js";
import type { Where } from "./ability.js";
import { markContentImagesDeleted } from "./model.js";
import { daoShareLinksEndForEndedRecords } from "./shareLink.js";
import type { ModelDelegate } from "./model.js";

/**
 * The cron jobs act as the system; any other caller only touches the rows its
 * rules allow: the rules' `where` is added to the job's own filter.
 */
const limitedTo = (
  ability: AppAbility,
  action: "update" | "delete",
  model: AppSubjectName,
  where: Where
) => {
  const policy = abilityWhere(ability, action, model);
  if (policy === null) throw authorizationRejected();

  return andWhere(where, policy);
};

const DAY_MS = 1000 * 60 * 60 * 24;

/** Trashed content stays this long before it is deleted for good. */
const TRASH_KEEP_DAYS = 90;

const berlinClock = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Berlin",
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

const berlinParts = (at: Date) => {
  const parts: Record<string, number> = {};
  for (const part of berlinClock.formatToParts(at))
    if (part.type !== "literal") parts[part.type] = parseInt(part.value, 10);
  return parts;
};

/** Minutes that Berlin is ahead of UTC at the instant `at` (60 in winter, 120 in summer). */
const berlinOffsetMinutes = (at: Date) => {
  const p = berlinParts(at);
  const asUtc = Date.UTC(
    p.year,
    p.month - 1,
    p.day,
    p.hour,
    p.minute,
    p.second
  );

  return Math.round((asUtc - Math.floor(at.getTime() / 1000) * 1000) / 60000);
};

/**
 * The instant of a Berlin wall time, whatever the time zone of the process is: `day` is
 * "YYYY-MM-DD", `time` "HH:MM" or "HH:MM:SS". A wall time that does not exist (the hour the
 * clocks skip in spring) is the instant the clocks show one hour later.
 */
export const berlinWallTime = (day: string, time = "00:00:00"): Date => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day.trim());
  const clock = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(time.trim());
  if (!match || !clock) return new Date(Number.NaN);

  const guess = Date.UTC(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
    Number(clock[1]),
    Number(clock[2]),
    Number(clock[3] ?? 0)
  );
  const once = guess - berlinOffsetMinutes(new Date(guess)) * 60000;

  return new Date(guess - berlinOffsetMinutes(new Date(once)) * 60000);
};

/** Midnight at the start of the Berlin calendar day that `at` falls on. */
export const startOfBerlinDay = (at: Date = new Date()): Date => {
  const p = berlinParts(at);
  const pad = (n: number) => String(n).padStart(2, "0");

  return berlinWallTime(`${p.year}-${pad(p.month)}-${pad(p.day)}`);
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
        lt: new Date(Date.now() - DAY_MS),
      },
    }),
  });

  await daoShareLinksEndForEndedRecords();

  return result.count;
};

type PurgeKey = "event" | "page" | "location" | "tour";

const PURGE_TABLES: Record<PurgeKey, string> = {
  event: "Event",
  page: "Page",
  location: "Location",
  tour: "Tour",
};

/**
 * Deletes the records of `where` for good, with the images they used: the rows are locked and
 * selected again, so a record that was restored or got a tour stop in the meantime stays. The
 * images of the records (and of the tour stops of a purged tour, which go with it) are marked
 * DELETED in the same transaction, so housekeeping removes their files.
 */
const purgeTrashed = async (
  key: PurgeKey,
  where: Where,
  gallery: boolean
): Promise<number> =>
  getPrismaClient().$transaction(
    async (tx) => {
      const delegateOf = (name: string) =>
        (tx as unknown as Record<string, ModelDelegate>)[name];
      const selected: number[] = (
        await delegateOf(key).findMany({ where, select: { id: true } })
      ).map((row) => row.id as number);
      if (selected.length === 0) return 0;

      await tx.$queryRawUnsafe(
        `SELECT id FROM "${PURGE_TABLES[key]}" WHERE id = ANY($1::int[]) FOR UPDATE`,
        selected
      );
      const ids: number[] = (
        await delegateOf(key).findMany({
          where: { AND: [where, { id: { in: selected } }] },
          select: { id: true },
        })
      ).map((row) => row.id as number);
      if (ids.length === 0) return 0;

      const stopIds: number[] =
        key === "tour"
          ? (
              await delegateOf("tourStop").findMany({
                where: { tourId: { in: ids } },
                select: { id: true },
              })
            ).map((row) => row.id as number)
          : [];

      await markContentImagesDeleted(tx, {
        [key]: { ids, gallery },
        ...(key === "tour"
          ? { tourStop: { ids: stopIds, gallery: true } }
          : {}),
      });
      if (stopIds.length > 0)
        await tx.tourStop.deleteMany({ where: { id: { in: stopIds } } });

      const result = await delegateOf(key).deleteMany({
        where: { id: { in: ids } },
      });

      return result.count;
    },
    { timeout: 60_000 }
  );

/** Deletes imported events for good (they left the feed), with their images marked DELETED. */
export const daoEventsDeleteForGood = async (
  prisma: ApiPrismaClient,
  ids: number[]
): Promise<number> =>
  prisma.$transaction(async (tx) => {
    await markContentImagesDeleted(tx, { event: { ids, gallery: true } });

    return (await tx.event.deleteMany({ where: { id: { in: ids } } })).count;
  });

/** Trashed events that were updated or ended more than 90 days ago are deleted for good. */
export const daoEventPurgeTrashed = async (
  ability: AppAbility
): Promise<number> => {
  const limit = new Date(Date.now() - TRASH_KEEP_DAYS * DAY_MS);

  return purgeTrashed(
    "event",
    limitedTo(ability, "delete", "Event", {
      status: PublishStatus.TRASHED,
      OR: [{ updatedAt: { lt: limit } }, { lastEventDate: { lt: limit } }],
    }),
    true
  );
};

/** Trashed pages, locations or tours that were updated more than 90 days ago are deleted for good; a tour takes its stops along. */
export const daoTrashedPurge = async (
  ability: AppAbility,
  model: "Page" | "Location" | "Tour"
): Promise<number> => {
  const key = { Page: "page", Location: "location", Tour: "tour" }[
    model
  ] as PurgeKey;

  return purgeTrashed(
    key,
    limitedTo(ability, "delete", model, {
      status: PublishStatus.TRASHED,
      updatedAt: {
        lt: new Date(Date.now() - TRASH_KEEP_DAYS * DAY_MS),
      },
      // a location that a tour stop uses stays
      ...(model === "Location" ? { tourStops: { none: {} } } : {}),
    }),
    model === "Location"
  );
};

/** A highlight of the homepage setting: a published item of one of the three kinds. */
interface Highlight {
  type?: string;
  id?: number;
}

interface HighlightRemoval {
  highlight: Highlight;
  reason: "missing" | "unpublished" | "expired";
  /** the English title of an expired event, for the log */
  title?: string;
}

/** What the clean-up reads of an event, location or tour a highlight points at. */
type HighlightRow = {
  id: number;
  status: number;
  title_en?: string;
  lastEventDate?: Date | null;
};

const HIGHLIGHT_KINDS = {
  event: "event",
  location: "location",
  tour: "tour",
} as const;

/**
 * The one clean-up of the homepage highlights, used by the daily clean-up and by the script:
 * a highlight whose event, location or tour does not exist or is not PUBLISHED is removed,
 * and so is an event whose last day is over in Berlin. The others keep their order. The
 * setting is written only when a highlight goes.
 */
export const daoHighlightsClean = async (
  prisma: ApiPrismaClient,
  now: Date = new Date()
): Promise<HighlightRemoval[]> => {
  const setting = await prisma.setting.findFirst({
    where: { scope: "homepage", key: "highlights" },
  });
  const highlights = (setting?.value as { json?: unknown } | null)?.json;
  if (!setting || !Array.isArray(highlights)) return [];

  const client = prisma as unknown as Record<string, ModelDelegate>;
  const firstDay = startOfBerlinDay(now);
  const found: Record<string, Map<number, HighlightRow>> = {};

  for (const [type, delegate] of Object.entries(HIGHLIGHT_KINDS)) {
    const ids = [
      ...new Set(
        highlights
          .filter((h: Highlight) => h?.type === type)
          .map((h: Highlight) => h.id)
          .filter((id): id is number => Number.isInteger(id))
      ),
    ];
    const rows =
      ids.length > 0
        ? ((await client[delegate].findMany({
            where: { id: { in: ids } },
            select: {
              id: true,
              status: true,
              ...(type === "event"
                ? { title_en: true, lastEventDate: true }
                : {}),
            },
          })) as HighlightRow[])
        : [];
    found[type] = new Map(rows.map((row) => [row.id, row]));
  }

  const kept: unknown[] = [];
  const removed: HighlightRemoval[] = [];
  for (const highlight of highlights as Highlight[]) {
    const row =
      highlight?.type && highlight.type in HIGHLIGHT_KINDS
        ? found[highlight.type].get(highlight.id as number)
        : undefined;

    if (!highlight?.type || !(highlight.type in HIGHLIGHT_KINDS)) {
      kept.push(highlight);
    } else if (!row) {
      removed.push({ highlight, reason: "missing" });
    } else if (row.status !== PublishStatus.PUBLISHED) {
      removed.push({ highlight, reason: "unpublished" });
    } else if (
      highlight.type === "event" &&
      row.lastEventDate &&
      row.lastEventDate < firstDay
    ) {
      removed.push({ highlight, reason: "expired", title: row.title_en });
    } else {
      kept.push(highlight);
    }
  }

  if (removed.length > 0)
    await prisma.setting.update({
      data: { value: { json: kept as Prisma.InputJsonValue } },
      where: { id: setting.id },
    });

  return removed;
};

const defaults = {
  daoEventTrashExpired,
  daoEventPurgeTrashed,
  daoTrashedPurge,
  daoHighlightsClean,
  daoEventsDeleteForGood,
};

export default defaults;
