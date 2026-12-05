/**
 * renderWithProviders – THE render entry point for browser component tests
 * (test plan §2.1). Test files never import @testing-library/react (or another
 * render library) directly; after the React 18 upgrade only this file changes.
 *
 * Providers (mirror src/app/AppProviders.tsx): ConfigContextProvider, ChakraProvider
 * (app system) with the Toaster, a FRESH Redux store per render
 * (same reducers, no localStorage persistence) preloaded with the user, modules
 * and settings, ApolloProvider with the recording client (support/apollo.ts),
 * a memory data router (`createMemoryRouter`, `RouterProvider`). i18n is initialised in setup/i18n.ts ("en").
 *
 *   const r = renderWithProviders(<Update />, {
 *     route: "/events/update/12", path: "/events/update/:id",   // path -> the route pattern around `ui` (a prefix match), so useParams works
 *     user: "editor",                                             // Role | AuthenticatedAppUserData | null (logged out)
 *     handlers: { event: { data: {...} }, eventUpdate: (v) => ({ data: { eventUpdate: { id: 12 } } }) },
 *     modules, settings: settingsState({ taxMapping: { eventType: "1" } }), language: "de",
 *   });
 *   await expect.element(page.getByRole("button", { name: "Update" })).toBeEnabled();   // vitest/browser
 *   r.apollo.lastCall("eventUpdate")?.variables
 *   r.history.location.pathname           // after navigation
 *   r.store.getState().user
 *   r.container, r.unmount(), r.rerender(ui)
 *   renderWithProviders(<Update />, { strict: true });             // inside <StrictMode> (default off), rerender stays strict
 *
 *   // config override (merged over the app config, only for this render; only code that reads the
 *   // config through ConfigContext/useConfig sees it – modules importing `config` directly do not):
 *   renderWithProviders(<Update />, { ...locationUpdateRoute(), config: { mapStyleUrl: "" } });   // LocationPicker builds no map
 *
 *   const fetchSpy = mockWindowFetch();   // window.fetch -> vi.fn() resolving 200 "" (cache-warming calls); restored after each test
 *
 * Interact through `page` / `userEvent` / `expect.element` from "vitest/browser".
 * Note: toHaveTextContent is an EXACT match in Vitest 5 browser mode; use toMatchTextContent (06 §5).
 */
import { render, type RenderResult } from "@testing-library/react";
import { vi } from "vitest";
import i18n from "i18next";
import { ChakraProvider } from "@chakra-ui/react";
import { Provider } from "react-redux";
import { configureStore } from "@reduxjs/toolkit";
import { ApolloProvider } from "@apollo/client/react";
import {
  createMemoryRouter,
  type Location,
  type RouteObject,
} from "react-router";
import { RouterProvider } from "react-router/dom";
import type { AuthenticatedAppUserData } from "@culturemap/core";

import * as slices from "~/redux/slices";
import type { RootState } from "~/redux/store";
import { ConfigContext } from "~/provider/ConfigContext";
import { ConfigContextProvider } from "~/provider/ConfigContextProvider";
import { config as appConfig, type AppConfig } from "~/config";
import { system } from "~/theme/system";
import { Toaster } from "~/components/chakra/toaster";

import { createTestApollo, type GqlHandlers } from "./apollo";
import { type SentApollo, sentApollo } from "./sent";
import { appUser, defaultModules, type Role } from "./data";

export interface RenderOptions {
  route?: string;
  /** Route pattern wrapped around `ui` (e.g. "/events/update/:id"). */
  path?: string;
  /** Role name, a full user object, or null for logged out. Default "editor". */
  user?: Role | AuthenticatedAppUserData | null;
  handlers?: GqlHandlers;
  modules?: Record<
    string,
    {
      id: number;
      key: string;
      name: Record<string, string>;
      withTaxonomies: boolean;
    }
  >;
  settings?: Record<string, { key: string; value: unknown }>;
  language?: "en" | "de";
  /**
   * Shallow override of the app config for this render (ConfigContext). Without it the real
   * ConfigContextProvider is used, exactly as before. Reaches every `useConfig()` reader
   * (LocationPicker, forms, Update/Create screens), not modules that import `config` directly.
   */
  config?: Partial<AppConfig>;
  /** Redux `user.emailVerified` (opt-in; default "yes" logged in, "unknown" logged out). */
  emailVerified?: EmailVerifiedState;
  /** An element rendered next to the router, inside the same providers (e.g. `<SettingsLoader />`, which App.tsx also keeps outside the router). */
  besides?: React.ReactNode;
  /** Render inside <StrictMode>, as the app's entry does in development (effects and ref callbacks run twice on mount). Default false. */
  strict?: boolean;
}

export interface RenderWithProvidersResult extends RenderResult {
  apollo: SentApollo;
  store: ReturnType<typeof createTestStore>;
  history: TestHistory;
}

/** The view of the router that tests read as `r.history`. */
export interface TestHistory {
  readonly location: Location;
  push(path: string): void;
  goBack(): void;
  listen(fn: (location: Location) => void): () => void;
  readonly entries: Location[];
}

type DataRouter = ReturnType<typeof createMemoryRouter>;

