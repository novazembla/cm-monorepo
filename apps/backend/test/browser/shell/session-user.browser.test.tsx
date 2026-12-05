/**
 * The session service `services/user.ts` and the flows that use it: header logout, the landing page per role after
 * a login, the refresh timer, and `isLocalSessionValid` (session mode: real store, real client, stubbed fetch).
 *
 * Targets:
 * - apps/backend/src/services/user.ts › login, logout, refreshToken, isLocalSessionValid
 * - apps/backend/src/components/app/Header.tsx › Header (onLogoutClick)
 * - apps/backend/src/hooks/mutations/useAuthLogoutMutation.ts › useAuthLogoutMutation
 * - apps/backend/src/hooks/useAuthentication.ts › useAuthentication (logoutAndRedirect)
 * - apps/backend/src/components/app/RouteHome.tsx › RouteHome (landing after login)
 * - apps/backend/src/components/app/RoutePrivate.tsx › RoutePrivate (landing of role user)
 */
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { authentication, user } from "~/services";
import type { Token } from "~/services/authentication";
import { httpAnswer, useSessionMode } from "../../support/session";
import { fakeAuthTokens } from "../../support/tokens";
import {
  locationHandlers,
  userHandlers,
  userListItem,
} from "../../support/data";
import { BUG_ASSERT } from "../form-messages-other/helpers";

const byId = (id: string) =>
  page.elementLocator(document.getElementById(id) as HTMLElement);

describe("Header logout", () => {
  const session = useSessionMode({
    fallback: userHandlers({
      list: [userListItem({ id: 7, email: "seven@test.local" })],
    }),
  });

  const logoutFromMenu = async () => {
    await expect.element(page.getByText("seven@test.local")).toBeVisible();
    await page.getByRole("button").first().click();
    await page.getByRole("menuitem", { name: "Logout" }).click();
  };

  it("Logout sends authLogout with the own id, ends the session and lands on /login (U-UI25)", async () => {
    await session.loginAs("administrator");
    const r = session.render({ route: "/users" });

    await logoutFromMenu();

    await expect.poll(() => r.history.location.pathname).toBe("/login");
    expect(session.callsOf("authLogout")).toHaveLength(1);
    expect(session.lastCall("authLogout")?.variables).toEqual({ userId: 1 });
    expect(session.store.getState().user.authenticated).toBe(false);
    expect(authentication.getAuthToken()).toBeNull();
    expect(authentication.getRefreshCookie()).toBeUndefined();
    expect(localStorage.getItem("loginStatus")).toBe("logged-out");
  });

  it("an authLogout answered with an error still logs out locally (U-UI25)", async () => {
    session.setHandlers({
      authLogout: { errors: [{ message: "Logout failed" }] },
    });
    await session.loginAs("administrator");
    const r = session.render({ route: "/users" });

    await logoutFromMenu();

    await expect.poll(() => r.history.location.pathname).toBe("/login");
    expect(session.callsOf("authLogout")).toHaveLength(1);
    expect(session.store.getState().user.authenticated).toBe(false);
    expect(localStorage.getItem("loginStatus")).toBe("logged-out");
  });

  it("an authLogout that fails at the network level still logs out locally (U-UI25)", async () => {
    session.setHandlers({ authLogout: httpAnswer(500) });
    await session.loginAs("administrator");
    const r = session.render({ route: "/users" });

    await logoutFromMenu();

    await expect
      .poll(() => r.history.location.pathname, { timeout: 10000 })
      .toBe("/login");
    expect(session.store.getState().user.authenticated).toBe(false);
    expect(authentication.getAuthToken()).toBeNull();
  });
});

describe("landing after a login", () => {
  const session = useSessionMode();

  const loginThroughThePage = async () => {
    await userEvent.type(
      page.getByRole("textbox", { name: "Email Address" }),
      "someone@test.local"
    );
    await userEvent.type(byId("password"), "a-password");
    await page.getByRole("button", { name: "Login", exact: true }).click();
    await expect
      .poll(() => session.store.getState().user.authenticated)
      .toBe(true);
  };

  it("role user lands on /profile after the login, not on Access denied (U-UI22)", async () => {
    session.setHandlers({
      ...locationHandlers(),
      ...userHandlers({ role: "user" }),
    });
    const r = session.render({ route: "/login" });

    await loginThroughThePage();

    await expect
      .poll(() => r.history.location.pathname, BUG_ASSERT)
      .toBe("/profile");
    expect(
      page.getByRole("heading", { name: "Access denied" }).elements()
    ).toHaveLength(0);
  });
});

