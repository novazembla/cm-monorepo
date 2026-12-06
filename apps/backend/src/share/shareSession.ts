import type { ShareSubject } from "./ShareModeContext";

export interface ShareToken {
  token: string;
  expires: string;
}

/**
 * loading: the exchange or the first refresh runs.
 * ready: the session works.
 * invalid: the link was not accepted (unknown, expired or revoked).
 * ended: the session is over (the link ended, or the cookie is gone).
 * failed: the API could not be reached or answered with an error; the link may still work.
 * replaced: the share cookie now belongs to another edit link opened in this browser; this page
 * never switches to the other record.
 */
export type ShareStatus =
  | "loading"
  | "ready"
  | "invalid"
  | "ended"
  | "failed"
  | "replaced";

export interface ShareSessionState {
  status: ShareStatus;
  subject?: ShareSubject;
  recordId?: number;
  linkExpiresAt?: string;
}

interface SessionAnswer {
  access: ShareToken;
  subject: ShareSubject;
  recordId: number;
  linkExpiresAt: string;
}

const SESSION_FIELDS = `access { token expires } subject recordId linkExpiresAt`;

const LOGIN = `mutation authShareLogin($token: String!) { authShareLogin(token: $token) { ${SESSION_FIELDS} } }`;
const REFRESH = `mutation authShareRefresh { authShareRefresh { ${SESSION_FIELDS} } }`;

/** A new access token is fetched when the current one ends within this time. */
export const REFRESH_MARGIN_MS = 30_000;
const RETRY_AFTER_FAILURE_MS = 10_000;

type GqlAnswer<T> = {
  data?: Record<string, T> | null;
  errors?: { message: string; extensions?: { code?: string } }[];
};

class Unauthenticated extends Error {}

export interface ShareSession {
  getState: () => ShareSessionState;
  subscribe: (listener: () => void) => () => void;
  getToken: () => ShareToken | null;
  /** Exchanges the link token once, or restores the session from the cookie when there is none. */
  open: (linkToken: string | null) => Promise<void>;
  /** One refresh at a time; true when the session has a fresh access token afterwards. */
  refresh: () => Promise<boolean>;
  ensureFresh: () => Promise<void>;
}

/**
 * The session of the holder of an edit link. It lives in memory of this page only: no storage, no
 * tab channel, no lock. The API keeps the session in the `httpOnly` share cookie, which does not
 * rotate, so every tab of the browser can restore the session on its own.
 */
export const createShareSession = (graphqlUrl: string): ShareSession => {
  let state: ShareSessionState = { status: "loading" };
  let access: ShareToken | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let opening: Promise<void> | null = null;
  let refreshing: Promise<boolean> | null = null;
  const listeners = new Set<() => void>();

  const setState = (next: ShareSessionState) => {
    state = next;
    for (const listener of listeners) listener();
  };

  const send = async <T>(
    query: string,
    operationName: string,
    variables?: Record<string, unknown>
  ): Promise<T> => {
    const response = await fetch(graphqlUrl, {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json", accept: "*/*" },
      body: JSON.stringify({ query, operationName, variables }),
    });
    const body = (await response.json()) as GqlAnswer<T>;
    const first = body.errors?.[0];
    if (first?.extensions?.code === "UNAUTHENTICATED")
      throw new Unauthenticated();
    if (first || !body.data) throw new Error("share request failed");
    return Object.values(body.data)[0] as T;
  };

  const schedule = () => {
    clearTimeout(timer);
    if (!access) return;
    const wait =
      new Date(access.expires).getTime() - Date.now() - REFRESH_MARGIN_MS;
    timer = setTimeout(() => void refresh(), Math.max(wait, 1000));
  };

  const adopt = (answer: SessionAnswer) => {
    access = answer.access;
    schedule();
    setState({
      status: "ready",
      subject: answer.subject,
      recordId: answer.recordId,
      linkExpiresAt: answer.linkExpiresAt,
    });
  };

  const end = (status: "invalid" | "ended" | "failed" | "replaced") => {
    access = null;
    clearTimeout(timer);
    setState({ status });
  };

  const refresh = (): Promise<boolean> => {
    if (refreshing !== null) return refreshing;
    const run = (async () => {
      try {
        const answer = await send<SessionAnswer>(REFRESH, "authShareRefresh");
        // the cookie is one for every link of the browser: an answer for another record means another
        // link was opened here, and this page must not turn into that record
        if (
          state.status === "ready" &&
          (answer.subject !== state.subject ||
            answer.recordId !== state.recordId)
        ) {
          end("replaced");
          return false;
        }
        adopt(answer);
        return true;
      } catch (error) {
        // a failed send keeps the form on screen: only an answer of the API ends the session
        if (error instanceof Unauthenticated) end("ended");
        else if (state.status !== "ready") end("failed");
        else {
          // a short break of the network: try again soon, the form stays
          clearTimeout(timer);
          timer = setTimeout(() => void refresh(), RETRY_AFTER_FAILURE_MS);
        }
        return false;
      }
    })();
    refreshing = run;
    void run.finally(() => {
      if (refreshing === run) refreshing = null;
    });
    return run;
  };

  const open = (linkToken: string | null): Promise<void> => {
    if (opening !== null) return opening;
    opening = (async () => {
      if (!linkToken) {
        await refresh();
        return;
      }
      try {
        adopt(
          await send<SessionAnswer>(LOGIN, "authShareLogin", {
            token: linkToken,
          })
        );
      } catch (error) {
        end(error instanceof Unauthenticated ? "invalid" : "failed");
      }
    })();
    return opening;
  };

  return {
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getToken: () => access,
    open,
    refresh,
    ensureFresh: async () => {
      if (
        !access ||
        new Date(access.expires).getTime() - Date.now() < REFRESH_MARGIN_MS
      )
        await refresh();
    },
  };
};
