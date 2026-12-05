/**
 * Users round smoke: the router harness (support/routes.tsx) renders the app's real route table with the
 * test store, per role and logged out; plus the fake tokens, the user handlers and the store's
 * `emailVerified` option in use.
 *
 * Targets:
 * - apps/backend/src/components/app/RoutePrivate.tsx › RoutePrivate
 * - apps/backend/src/components/app/RouteHome.tsx › RouteHome
 * - apps/backend/src/config/routes.ts › privateRoutes, publicOnlyRoutes
 * - apps/backend/src/services/authentication.ts › getTokenPayload
 */
import { describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { authentication } from "~/services";
import { renderAppRoutes } from "../../support/routes";
import { fakeAuthTokens, fakeTokenPayload } from "../../support/tokens";
import { userHandlers, userListItem } from "../../support/data";
import { createTestStore } from "../../support/render";

describe("router harness", () => {
  it("logged out on /users the app redirects to /login", async () => {
    const r = renderAppRoutes({ route: "/users", user: null });

    await expect
      .element(page.getByRole("heading", { name: "Login" }))
      .toBeVisible();
    expect(r.history.location.pathname).toBe("/login");
    expect(
      (r.history.location as { state?: { from?: { pathname?: string } } }).state
        ?.from?.pathname
    ).toBe("/users");
  });

  it("an editor on /users sees Access denied", async () => {
    const r = renderAppRoutes({ route: "/users", user: "editor" });

    await expect
      .element(page.getByRole("heading", { name: "Access denied" }))
      .toBeVisible();
    expect(r.history.location.pathname).toBe("/users");
  });

  it("an administrator on /users sees the Users list from the user handlers", async () => {
    const r = renderAppRoutes({
      route: "/users",
      user: "administrator",
      handlers: userHandlers({
        list: [userListItem({ id: 7, email: "seven@test.local" })],
      }),
    });

    await expect.element(page.getByText("seven@test.local")).toBeVisible();
    expect(r.apollo.callsOf("users")).toHaveLength(1);
  });

  it("an unknown path shows the NotFound page", async () => {
    renderAppRoutes({ route: "/no-such-page", user: null });

    await expect
      .element(page.getByRole("heading", { name: "Not found" }))
      .toBeVisible();
    await expect
      .element(page.getByRole("heading", { name: "CultureMap", level: 1 }))
      .toBeVisible();
  });
});

describe("fake tokens and store options", () => {
  it("fake tokens decode through the app's getTokenPayload with the role's permissions", () => {
    const t = fakeAuthTokens("editor");
    const payload = authentication.getTokenPayload(t.access);
    const preview = authentication.getTokenPayload(t.preview);

    expect(payload?.user).toMatchObject({
      id: 2,
      firstName: "Editor",
      lastName: "Test",
      role: "editor",
      scope: "backend",
    });
    expect(payload?.user.permissions).toContain("locationReadOwn");
    expect(payload?.user.permissions).not.toContain("userRead");
    expect(preview?.user.roles).toEqual(["preview"]);
    expect(new Date(t.refresh.expires).getTime()).toBeGreaterThan(Date.now());
    expect(fakeAuthTokens("editor").access.token).not.toBe(t.access.token);
    expect(fakeTokenPayload(t.access.token).type).toBe("access");
  });

  it("expired fake tokens are refused by getTokenPayload", () => {
    expect(
      authentication.getTokenPayload(
        fakeAuthTokens("editor", { expired: true }).access
      )
    ).toBeNull();
  });

  it("createTestStore keeps its emailVerified default and takes the option", () => {
    const user = fakeTokenPayload(fakeAuthTokens("editor").access.token).user;
    expect(
      createTestStore({ user, modules: {}, settings: {} }).getState().user
        .emailVerified
    ).toBe("yes");
    expect(
      createTestStore({ user: null, modules: {}, settings: {} }).getState().user
        .emailVerified
    ).toBe("unknown");
    expect(
      createTestStore({
        user,
        modules: {},
        settings: {},
        emailVerified: "no",
      }).getState().user.emailVerified
    ).toBe("no");
  });
});
