import type { PermissionNames } from "@culturemap/core";

import {
  daoShareLinkCreator,
  daoShareLinksActiveOf,
} from "../dao/shareLink.js";
import type {
  ShareLinkRow,
  ShareSubject as Subject,
} from "../dao/shareLink.js";
import type { OwnerName } from "../dao/owner.js";
import {
  shareLinkCreate,
  shareLinkFind,
  shareLinkReplace,
  shareLinkRevoke,
  shareLogin,
  shareLogout,
  shareRefresh,
  shareSubjectOf,
  SHARE_COOKIE,
} from "../services/serviceShareLink.js";
import type {
  ShareLinkCreatedAnswer,
  ShareSessionAnswer,
} from "../services/serviceShareLink.js";
import { authorizationRejected } from "../errors/index.js";
import { builder } from "./builder.js";
import { AuthPayloadToken } from "./auth.js";
import { authorizeApiUser, Owner } from "./helpers/index.js";
import type { ResolverContext } from "./context.js";
import { BooleanResult } from "./shared.js";

export const ShareSubject = builder.enumType("ShareSubject", {
  description: "The kind of record an edit link opens",
  values: ["Location", "Event"] as const,
});

const ShareSession = builder
  .objectRef<ShareSessionAnswer>("ShareSession")
  .implement({
    description:
      "A session of the holder of an edit link: a short access token for the one record",
    fields: (t) => ({
      access: t.field({
        type: AuthPayloadToken,
        nullable: false,
        resolve: (p) => p.access,
      }),
      subject: t.field({
        type: ShareSubject,
        nullable: false,
        resolve: (p) => p.subject,
      }),
      recordId: t.exposeInt("recordId", { nullable: false }),
      linkExpiresAt: t.field({
        type: "DateTime",
        nullable: false,
        resolve: (p) => p.linkExpiresAt,
      }),
    }),
  });

type ShareLinkShape = ShareLinkRow & { createdBy?: OwnerName | null };

/** A stored link always has exactly one record; anything else is a broken row and must not be answered as a guess. */
const linkTarget = (link: ShareLinkRow) => {
  const target = shareSubjectOf(link);
  if (!target) throw new Error(`Share link ${link.id} has no single record`);
  return target;
};

const ShareLink = builder.objectRef<ShareLinkShape>("ShareLink").implement({
  description:
    "An edit link for one location or event. The token is never part of it.",
  fields: (t) => ({
    id: t.exposeInt("id", { nullable: false }),
    subject: t.field({
      type: ShareSubject,
      nullable: false,
      resolve: (p) => linkTarget(p).subject,
    }),
    recordId: t.int({
      nullable: false,
      resolve: (p) => linkTarget(p).recordId,
    }),
    note: t.exposeString("note", { nullable: false }),
    createdAt: t.field({
      type: "DateTime",
      nullable: false,
      resolve: (p) => p.createdAt,
    }),
    expiresAt: t.field({
      type: "DateTime",
      nullable: false,
      resolve: (p) => p.expiresAt,
    }),
    lastUsedAt: t.field({ type: "DateTime", resolve: (p) => p.lastUsedAt }),
    lastSavedAt: t.field({ type: "DateTime", resolve: (p) => p.lastSavedAt }),
    createdBy: t.field({
      type: Owner,
      resolve: async (p) =>
        p.createdBy ?? (await daoShareLinkCreator(p.createdById)),
    }),
  }),
});

const ShareLinkCreated = builder
  .objectRef<ShareLinkCreatedAnswer>("ShareLinkCreated")
  .implement({
    description:
      "A new edit link and its URL. The URL is shown here once and cannot be read again.",
    fields: (t) => ({
      link: t.field({
        type: ShareLink,
        nullable: false,
        resolve: (p) => p.link,
      }),
      url: t.exposeString("url", { nullable: false }),
    }),
  });

const managePermission = (subject: Subject): PermissionNames =>
  subject === "Location" ? "locationUpdate" : "eventUpdate";

/** Only the callers who may update every record of the kind manage its links. */
const mayManage = (ctx: ResolverContext, subject: Subject): boolean =>
  authorizeApiUser(ctx, managePermission(subject));

/**
 * For the operations that name a link: the caller must be able to manage links at all, and, when
 * the link exists, those of its kind. An unknown link is answered by the resolver.
 */
const mayManageLink = async (
  ctx: ResolverContext,
  id: number
): Promise<boolean> => {
  authorizeApiUser(ctx, ["locationUpdate", "eventUpdate"]);

  const link = await shareLinkFind(id).catch(() => null);
  const target = link ? shareSubjectOf(link) : null;
  if (target && !ctx.apiUser?.can(managePermission(target.subject)))
    throw authorizationRejected();

  return true;
};

builder.queryFields((t) => ({
  shareLinks: t.field({
    type: [ShareLink],
    nullable: false,
    description:
      "The open edit links of one record, newest first, without the token.",
    args: {
      subject: t.arg({ type: ShareSubject, required: true }),
      id: t.arg.int({ required: true }),
    },
    authScopes: (_parent, args, ctx) => ({
      rule: () => mayManage(ctx, args.subject),
    }),
    resolve: (_root, args) => daoShareLinksActiveOf(args.subject, args.id),
  }),
}));

builder.mutationFields((t) => ({
  shareLinkCreate: t.field({
    type: ShareLinkCreated,
    nullable: false,
    args: {
      subject: t.arg({ type: ShareSubject, required: true }),
      id: t.arg.int({ required: true }),
      expiresAt: t.arg({ type: "DateTime" }),
      note: t.arg.string(),
    },
    authScopes: (_parent, args, ctx) => ({
      rule: () => mayManage(ctx, args.subject),
    }),
    resolve: (_root, args, ctx) => shareLinkCreate(ctx.apiUser?.id ?? 0, args),
  }),

  shareLinkReplace: t.field({
    type: ShareLinkCreated,
    nullable: false,
    description:
      "Changes the expiry of a link: ends it and makes a new one with the same note.",
    args: {
      id: t.arg.int({ required: true }),
      expiresAt: t.arg({ type: "DateTime", required: true }),
    },
    authScopes: (_parent, args, ctx) => ({
      rule: () => mayManageLink(ctx, args.id),
    }),
    resolve: async (_root, args, ctx) =>
      shareLinkReplace(
        ctx.apiUser?.id ?? 0,
        await shareLinkFind(args.id),
        args.expiresAt
      ),
  }),

  shareLinkRevoke: t.field({
    type: BooleanResult,
    nullable: false,
    args: {
      id: t.arg.int({ required: true }),
    },
    authScopes: (_parent, args, ctx) => ({
      rule: () => mayManageLink(ctx, args.id),
    }),
    resolve: async (_root, args) => {
      await shareLinkRevoke(args.id);
      return { result: true };
    },
  }),

  // public: the link token is the credential; the call is rate-limited per client address
  authShareLogin: t.field({
    type: ShareSession,
    nullable: false,
    args: {
      token: t.arg.string({ required: true }),
    },
    resolve: (_root, args, { res }) => shareLogin(args.token, res),
  }),

  // reads only the share cookie, never the admin cookie
  authShareRefresh: t.field({
    type: ShareSession,
    nullable: false,
    resolve: (_root, _args, { res, req }) =>
      shareRefresh(req?.cookies?.[SHARE_COOKIE], res),
  }),

  authShareLogout: t.field({
    type: BooleanResult,
    nullable: false,
    resolve: async (_root, _args, { res, req }) => {
      await shareLogout(req?.cookies?.[SHARE_COOKIE], res);
      return { result: true };
    },
  }),
}));
