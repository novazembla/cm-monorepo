/**
 * Session mode: the app's REAL Redux store (`~/redux/store`, persisted to localStorage) and the REAL Apollo client
 * (`initializeClient(config)` from `~/services/apollo`: authLink → refresh/logout link → RetryLink → errorLink →
 * HttpLink), with `window.fetch` stubbed to answer GraphQL requests from handler maps. Use it for cases that need
 * `services/user.ts`, the token refresh, the FORBIDDEN logout or `AuthenticationSessionActiveGate`; everything else
 * uses `renderWithProviders` / `renderAppRoutes` (own store and recording client per render).
 *
 *   const session = useSessionMode();                         // file or describe level: installs the hooks below
 *   it("…", async () => {
 *     session.setHandlers({ ...userHandlers(), users: [{ errors: [UNAUTHENTICATED_ERROR], data: { users: null } }, undefined] });
 *     await session.loginAs("administrator");                 // what a successful authLogin does: tokens + user.login
 *     const r = session.render({ route: "/users" });          // the app routes (gate: true adds the session gate)
 *     await expect.poll(() => session.callsOf("users").length).toBe(2);
 *     session.callsOf("users")[1].authorization              // "Bearer <token>" sent with that request
 *     session.store.getState().user, r.history.location.pathname
 *   });
 *
 * Handlers: the `GqlHandlers` of support/apollo.ts (static result or function of the variables), plus
 * - an ARRAY: the n-th request of that operation gets the n-th entry; `undefined` entries and requests past the end
 *   fall back to the `fallback` handlers given to `useSessionMode({ fallback })` / `setFallback(...)`, if any;
 * - `httpAnswer(status, body?, headers?)`: a non-GraphQL HTTP answer (e.g. 500, or 429 with a `Retry-After` header), for the RetryLink cases.
 * An operation without a handler answers HTTP 200 with the GraphQL error "No test handler for <name>" (never a network
 * error, which the RetryLink would retry) and is recorded too. Requests to other URLs (cache warming, map styles)
 * get 200 "" and are recorded in `otherRequests`.
 *
 * Reset after every test (afterEach of this module, before the setup file's own): unmount, wait until the client has
 * no active queries (useQuery unsubscribes one macrotask after unmount) and until no refresh lock (`REFRESH_LOCK` of
 * `services/sessionShare.ts`) is held or pending, `user.logout()` (clears
 * the refresh timer, the in-memory tokens, the `authRefresh` cookie and the store's user; resets the client),
 * `client.clearStore()`, wait for the store's debounced localStorage save, then remove `loginStatus` and the
 * `redux_localstorage_simple` key; the fetch stub is restored by the setup file.
 *
 * Isolation rules (measured, see the support README section "Round `users` browser helpers"): session mode shares
 * one store and one client per test FILE (module singletons of that iframe); tests in a file run one after another,
 * never with `it.concurrent`. Do not mix session-mode renders and `renderWithProviders` renders in one test.
 */
import { render, cleanup, type RenderResult } from "@testing-library/react";
import { afterEach, beforeEach, expect } from "vitest";
import { ChakraProvider } from "@chakra-ui/react";
import { Provider } from "react-redux";
import type { ApolloClient } from "@apollo/client";
import { ApolloProvider } from "@apollo/client/react";
import { createMemoryRouter } from "react-router";
import { RouterProvider } from "react-router/dom";

import { store } from "~/redux/store";
import { initializeClient } from "~/services/apollo";
import { authentication, user } from "~/services";
import { REFRESH_LOCK } from "~/services/sessionShare";
import { ConfigContextProvider } from "~/provider/ConfigContextProvider";
import { getAppConfig } from "~/config";
import { system } from "~/theme/system";
import { Toaster } from "~/components/chakra/toaster";
import { STORAGE_ITEM_NAME } from "~/hooks/useAuthTabWideLogInOutReload";

import type { GqlHandler, GqlHandlerResult, GqlVariables } from "./apollo";
import type { Role } from "./data";
import { mockWindowFetch, historyOf, type TestHistory } from "./render";
import { createAppRoutes } from "~/app/appRoutes";
import {
  fakeAuthTokens,
  type FakeAuthTokens,
  type FakeAuthTokensOptions,
} from "./tokens";

/** The key redux-localstorage-simple saves the whole store under (default namespace, no `states`). */
export const PERSISTED_STORE_KEY = "redux_localstorage_simple";

/** The API's answer when only the refresh token is valid (measured; e2e/support/graphql-route.ts has the same). */
export const UNAUTHENTICATED_ERROR = {
  message: "Authentication failed (maybe refresh)",
  extensions: { code: "UNAUTHENTICATED" },
};
/** The API's answer when the caller lacks the permission (also anonymous callers). */
export const FORBIDDEN_ERROR = {
  message: "Access Denied",
  extensions: { code: "FORBIDDEN" },
};
/** Whole answer bodies: `data` is `null` for non-null fields (`userProfileRead`) and `{ <field>: null }` for nullable ones (`users`). */
export const unauthenticated = (data: unknown = null): GqlHandlerResult =>
  ({ errors: [UNAUTHENTICATED_ERROR], data }) as GqlHandlerResult;