describe("services/user.ts", () => {
  const session = useSessionMode({
    fallback: userHandlers({ role: "editor" }),
  });

  it("login keeps the user in the store and writes loginStatus 'logged-in' (U-UI37)", async () => {
    await session.loginAs("editor");

    expect(localStorage.getItem("loginStatus")).toBe("logged-in");
    expect(session.store.getState().user).toMatchObject({
      authenticated: true,
      refreshing: false,
      allowRefresh: true,
      appUserData: { id: 2, role: "editor" },
    });
  });

  it("logout writes 'logged-out' and clears the tokens, the cookie and the store (U-UI37)", async () => {
    await session.loginAs("editor");
    expect(authentication.getAuthToken()).not.toBeNull();
    expect(authentication.getPreviewToken()).not.toBeNull();
    expect(authentication.getRefreshCookie()).toBeTruthy();

    await user.logout();

    expect(localStorage.getItem("loginStatus")).toBe("logged-out");
    expect(authentication.getAuthToken()).toBeNull();
    expect(authentication.getPreviewToken()).toBeNull();
    expect(authentication.getRefreshCookie()).toBeUndefined();
    expect(session.store.getState().user).toMatchObject({
      authenticated: false,
      appUserData: null,
      emailVerified: "unknown",
    });
  });

  it("refreshToken without the refresh cookie logs out and sends nothing (U-UI37)", async () => {
    await session.loginAs("editor");
    authentication.removeRefreshCookie();

    await user.refreshToken();

    expect(session.store.getState().user.authenticated).toBe(false);
    expect(localStorage.getItem("loginStatus")).toBe("logged-out");
    expect(session.callsOf("authRefresh")).toHaveLength(0);
  });

  it("refreshToken with the cookie sends authRefresh once and stores the new tokens (U-UI37)", async () => {
    const first = await session.loginAs("editor");

    await user.refreshToken();

    await expect
      .poll(() => authentication.getAuthToken()?.token)
      .not.toBe(first.access.token);
    expect(session.callsOf("authRefresh")).toHaveLength(1);
    expect(session.lastCall("authRefresh")?.variables).toEqual({
      scope: "backend",
    });
    expect(session.store.getState().user).toMatchObject({
      authenticated: true,
      refreshing: false,
      allowRefresh: true,
    });
  });

  it("a login arms a refresh for 10 seconds before the access token expires (U-UI37)", async () => {
    const first = await session.loginAs("editor", fakeAuthTokensShortLived());

    await expect
      .poll(() => session.callsOf("authRefresh").length, { timeout: 4000 })
      .toBe(1);
    await expect
      .poll(() => authentication.getAuthToken()?.token)
      .not.toBe(first.access.token);
  });
});

/** An access token that expires in 10.4 s: the login's refresh timer then fires after about 0.4 s. */
const fakeAuthTokensShortLived = () => ({ accessExpiresInMs: 10_400 });

describe("isLocalSessionValid", () => {
  const setCookie = (value: string) => {
    document.cookie = `authRefresh=${encodeURIComponent(value)}; path=/`;
  };

  it("is false without the refresh cookie (U-UN13)", () => {
    expect(authentication.getRefreshCookie()).toBeUndefined();

    expect(user.isLocalSessionValid()).toBe(false);
  });

  it("is false for a cookie holding a past date (U-UN13)", () => {
    setCookie(new Date(Date.now() - 60_000).toISOString());

    expect(user.isLocalSessionValid()).toBe(false);
  });

  it("is false for a cookie that holds no date (U-UN13)", () => {
    setCookie("not-a-date");

    expect(user.isLocalSessionValid()).toBe(false);
  });

  it("is true for a cookie holding a future date (U-UN13)", () => {
    setCookie(new Date(Date.now() + 3600_000).toISOString());

    expect(user.isLocalSessionValid()).toBe(true);
  });

  it("is true after the app stored a refresh cookie from fresh tokens (U-UN13)", () => {
    authentication.setRefreshCookie(fakeAuthTokens("editor").refresh as Token);

    expect(user.isLocalSessionValid()).toBe(true);
  });
});