/** `r.history` on top of a data router: the live location, push, goBack, the visited entries and a location listener. */
export function historyOf(router: DataRouter): TestHistory {
  const entries: Location[] = [router.state.location];
  let index = 0;
  let last = router.state.location;
  const listeners = new Set<(location: Location) => void>();
  router.subscribe((state) => {
    // the router swaps the location object only when a navigation completes
    if (state.location === last) return;
    last = state.location;
    if (state.historyAction === "PUSH") {
      entries.splice(index + 1);
      entries.push(state.location);
      index = entries.length - 1;
    } else if (state.historyAction === "REPLACE") {
      entries[index] = state.location;
    } else {
      index = Math.max(
        0,
        entries.findIndex((e) => e.key === state.location.key)
      );
    }
    for (const fn of listeners) fn(state.location);
  });
  return {
    get location() {
      return router.state.location;
    },
    push: (path: string) => {
      void router.navigate(path);
    },
    goBack: () => {
      void router.navigate(-1);
    },
    listen: (fn) => {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    get entries() {
      return entries.slice();
    },
  };
}

/**
 * The routes around a screen under test: with a `path` the screen sits on that pattern (a prefix match, as the old
 * `<Route path>` was; "/" matches everything), without one it stays mounted across navigations.
 */
function routesAround(
  ui: React.ReactElement | null,
  path?: string
): RouteObject[] {
  if (!path) return [{ path: "*", element: ui }];
  const prefix = path === "/" ? "*" : `${path.replace(/\/+$/, "")}/*`;
  return [
    { path: prefix, element: ui },
    { path: "*", element: null },
  ];
}

export type EmailVerifiedState = "yes" | "no" | "unknown";

/**
 * A fresh Redux store (same reducers as the app, no localStorage persistence). `emailVerified` is opt-in:
 * without it the state is "yes" for a logged-in user and "unknown" logged out, as before.
 */
export function createTestStore(preloaded: {
  user: AuthenticatedAppUserData | null;
  modules: RootState["modules"]["modules"];
  settings: RootState["settings"]["settings"];
  emailVerified?: EmailVerifiedState;
}) {
  return configureStore({
    reducer: {
      modules: slices.modules,
      router: slices.router,
      settings: slices.settings,
      user: slices.user,
    },
    preloadedState: {
      modules: { modules: preloaded.modules },
      settings: { settings: preloaded.settings },
      router: { router: { current: undefined, previous: undefined } },
      user: {
        authenticated: !!preloaded.user,
        appUserData: preloaded.user,
        emailVerified:
          preloaded.emailVerified ?? (preloaded.user ? "yes" : "unknown"),
        refreshing: false,
        allowRefresh: true,
        expires: new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString(),
      },
    },
  });
}

export function renderWithProviders(
  ui: React.ReactElement | null,
  opts: RenderOptions = {}
): RenderWithProvidersResult {
  return renderRoutes(routesAround(ui, opts.path), opts);
}

/** The same render with a route tree instead of one screen (the app's real routes, see routes.tsx). */
export function renderRoutes(
  routes: RouteObject[],
  opts: RenderOptions = {}
): RenderWithProvidersResult {
  const user =
    opts.user === undefined
      ? appUser("editor")
      : typeof opts.user === "string"
        ? appUser(opts.user)
        : opts.user;
  const store = createTestStore({
    user,
    modules: opts.modules ?? defaultModules,
    settings: opts.settings ?? {},
    emailVerified: opts.emailVerified,
  });
  const apollo = createTestApollo(opts.handlers ?? {});
  if (opts.language && i18n.language !== opts.language)
    void i18n.changeLanguage(opts.language);

  const router = createMemoryRouter(routes, {
    initialEntries: [opts.route ?? "/"],
  });
  const history = historyOf(router);

  const withConfig = (children: React.ReactElement) =>
    opts.config ? (
      <ConfigContext.Provider value={{ ...appConfig, ...opts.config }}>
        {children}
      </ConfigContext.Provider>
    ) : (
      <ConfigContextProvider>{children}</ConfigContextProvider>
    );

  const result = render(
    withConfig(
      <ChakraProvider value={system}>
        <Provider store={store}>
          <ApolloProvider client={apollo.client}>
            <RouterProvider router={router} useTransitions={false} />
            {opts.besides}
          </ApolloProvider>
        </Provider>
        <Toaster />
      </ChakraProvider>
    ),
    { reactStrictMode: opts.strict === true }
  );

  return Object.assign(result, {
    apollo: sentApollo(apollo),
    store,
    history,
  }) as RenderWithProvidersResult;
}

let originalFetch: typeof window.fetch | undefined;

/** Replace window.fetch with a spy that answers 200 "" (e.g. cache-warming requests to VITE_FRONTEND_URL). */
export function mockWindowFetch(
  impl?: (...args: Parameters<typeof fetch>) => Promise<Response>
) {
  if (!originalFetch) originalFetch = window.fetch;
  const spy = vi.fn(impl ?? (async () => new Response("", { status: 200 })));
  window.fetch = spy as unknown as typeof fetch;
  return spy;
}

/** Called by setup/browser.ts after each test. */
export function restoreWindowFetch(): void {
  if (originalFetch) window.fetch = originalFetch;
  originalFetch = undefined;
}

/** Called by setup/browser.ts after each test: back to "en". */
export async function i18nReset(): Promise<void> {
  if (i18n.isInitialized && i18n.language !== "en")
    await i18n.changeLanguage("en");
}