export const forbidden = (data: unknown = null): GqlHandlerResult =>
  ({ errors: [FORBIDDEN_ERROR], data }) as GqlHandlerResult;

const HTTP_ANSWER = Symbol("httpAnswer");
export interface HttpAnswer {
  [HTTP_ANSWER]: true;
  status: number;
  body: string;
  headers: Record<string, string>;
}
/** A plain HTTP answer instead of a GraphQL result (e.g. `httpAnswer(500)`); `headers` are added to the answer. */
export const httpAnswer = (
  status: number,
  body: unknown = "",
  headers: Record<string, string> = {}
): HttpAnswer => ({
  [HTTP_ANSWER]: true,
  status,
  body: typeof body === "string" ? body : JSON.stringify(body),
  headers,
});

export type SessionHandler =
  | GqlHandler
  | HttpAnswer
  | ((variables: GqlVariables) => HttpAnswer);
export type SessionHandlers = Record<
  string,
  SessionHandler | (SessionHandler | undefined)[]
>;

export interface SessionRequest {
  operationName: string;
  variables: GqlVariables;
  /** The `authorization` header sent with the request ("Bearer …"), or undefined. */
  authorization?: string;
  /** The `accept` header sent with the request, or undefined. */
  accept?: string;
  /** 1-based number of this request among the requests of the same operation. */
  n: number;
}

export interface SessionRenderOptions {
  route?: string;
  /** Wrap the routes in `AuthenticationSessionActiveGate` (as App.tsx). Default false. */
  gate?: boolean;
  /** Render this element instead of the route table (inside the same providers and router). */
  ui?: React.ReactElement;
  /** An element rendered next to the router, inside the same providers. */
  besides?: React.ReactNode;
  /** Render inside <StrictMode>, as the app's entry does in development (effects and ref callbacks run twice on mount). Default false. */
  strict?: boolean;
}

export interface SessionRenderResult extends RenderResult {
  history: TestHistory;
}

export interface SessionMode {
  readonly store: typeof store;
  readonly client: ApolloClient;
  readonly calls: SessionRequest[];
  readonly otherRequests: string[];
  callsOf(operationName: string): SessionRequest[];
  lastCall(operationName: string): SessionRequest | undefined;
  /** Add or replace handlers (also during a test). */
  setHandlers(h: SessionHandlers): void;
  /** Handlers used where `setHandlers` has none (or an array entry is `undefined`). */
  setFallback(h: SessionHandlers): void;
  /** What a successful `authLogin` does: store the fake tokens, set the `authRefresh` cookie, `user.login(payload.user)`. */
  loginAs(role: Role, o?: FakeAuthTokensOptions): Promise<FakeAuthTokens>;
  render(o?: SessionRenderOptions): SessionRenderResult;
}

const isHttpAnswer = (v: unknown): v is HttpAnswer =>
  !!v &&
  typeof v === "object" &&
  (v as Record<PropertyKey, unknown>)[HTTP_ANSWER] === true;

const headerOf = (
  init: RequestInit | undefined,
  name: string
): string | undefined => {
  const h = init?.headers;
  if (!h) return undefined;
  if (h instanceof Headers) return h.get(name) ?? undefined;
  if (Array.isArray(h)) return h.find(([k]) => k.toLowerCase() === name)?.[1];
  const entry = Object.entries(h).find(([k]) => k.toLowerCase() === name);
  return entry?.[1] as string | undefined;
};

const json = (
  status: number,
  body: string,
  headers: Record<string, string> = {}
) =>
  new Response(body, {
    status,
    headers: { "content-type": "application/json", ...headers },
  });

/**
 * Installs session mode for the current file (or describe block): a fresh fetch stub and empty handlers before every
 * test, the reset after every test. Returns the handle used inside the tests.
 */
