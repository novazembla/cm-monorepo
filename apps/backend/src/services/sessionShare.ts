/**
 * Open tabs of the admin share one session. A tab that gets new tokens (login, signup, refresh) sends the access and
 * preview token to the other tabs of the same browser profile; a tab that receives them uses them instead of
 * refreshing on its own. The API accepts each refresh token once and the refresh cookie is one per profile, so
 * refreshes of several tabs take turns (Web Locks API): the tab that waited first looks for a token another tab
 * has just shared and refreshes on its own only if none came.
 *
 * The tokens are never stored: they stay in the memory of each tab (`authentication.ts`). The refresh token is
 * http-only and never reaches the page, so it is never sent. Nothing here logs a message: it holds tokens.
 */
import type { AuthenticatedAppUserData } from "@culturemap/core";

import { authentication } from "./authentication";
import type { Token } from "./authentication";
import user from "./user";

import { store } from "~/redux/store";
import { isShareEntry } from "~/share/shareEntry";

const CHANNEL_NAME = "cm-admin-session";
export const REFRESH_LOCK = "cm-admin-session-refresh";
/** How long a tab waits for the message of a refresh that another tab finished (the marker cookie changed). */
export const SHARE_WAIT_MS = 1000;

type Reason = "login" | "refresh";

interface SessionMessage {
  kind: "cm-session";
  v: 1;
  reason: Reason;
  access: Token;
  preview: Token | null;
}

/** Where a tab goes after it took over a session: the start route decides by role, or straight to the role's page. */
export type AdoptedTarget = "start" | "role";

/**
 * The tab channel of the admin session. The edit link page takes no part in the admin session: it
 * neither sends nor receives tokens, so it gets no channel.
 */
export const openSessionChannel = (
  onShareEntry: boolean
): BroadcastChannel | null =>
  typeof BroadcastChannel === "function" && !onShareEntry
    ? new BroadcastChannel(CHANNEL_NAME)
    : null;

const channel = openSessionChannel(isShareEntry());

/** Counts the changes of the tokens this tab did not wait for itself: tokens taken over from another tab, or from a refresh of this tab. */
let adopted = 0;
export const adoptedCount = () => adopted;
/** A refresh of this tab got new tokens: a refresh of this tab that queued before it needs no request of its own. */
export const noteOwnTokens = () => {
  adopted += 1;
};

let waiters: (() => void)[] = [];

let onAdopted:
  | ((target: AdoptedTarget, user: AuthenticatedAppUserData) => void)
  | null = null;
export const setOnAdopted = (callback: typeof onAdopted) => {
  onAdopted = callback;
};

/** Sends the tokens this tab has just got to the other tabs. */
export const publish = (reason: Reason) => {
  const access = authentication.getAuthToken();
  if (!channel || !access) return;
  const message: SessionMessage = {
    kind: "cm-session",
    v: 1,
    reason,
    access,
    preview: authentication.getPreviewToken(),
  };
  channel.postMessage(message);
};

/** Resolves true when a session was taken over from another tab within `ms`, false otherwise. */
export const waitForShared = (ms: number): Promise<boolean> => {
  if (!channel) return Promise.resolve(false);
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      waiters = waiters.filter((w) => w !== finish);
      resolve(false);
    };
    const finish = () => {
      clearTimeout(timer);
      resolve(true);
    };
    const timer = setTimeout(done, ms);
    waiters.push(finish);
  });
};

const isToken = (value: unknown): value is Token =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as Token).token === "string" &&
  typeof (value as Token).expires === "string";

