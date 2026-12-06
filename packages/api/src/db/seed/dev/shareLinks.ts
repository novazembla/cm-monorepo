/**
 * Edit links of the dev seed (not written by the staging seed, which is reachable from outside):
 * one location and one event that were last changed through a link, each with a link in every state
 * the edit-link dialog shows, and one link with a fixed token that the seed prints.
 * Both records are for review, so the public site never lists them. This runs after every other
 * record, so no existing id moves.
 */
import { createHash } from "node:crypto";
import { PublishStatus } from "@culturemap/core";

import { getApiConfig } from "../../../config/index.js";
import { shareSecretHash } from "../../../services/serviceShareLink.js";
import { dateRow, day, p, slugify } from "./lib.js";
import { createEvent, createLocation } from "./index.js";
import type { SeedContext } from "./index.js";

/** The token of the link whose address the seed prints: 43 base64url characters, a dev value only. */
export const DEV_SHARE_TOKEN = "dev-only-edit-link-token-000000000000000000";

/** The admin app's address when `BASE_URL_BACKEND` is not set. */
const DEFAULT_ADMIN_URL = "http://localhost:4001";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** A fixed token per link name, so that a run gives the same links; they are never printed. */
const tokenOf = (name: string) =>
  createHash("sha256").update(`dev-seed-edit-link:${name}`).digest("base64url");

type Subject = { locationId: number } | { eventId: number };

export async function seedShareLinks(ctx: SeedContext): Promise<string> {
  const { prisma, users } = ctx;
  const editorId = users.editor.id;
  const now = Date.now();
  const ago = (ms: number) => new Date(now - ms);
  const ahead = (ms: number) => new Date(now + ms);

  const title = {
    location: {
      de: "Location: changed through an edit link (DE)",
      en: "Location: changed through an edit link (EN)",
    },
    event: {
      de: "Event: changed through an edit link (DE)",
      en: "Event: changed through an edit link (EN)",
    },
  };

  const locationId = await createLocation(ctx, {
    key: "feature-changedThroughLink",
    title: { de: `AAA ${title.location.de}`, en: `AAA ${title.location.en}` },
    slug: {
      de: slugify(title.location.de),
      en: slugify(title.location.en),
    },
    status: PublishStatus.FORREVIEW,
    ownerId: editorId,
    point: null,
    description: {
      de: p("Zuletzt über einen Bearbeitungslink geändert."),
      en: p("Last changed through an edit link."),
    },
  });
  const eventId = await createEvent(ctx, {
    key: "feature-changedThroughLink",
    title: title.event,
    status: PublishStatus.FORREVIEW,
    ownerId: editorId,
    dates: [dateRow(day(10), "18:00", "20:00")],
    description: {
      de: p("Zuletzt über einen Bearbeitungslink geändert."),
      en: p("Last changed through an edit link."),
    },
    locationKeys: ["venue-42652"],
  });

  // The change came through a link: the link saved after the record's last change. The record's
  // change time is set by hand, because the database sets it to the moment of the write.
  const changedAt = ago(3 * HOUR);
  await prisma.location.update({
    where: { id: locationId },
    data: { updatedAt: changedAt },
  });
  await prisma.event.update({
    where: { id: eventId },
    data: { updatedAt: changedAt },
  });

  const link = (
    subject: Subject,
    name: string,
    o: {
      token?: string;
      note?: string;
      createdAt: Date;
      expiresAt: Date;
      revokedAt?: Date;
      lastUsedAt?: Date;
      lastSavedAt?: Date;
    }
  ) =>
    prisma.shareLink.create({
      data: {
        ...subject,
        tokenHash: shareSecretHash(o.token ?? tokenOf(name)),
        createdById: editorId,
        note: o.note ?? "",
        createdAt: o.createdAt,
        expiresAt: o.expiresAt,
        revokedAt: o.revokedAt ?? null,
        lastUsedAt: o.lastUsedAt ?? null,
        lastSavedAt: o.lastSavedAt ?? null,
      },
    });

  for (const [kind, subject] of [
    ["location", { locationId }],
    ["event", { eventId }],
  ] as const) {
    await link(subject, `${kind}-saved`, {
      note: "Saved by the organiser",
      createdAt: ago(2 * DAY),
      expiresAt: ahead(12 * DAY),
      lastUsedAt: ago(2 * HOUR),
      lastSavedAt: ago(HOUR),
    });
    await link(subject, `${kind}-active`, {
      note: "For the press office",
      createdAt: ago(DAY),
      expiresAt: ahead(29 * DAY),
    });
    await link(subject, `${kind}-revoked`, {
      note: "Sent to the wrong address",
      createdAt: ago(5 * DAY),
      expiresAt: ahead(25 * DAY),
      revokedAt: ago(4 * DAY),
    });
    await link(subject, `${kind}-expired`, {
      note: "Last month's round",
      createdAt: ago(40 * DAY),
      expiresAt: ago(10 * DAY),
      lastUsedAt: ago(30 * DAY),
    });
  }

  await link({ locationId }, "location-fixed", {
    token: DEV_SHARE_TOKEN,
    note: "Dev link with a fixed token",
    createdAt: ago(HOUR),
    expiresAt: ahead(30 * DAY),
  });

  const adminUrl = getApiConfig().baseUrl.backend || DEFAULT_ADMIN_URL;
  return `${adminUrl}/share#${DEV_SHARE_TOKEN}`;
}