export function useSessionMode(
  o: { fallback?: SessionHandlers } = {}
): SessionMode {
  const config = getAppConfig();
  const graphqlUrl = config.apiGraphQLUrl as string;
  let handlers: SessionHandlers = {};
  let fallback: SessionHandlers = { ...(o.fallback ?? {}) };
  const calls: SessionRequest[] = [];
  const otherRequests: string[] = [];
  let client: ApolloClient | null = null;
  let rendered: RenderResult | null = null;

  const pick = (name: string, n: number): SessionHandler | undefined => {
    const own = handlers[name];
    const fromList = (h: SessionHandlers[string] | undefined) =>
      Array.isArray(h) ? h[n - 1] : h;
    return fromList(own) ?? fromList(fallback[name]);
  };

  const answer = async (
    body: { operationName?: string; variables?: GqlVariables },
    init?: RequestInit
  ) => {
    const operationName = body.operationName ?? "(anonymous)";
    const n = calls.filter((c) => c.operationName === operationName).length + 1;
    const variables = JSON.parse(JSON.stringify(body.variables ?? {}));
    calls.push({
      operationName,
      variables,
      authorization: headerOf(init, "authorization"),
      accept: headerOf(init, "accept"),
      n,
    });
    const h = pick(operationName, n);
    if (!h) {
      console.warn(
        `[session mode] no handler for operation "${operationName}"`
      );
      return json(
        200,
        JSON.stringify({
          errors: [{ message: `No test handler for ${operationName}` }],
          data: null,
        })
      );
    }
    const result =
      typeof h === "function"
        ? await (h as (variables: GqlVariables) => unknown)(variables)
        : h;
    if (isHttpAnswer(result))
      return json(result.status, result.body, result.headers);
    return json(200, JSON.stringify(result));
  };

  beforeEach(() => {
    handlers = {};
    fallback = { ...(o.fallback ?? {}) };
    calls.length = 0;
    otherRequests.length = 0;
    client = initializeClient(config);
    mockWindowFetch(async (input, init) => {
      const url =
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.href
            : input.url;
      if (url !== graphqlUrl) {
        otherRequests.push(url);
        return new Response("", { status: 200 });
      }
      const raw = typeof init?.body === "string" ? init.body : "";
      return answer(raw ? JSON.parse(raw) : {}, init);
    });
  });

  afterEach(async () => {
    if (rendered) {
      rendered.unmount();
      rendered = null;
    }
    cleanup();
    try {
      // useQuery unsubscribes one macrotask after unmount: wait until no query is active, or the logout's store
      // reset refetches the unmounted query and its retries reach the next test
      await expect
        .poll(() => client?.getObservableQueries("active").size ?? 0)
        .toBe(0);
      // a refresh that waits for the lock of another tab (or a lock a test still holds) would run in the next test:
      // wait until the lock is free and nobody queues for it
      await expect
        .poll(
          async () => {
            const { held = [], pending = [] } =
              (await navigator.locks?.query()) ?? {};
            return [...held, ...pending].filter(
              (lock) => lock.name === REFRESH_LOCK
            ).length;
          },
          { timeout: 5000 }
        )
        .toBe(0);
    } finally {
      await user.logout();
    }
    await client?.clearStore();
    // the store saves itself 500 ms (debounced) after the last action: wait for that write, then remove it
    localStorage.removeItem(PERSISTED_STORE_KEY);
    await expect
      .poll(() => localStorage.getItem(PERSISTED_STORE_KEY), { timeout: 3000 })
      .not.toBeNull();
    localStorage.removeItem(PERSISTED_STORE_KEY);
    localStorage.removeItem(STORAGE_ITEM_NAME);
  });

  return {
    store,
    get client() {
      if (!client)
        throw new Error("session mode: the client exists only inside a test");
      return client;
    },
    calls,
    otherRequests,
    callsOf: (name) => calls.filter((c) => c.operationName === name),
    lastCall: (name) =>
      [...calls].reverse().find((c) => c.operationName === name),
    setHandlers: (h) => {
      handlers = { ...handlers, ...h };
    },
    setFallback: (h) => {
      fallback = { ...fallback, ...h };
    },
    loginAs: async (role, tokenOptions) => {
      const t = fakeAuthTokens(role, tokenOptions);
      const payload = authentication.getTokenPayload(t.access);
      if (!payload)
        throw new Error(
          "session mode: loginAs got tokens getTokenPayload refuses (expired?)"
        );
      authentication.setAuthToken(t.access);
      authentication.setPreviewToken(t.preview);
      authentication.setRefreshCookie(
        t.refresh as Parameters<typeof authentication.setRefreshCookie>[0]
      );
      await user.login(payload.user);
      return t;
    },
    render: (ro = {}) => {
      if (!client) throw new Error("session mode: render only inside a test");
      const router = createMemoryRouter(
        ro.ui
          ? [{ path: "*", element: ro.ui }]
          : createAppRoutes({
              sessionGate: ro.gate ?? false,
              scrollOnNavigate: false,
            }),
        { initialEntries: [ro.route ?? "/"] }
      );
      const history = historyOf(router);
      const result = render(
        <ConfigContextProvider>
          <ChakraProvider value={system}>
            <Provider store={store}>
              <ApolloProvider client={client}>
                <RouterProvider router={router} useTransitions={false} />
                {ro.besides}
              </ApolloProvider>
            </Provider>
            <Toaster />
          </ChakraProvider>
        </ConfigContextProvider>,
        { reactStrictMode: ro.strict === true }
      );
      rendered = result;
      return Object.assign(result, {
        history,
      }) as SessionRenderResult;
    },
  };
}
