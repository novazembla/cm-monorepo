/**
 * renderWithProviders – THE render entry point for browser component tests
 * (test plan §2.1). Test files never import @testing-library/react (or another
 * render library) directly; after the React 18 upgrade only this file changes.
 *
 * Providers (mirror src/app/AppProviders.tsx): ConfigContextProvider, ChakraProvider
 * (app theme), styled-components ThemeProvider, a FRESH Redux store per render
 * (same reducers, no localStorage persistence) preloaded with the user, modules
 * and settings, ApolloProvider with the recording client (support/apollo.ts),
 * MemoryRouter (react-router 5). i18n is initialised in setup/i18n.ts ("en").
 *
 *   const r = renderWithProviders(<Update />, {
 *     route: "/events/update/12", path: "/events/update/:id",   // path -> <Route path>, so useParams works
 *     user: "editor",                                             // Role | AuthenticatedAppUserData | null (logged out)
 *     handlers: { event: { data: {...} }, eventUpdate: (v) => ({ data: { eventUpdate: { id: 12 } } }) },
 *     modules, settings: settingsState({ taxMapping: { eventType: "1" } }), language: "de",
 *   });
 *   await expect.element(page.getByRole("button", { name: "Update" })).toBeEnabled();   // vitest/browser
 *   r.apollo.lastCall("eventUpdate")?.variables
 *   r.history.location.pathname           // after navigation
 *   r.store.getState().user
 *   r.container, r.unmount(), r.rerender(ui)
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
import React from "react";
import { render, type RenderResult } from "@testing-library/react";
import { vi } from "vitest";
import i18n from "i18next";
import { ChakraProvider } from "@chakra-ui/react";
import { ThemeProvider } from "styled-components";
import { Provider } from "react-redux";
import { configureStore } from "@reduxjs/toolkit";
import { ApolloProvider } from "@apollo/client";
import { MemoryRouter, Route } from "react-router-dom";
import type { AuthenticatedAppUserData } from "@culturemap/core";

import * as slices from "~/redux/slices";
import { ConfigContext, ConfigContextProvider } from "~/provider/ConfigContextProvider";
import { config as appConfig, type AppConfig } from "~/config";
import { chakraTheme } from "~/theme/chakra";
import { styledComponentsTheme } from "~/theme/styledComponents";

import { createTestApollo, type GqlHandlers, type TestApollo } from "./apollo";
import { appUser, defaultModules, type Role } from "./data";

export interface RenderOptions {
  route?: string;
  /** Route pattern wrapped around `ui` (e.g. "/events/update/:id"). */
  path?: string;
  /** Role name, a full user object, or null for logged out. Default "editor". */
  user?: Role | AuthenticatedAppUserData | null;
  handlers?: GqlHandlers;
  modules?: Record<string, { id: number; key: string; name: Record<string, string>; withTaxonomies: boolean }>;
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
}

export interface RenderWithProvidersResult extends RenderResult {
  apollo: TestApollo;
  store: ReturnType<typeof createTestStore>;
  history: { location: { pathname: string; search: string }; push(path: string): void; goBack(): void; entries?: unknown[] };
}

export type EmailVerifiedState = "yes" | "no" | "unknown";

/**
 * A fresh Redux store (same reducers as the app, no localStorage persistence). `emailVerified` is opt-in:
 * without it the state is "yes" for a logged-in user and "unknown" logged out, as before.
 */
export function createTestStore(preloaded: {
  user: AuthenticatedAppUserData | null;
  modules: any;
  settings: any;
  emailVerified?: EmailVerifiedState;
}) {
  return configureStore({
    reducer: { modules: slices.modules, router: slices.router, settings: slices.settings, user: slices.user },
    preloadedState: {
      modules: { modules: preloaded.modules },
      settings: { settings: preloaded.settings },
      router: { router: { current: undefined, previous: undefined } },
      user: {
        authenticated: !!preloaded.user,
        appUserData: preloaded.user,
        emailVerified: preloaded.emailVerified ?? (preloaded.user ? "yes" : "unknown"),
        refreshing: false,
        allowRefresh: true,
        expires: new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString(),
      },
    },
  });
}

export function renderWithProviders(ui: React.ReactElement, opts: RenderOptions = {}): RenderWithProvidersResult {
  const user = opts.user === undefined ? appUser("editor") : typeof opts.user === "string" ? appUser(opts.user) : opts.user;
  const store = createTestStore({
    user,
    modules: opts.modules ?? defaultModules,
    settings: opts.settings ?? {},
    emailVerified: opts.emailVerified,
  });
  const apollo = createTestApollo(opts.handlers ?? {});
  if (opts.language && i18n.language !== opts.language) void i18n.changeLanguage(opts.language);

  const historyRef: { current: any } = { current: null };
  const content = opts.path ? <Route path={opts.path}>{ui}</Route> : ui;

  const withConfig = (children: React.ReactElement) =>
    opts.config ? (
      <ConfigContext.Provider value={{ ...appConfig, ...opts.config }}>{children}</ConfigContext.Provider>
    ) : (
      <ConfigContextProvider>{children}</ConfigContextProvider>
    );

  const result = render(
    withConfig(
      <ChakraProvider theme={chakraTheme} environment={{ getDocument: () => document, getWindow: () => window }} disableEnvironment>
        <ThemeProvider theme={styledComponentsTheme}>
          <Provider store={store}>
            <ApolloProvider client={apollo.client}>
              <MemoryRouter initialEntries={[opts.route ?? "/"]}>
                <Route
                  render={({ history }) => {
                    historyRef.current = history;
                    return null;
                  }}
                />
                {content}
              </MemoryRouter>
            </ApolloProvider>
          </Provider>
        </ThemeProvider>
      </ChakraProvider>
    )
  );

  return Object.assign(result, {
    apollo,
    store,
    get history() {
      return historyRef.current;
    },
  }) as RenderWithProvidersResult;
}

let originalFetch: typeof window.fetch | undefined;

/** Replace window.fetch with a spy that answers 200 "" (e.g. cache-warming requests to VITE_FRONTEND_URL). */
export function mockWindowFetch(impl?: (...args: Parameters<typeof fetch>) => Promise<Response>) {
  if (!originalFetch) originalFetch = window.fetch;
  const spy = vi.fn(impl ?? (async () => new Response("", { status: 200 })));
  window.fetch = spy as any;
  return spy;
}

/** Called by setup/browser.ts after each test. */
export function restoreWindowFetch(): void {
  if (originalFetch) window.fetch = originalFetch;
  originalFetch = undefined;
}

/** Called by setup/browser.ts after each test: back to "en". */
export async function i18nReset(): Promise<void> {
  if (i18n.isInitialized && i18n.language !== "en") await i18n.changeLanguage("en");
}