/** The message, if it is one of ours with tokens that can be used; anything else is ignored. */
const readMessage = (
  data: unknown
): { message: SessionMessage; user: AuthenticatedAppUserData } | null => {
  if (typeof data !== "object" || data === null) return null;
  const message = data as SessionMessage;
  if (message.kind !== "cm-session" || message.v !== 1) return null;
  if (message.reason !== "login" && message.reason !== "refresh") return null;
  if (!isToken(message.access)) return null;
  if (message.preview !== null && !isToken(message.preview)) return null;

  const payload = authentication.getTokenPayload(message.access);
  if (payload?.type !== "access") return null;
  if (message.preview) {
    const previewPayload = authentication.getTokenPayload(message.preview);
    if (previewPayload?.type !== "preview") return null;
  }

  // a message that arrives late or out of order must not replace a newer token
  const current = authentication.getAuthToken();
  if (
    current &&
    new Date(message.access.expires).getTime() <=
      new Date(current.expires).getTime()
  )
    return null;

  return { message, user: payload.user };
};

const adopt = ({
  message,
  user: appUser,
}: {
  message: SessionMessage;
  user: AuthenticatedAppUserData;
}) => {
  authentication.setAuthToken(message.access);
  if (message.preview) authentication.setPreviewToken(message.preview);
  else authentication.removePreviewToken();
  void user.login(appUser);
  adopted += 1;
  const waiting = waiters;
  waiters = [];
  waiting.forEach((w) => {
    w();
  });
};

const onMessage = (event: MessageEvent) => {
  const read = readMessage(event.data);
  if (!read) return;

  // the tab's state when the message arrives, not when the page was rendered
  const { authenticated, refreshing, appUserData } = store.getState().user;
  const loggedIn = authenticated && appUserData !== null;
  const pending = !loggedIn && refreshing;

  if (pending) {
    // a refresh of this tab waits for its turn: it ends with these tokens, and the tab stays where it is
    adopt(read);
  } else if (loggedIn) {
    adopt(read);
    // a tab that was another user's follows the new one
    if (appUserData.id !== read.user.id) onAdopted?.("role", read.user);
  } else if (read.message.reason === "login") {
    adopt(read);
    onAdopted?.("start", read.user);
  }
  // a refresh message never logs in a tab that is logged out: its tab may have logged out just before
};

if (channel) channel.onmessage = onMessage;
// a hot reload of this module must not leave the old channel receiving next to the new one
import.meta.hot?.dispose(() => channel?.close());

let heldHere = false;
/** Whether this tab holds the lock right now (for any of its callers). */
export const lockHeldHere = () => heldHere;

/** How long a login, signup or logout waits for the lock: after that it goes ahead without it, as before the lock existed. */
export const LOCK_WAIT_LIMIT_MS = 30_000;

interface LockOptions {
  /**
   * The refresh of the tab only: when this tab already holds the lock, run at once. A request of a login or logout
   * that is answered "maybe refresh" starts a refresh while the tab holds the lock, and that refresh must not wait
   * for the lock its own caller holds. Everyone else queues, behind the refresh of the tab as well.
   */
  reentrant?: boolean;
  /** Stop waiting for the lock after this long and run `fn` without it. No bound by default (the refresh). */
  maxWaitMs?: number;
}

/** Runs `fn` while no other tab refreshes or logs in. */
export const withRefreshLock = async <T>(
  fn: () => Promise<T>,
  { reentrant = false, maxWaitMs }: LockOptions = {}
): Promise<T> => {
  const locks = typeof navigator === "undefined" ? undefined : navigator.locks;
  if (!locks || (reentrant && heldHere)) return fn();

  let granted = false;
  const controller = new AbortController();
  const timer =
    maxWaitMs === undefined
      ? undefined
      : setTimeout(() => controller.abort(), maxWaitMs);
  try {
    // the lock is held until the promise of `fn` settles
    return await locks.request(
      REFRESH_LOCK,
      { mode: "exclusive", signal: controller.signal },
      async () => {
        granted = true;
        clearTimeout(timer);
        const outer = heldHere;
        heldHere = true;
        try {
          return await fn();
        } finally {
          heldHere = outer;
        }
      }
    );
  } catch (error) {
    // the wait ran out before the lock was granted
    if (!granted && controller.signal.aborted) return fn();
    throw error;
  } finally {
    clearTimeout(timer);
  }
};
