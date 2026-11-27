/**
 * Users round smoke: session mode (support/session.tsx) – the app's real store and Apollo client with a stubbed
 * `window.fetch`. Shows the three mechanisms the session cases need: a login through the Login page, the token
 * refresh after an UNAUTHENTICATED answer, and the FORBIDDEN answer that keeps the session.
 *
 * Targets:
 * - apps/backend/src/hooks/mutations/useAuthLoginMutation.ts › useAuthLoginMutation
 * - apps/backend/src/services/apollo.ts › authLink, retryWithRefreshTokenLink, initializeClient
 * - apps/backend/src/services/user.ts › login, logout
 * - apps/backend/src/components/app/RouteHome.tsx › RouteHome
 */
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { PublishStatus } from "@culturemap/core";
import { authentication } from "~/services";
import {
  forbidden,
  unauthenticated,
  useSessionMode,
} from "../../support/session";
import { userHandlers, userListItem } from "../../support/data";
import { eventListHandlers } from "../events/fixtures";

const EVENT_ROW = {
  id: 1,
  ownerId: 2,
  title: { de: "Jazz night (de)", en: "Jazz night" },
  slug: { de: "jazz-night", en: "jazz-night-en" },
  status: PublishStatus.DRAFT,
  description: { de: "", en: "" },
  isFree: false,
  isImported: false,
  meta: {},
  updatedAt: "2030-01-01T10:00:00.000Z",
  dates: [],
};

describe("session mode", () => {
  const session = useSessionMode();

  it("a successful login through the Login page lands on the start route /events", async () => {
    session.setHandlers({
      ...eventListHandlers([EVENT_ROW]),
      ...userHandlers({ role: "editor" }),
    });
    const r = session.render({ route: "/login" });

    await userEvent.type(
      page.getByRole("textbox", { name: "Email Address" }),
      "editor@test.local"
    );
    await userEvent.type(
      page.elementLocator(document.getElementById("password") as HTMLElement),
      "a-password"
    );
    await page.getByRole("button", { name: "Login" }).click();

    await expect.poll(() => r.history.location.pathname).toBe("/events");
    await expect.element(page.getByText("Jazz night")).toBeVisible();
    expect(session.callsOf("authLogin")).toHaveLength(1);
    expect(session.lastCall("authLogin")?.variables).toEqual({
      scope: "backend",
      email: "editor@test.local",
      password: "a-password",
    });
    expect(session.store.getState().user).toMatchObject({
      authenticated: true,
      appUserData: { id: 2, role: "editor" },
    });
    expect(localStorage.getItem("loginStatus")).toBe("logged-in");
    expect(session.lastCall("events")?.authorization).toBe(
      `Bearer ${authentication.getAuthToken()?.token}`
    );
  });

  it("an UNAUTHENTICATED answer leads to exactly one authRefresh and the query is repeated with the new token", async () => {
    session.setFallback(
      userHandlers({
        list: [userListItem({ id: 7, email: "seven@test.local" })],
      })
    );
    session.setHandlers({ users: [unauthenticated({ users: null })] });
    const first = await session.loginAs("administrator");
    session.render({ route: "/users" });

    await expect.element(page.getByText("seven@test.local")).toBeVisible();
    expect(session.callsOf("authRefresh")).toHaveLength(1);
    const users = session.callsOf("users");
    expect(users).toHaveLength(2);
    expect(users[0].authorization).toBe(`Bearer ${first.access.token}`);
    const refreshed = authentication.getAuthToken()?.token;
    expect(refreshed).toBeDefined();
    expect(refreshed).not.toBe(first.access.token);
    expect(users[1].authorization).toBe(`Bearer ${refreshed}`);
    expect(session.store.getState().user.authenticated).toBe(true);
  });

  it("a FORBIDDEN Access Denied answer keeps the session and does not refresh", async () => {
    session.setFallback(userHandlers());
    session.setHandlers({ users: [forbidden({ users: null })] });
    await session.loginAs("administrator");
    const r = session.render({ route: "/users" });

    await expect
      .element(
        page.getByText(
          "Something went wrong and the needed information could not be loaded.",
          { exact: false }
        )
      )
      .toBeVisible();
    expect(session.callsOf("users")[0].n).toBe(1);
    expect(r.history.location.pathname).toBe("/users");
    expect(session.store.getState().user.authenticated).toBe(true);
    expect(authentication.getAuthToken()).not.toBeNull();
    expect(session.callsOf("authRefresh")).toHaveLength(0);
  });
});
