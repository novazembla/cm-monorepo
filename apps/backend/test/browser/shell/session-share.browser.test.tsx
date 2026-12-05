/**
 * Open tabs of the admin share one session: a tab that gets tokens sends them to the other tabs over a
 * BroadcastChannel, and refreshes of several tabs take turns under a Web Lock. The test plays "another tab" with its
 * own channel object (an object never receives its own posts, so the app's posts reach the test and the test's reach
 * the app) and with a lock it holds itself (`navigator.locks.query()` shows held and pending requests).
 *
 * Targets:
 * - apps/backend/src/services/sessionShare.ts (publish, the receiver, withRefreshLock, waitForShared)
 * - apps/backend/src/services/apollo.ts › refreshSession (the lock, the shared token, the marker cookie)
 * - apps/backend/src/hooks/useAuthTabWideLogInOutReload.ts (where an adopted session leads, the storage fallback)
 * - apps/backend/src/hooks/mutations/{useAuthLoginMutation,useUserSignupMutation}.ts (publish after a login)
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { gql } from "@apollo/client";
import { authentication, user } from "~/services";
import { Signup } from "~/pages/Signup/Signup";
import { Header } from "~/components/app/Header";
import { unauthenticated, useSessionMode } from "../../support/session";
import { userHandlers, userListItem } from "../../support/data";
import { eventListHandlers } from "../events/fixtures";
import {
  fakeAuthTokens,
  fakeTokenPayload,
  type FakeAuthTokens,
} from "../../support/tokens";
import { present } from "../../support/narrow";

const CHANNEL = "cm-admin-session";
const LOCK = "cm-admin-session-refresh";

type Reason = "login" | "refresh";
const message = (tokens: FakeAuthTokens, reason: Reason = "login") => ({
  kind: "cm-session",
  v: 1,
  reason,
  access: tokens.access,
  preview: tokens.preview,
});

/** Tokens that expire after the ones `loginAs` stores (30 minutes), so that they count as newer. */
const NEWER = 40 * 60_000;

const PROBE = gql`
  query firstProbe {
    firstProbe
  }
`;

/** Another tab: posts messages and records what the app posts. */
const anotherTab = () => {
  const channel = new BroadcastChannel(CHANNEL);
  const received: {
    reason: string;
    access: { token: string };
    preview: unknown;
  }[] = [];
  channel.onmessage = (event) => received.push(event.data);
  return {
    post: (data: unknown) => channel.postMessage(data),
    received,
    close: () => channel.close(),
  };
};

const lockCounts = async () => {
  const { held = [], pending = [] } = await navigator.locks.query();
  return {
    held: held.filter((l) => l.name === LOCK).length,
    pending: pending.filter((l) => l.name === LOCK).length,
  };
};

/** Holds the refresh lock like another tab that is refreshing; returns what releases it. */
const holdLock = async () => {
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  void navigator.locks.request(LOCK, () => held);
  await expect.poll(async () => (await lockCounts()).held).toBe(1);
  return release;
};

const byId = (id: string) =>
  page.elementLocator(present(document.getElementById(id), `#${id}`));

const watch = (r: { history: { location: { pathname: string } } }) => {
  const visited: string[] = [r.history.location.pathname];
  (
    r.history as unknown as {
      listen(fn: (l: { pathname: string }) => void): void;
    }
  ).listen((l) => visited.push(l.pathname));
  return visited;
};

const FALLBACK = {
  ...eventListHandlers(),
  ...userHandlers({
    role: "administrator",
    list: [userListItem({ id: 7, email: "seven@test.local" })],
  }),
};

describe("the browser iframe offers the APIs the tabs share the session with", () => {
  it("has Web Locks and BroadcastChannel", () => {
    expect("locks" in navigator).toBe(true);
    expect(typeof BroadcastChannel).toBe("function");
  });
});

for (const strict of [false, true]) {
  describe(
    strict
      ? "tabs share the session, under StrictMode"
      : "tabs share the session",
    () => {
      const session = useSessionMode({ fallback: FALLBACK });
      let tab: ReturnType<typeof anotherTab> | null = null;
      let release: (() => void) | null = null;
      afterEach(() => {
        release?.();
        release = null;
        tab?.close();
        tab = null;
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
      });
      const open = () => (tab = anotherTab());

      for (const [role, landing] of [
        ["administrator", "/events"],
        ["user", "/profile"],
      ] as const) {
        it(`a login message of another tab logs a tab on /login in and leads it to the page of the role: ${role}`, async () => {
          session.setFallback(userHandlers({ role }));
          const r = session.render({ route: "/login", strict });
          await expect
            .element(page.getByRole("heading", { name: "Login" }))
            .toBeVisible();
          const tokens = fakeAuthTokens(role);
          // the refresh cookie is the same for all tabs: the other tab has set it
          authentication.setRefreshCookie({ token: "", ...tokens.refresh }); // the marker cookie keeps only the expiry

          open().post(message(tokens));

          await expect.poll(() => r.history.location.pathname).toBe(landing);
          expect(authentication.getAuthToken()?.token).toBe(
            tokens.access.token
          );
          expect(session.store.getState().user.authenticated).toBe(true);
          expect(session.callsOf("authRefresh")).toHaveLength(0);
        });
      }

      it("a logged-out tab on /email-confirmation takes the session over and stays on its page", async () => {
        const r = session.render({ route: "/email-confirmation", strict });
        await expect
          .element(page.getByRole("status"))
          .toHaveTextContent("Navigated to /email-confirmation");
        const tokens = fakeAuthTokens("administrator");
        authentication.setRefreshCookie({ token: "", ...tokens.refresh }); // the marker cookie keeps only the expiry

        open().post(message(tokens));

        await expect
          .poll(() => session.store.getState().user.authenticated)
          .toBe(true);
        // the navigation of an adopted session would be on its way by the time this answer is back
        await session.client
          .query<unknown>({ query: PROBE })
          .catch(() => undefined);
        expect(authentication.getAuthToken()?.token).toBe(tokens.access.token);
        expect(r.history.location.pathname).toBe("/email-confirmation");
      });

      it("a refresh message of another tab leaves a logged-out tab logged out", async () => {
        const r = session.render({ route: "/login", strict });
        await expect
          .element(page.getByRole("heading", { name: "Login" }))
          .toBeVisible();
        const login = vi.spyOn(user, "login");
        const sentinel = fakeAuthTokens("administrator");
        authentication.setRefreshCookie({ token: "", ...sentinel.refresh }); // the marker cookie keeps only the expiry

        open().post(message(fakeAuthTokens("administrator"), "refresh"));
        // messages arrive in the order they were posted: once the sentinel is taken over, the first one has been seen
        tab?.post(message(sentinel));

        await expect.poll(() => r.history.location.pathname).toBe("/events");
        expect(login).toHaveBeenCalledTimes(1);
        expect(authentication.getAuthToken()?.token).toBe(
          sentinel.access.token
        );
      });

      it("a logged-in tab takes over the tokens of a refresh of the same user and stays where it is", async () => {
        await session.loginAs("administrator");
        const r = session.render({ route: "/users", strict });
        await expect.element(page.getByText("seven@test.local")).toBeVisible();
        const visited = watch(r);
        const fresh = fakeAuthTokens("administrator", {
          accessExpiresInMs: NEWER,
        });

        open().post(message(fresh, "refresh"));

        await expect
          .poll(() => authentication.getAuthToken()?.token)
          .toBe(fresh.access.token);
        await session.client
          .query<unknown>({ query: PROBE })
          .catch(() => undefined);
        expect(session.lastCall("firstProbe")?.authorization).toBe(
          `Bearer ${fresh.access.token}`
        );
        expect(visited).toEqual(["/users"]);
        expect(session.callsOf("authRefresh")).toHaveLength(0);
      });

      for (const [other, landing] of [
        ["editor", "/events"],
        ["user", "/profile"],
      ] as const) {
        it(`a logged-in tab follows the login of another user to the page of the new role: ${other}`, async () => {
          await session.loginAs("administrator");
          const r = session.render({ route: "/users", strict });
          await expect
            .element(page.getByText("seven@test.local"))
            .toBeVisible();
          // the screens of the new user's start page
          session.setFallback(userHandlers({ role: other }));
          const visited = watch(r);
          const tokens = fakeAuthTokens(other, { accessExpiresInMs: NEWER });

          open().post(message(tokens));

          await expect.poll(() => r.history.location.pathname).toBe(landing);
          expect(visited).toEqual(["/users", landing]);
          expect(authentication.getAuthToken()?.token).toBe(
            tokens.access.token
          );
          expect(session.store.getState().user.appUserData?.id).toBe(
            fakeTokenPayload(tokens.access.token).user.id
          );
        });
      }

      it("messages that are not ours, expired, or older than the token in use are ignored", async () => {
        await session.loginAs("administrator");
        const r = session.render({ route: "/users", strict });
        await expect.element(page.getByText("seven@test.local")).toBeVisible();
        const login = vi.spyOn(user, "login");
        const ignored = [
          {
            ...message(
              fakeAuthTokens("administrator", { accessExpiresInMs: NEWER })
            ),
            kind: "something-else",
          },
          {
            ...message(
              fakeAuthTokens("administrator", { accessExpiresInMs: NEWER })
            ),
            v: 2,
          },
          {
            ...message(
              fakeAuthTokens("administrator", { accessExpiresInMs: NEWER })
            ),
            reason: "other",
          },
          {
            ...message(
              fakeAuthTokens("administrator", { accessExpiresInMs: NEWER })
            ),
            access: {
              token: "not-a-jwt",
              expires: new Date(Date.now() + NEWER).toISOString(),
            },
          },
          message(fakeAuthTokens("administrator", { expired: true })),
          // older than the token in use
          message(
            fakeAuthTokens("administrator", { accessExpiresInMs: 10 * 60_000 })
          ),
          "text",
          null,
        ];
        const newest = fakeAuthTokens("administrator", {
          accessExpiresInMs: 50 * 60_000,
        });

        open();
        for (const data of ignored) tab?.post(data);
        tab?.post(message(newest, "refresh"));

        await expect
          .poll(() => authentication.getAuthToken()?.token)
          .toBe(newest.access.token);
        expect(login).toHaveBeenCalledTimes(1);
        expect(r.history.location.pathname).toBe("/users");
      });

      it("a login of the tab itself is sent to the other tabs", async () => {
        session.setFallback({
          ...userHandlers({ role: "editor" }),
          ...eventListHandlers(),
        });
        const r = session.render({ route: "/login", strict });
        open();

        await userEvent.type(
          page.getByRole("textbox", { name: "Email Address" }),
          "someone@test.local"
        );
        await userEvent.type(byId("password"), "a-password");
        await page.getByRole("button", { name: "Login", exact: true }).click();

        await expect.poll(() => r.history.location.pathname).toBe("/events");
        await expect.poll(() => tab?.received.length).toBe(1);
        expect(tab?.received[0].reason).toBe("login");
        expect(tab?.received[0].access.token).toBe(
          authentication.getAuthToken()?.token
        );
        expect(tab?.received[0].preview).toEqual(
          authentication.getPreviewToken()
        );
      });

      it("a refresh of the tab itself is sent to the other tabs", async () => {
        session.setHandlers({ users: [unauthenticated({ users: null })] });
        await session.loginAs("administrator");
        session.render({ route: "/users", strict });
        open();

        await expect.element(page.getByText("seven@test.local")).toBeVisible();

        await expect.poll(() => tab?.received.length).toBe(1);
        expect(tab?.received[0].reason).toBe("refresh");
        expect(tab?.received[0].access.token).toBe(
          authentication.getAuthToken()?.token
        );
      });

      it("a signup of the tab itself is sent to the other tabs, without a preview token", async () => {
        session.setFallback({
          ...userHandlers({ role: "user" }),
          ...eventListHandlers(),
        });
        session.render({ ui: <Signup />, strict });
        open();
        await expect.element(byId("confirmPassword")).toBeVisible();
        await userEvent.type(byId("firstName"), "Erika");
        await userEvent.type(byId("lastName"), "Muster");
        await userEvent.type(byId("email"), "erika@test.local");
        await userEvent.type(byId("password"), "a-long-enough-password");
        await userEvent.type(byId("confirmPassword"), "a-long-enough-password");
        await page.getByText("I do accept the terms and conditions").click();

        await page
          .elementLocator(
            present(
              document.querySelector('form button[type="submit"]'),
              "submit"
            )
          )
          .click();

        await expect.poll(() => tab?.received.length).toBe(1);
        expect(tab?.received[0].reason).toBe("login");
        expect(tab?.received[0].preview).toBeNull();
      });

      describe("a refresh waits for the lock of the other tabs", () => {
        it("a refresh that is answered by tokens another tab shared while it waited sends no authRefresh", async () => {
          session.setHandlers({ users: [unauthenticated({ users: null })] });
          const first = await session.loginAs("administrator");
          const logout = vi.spyOn(user, "logout");
          release = await holdLock();
          session.render({ route: "/users", strict });

          await expect.poll(async () => (await lockCounts()).pending).toBe(1);
          expect(session.callsOf("authRefresh")).toHaveLength(0);
          const fresh = fakeAuthTokens("administrator", {
            accessExpiresInMs: NEWER,
          });
          open().post(message(fresh, "refresh"));
          await expect
            .poll(() => authentication.getAuthToken()?.token)
            .toBe(fresh.access.token);
          release();
          release = null;

          await expect
            .element(page.getByText("seven@test.local"))
            .toBeVisible();
          const users = session.callsOf("users");
          expect(users).toHaveLength(2);
          expect(users[0].authorization).toBe(`Bearer ${first.access.token}`);
          expect(users[1].authorization).toBe(`Bearer ${fresh.access.token}`);
          expect(session.callsOf("authRefresh")).toHaveLength(0);
          expect(logout).not.toHaveBeenCalled();
        });

        it("a refresh that got no shared token sends its authRefresh only after the lock is free", async () => {
          session.setHandlers({ users: [unauthenticated({ users: null })] });
          await session.loginAs("administrator");
          release = await holdLock();
          session.render({ route: "/users", strict });

          await expect.poll(async () => (await lockCounts()).pending).toBe(1);
          expect(session.callsOf("authRefresh")).toHaveLength(0);
          release();
          release = null;

          await expect
            .element(page.getByText("seven@test.local"))
            .toBeVisible();
          expect(session.callsOf("authRefresh")).toHaveLength(1);
          expect(session.callsOf("users")).toHaveLength(2);
        });

        it("a page load that waits for the lock ends with the tokens another tab shared, on the same screen, without Access denied", async () => {
          const fresh = fakeAuthTokens("administrator", {
            accessExpiresInMs: NEWER,
          });
          await session.loginAs("administrator");
          authentication.removeAuthToken();
          session.store.dispatch(
            (await import("~/redux/slices/user")).userLogout()
          );
          authentication.setRefreshCookie({ token: "", ...fresh.refresh }); // the marker cookie keeps only the expiry
          release = await holdLock();
          const r = session.render({ route: "/users", gate: true, strict });
          const visited = watch(r);

          await expect.poll(async () => (await lockCounts()).pending).toBe(1);
          expect(session.store.getState().user.refreshing).toBe(true);
          open().post(message(fresh, "refresh"));
          await expect
            .element(page.getByText("seven@test.local"))
            .toBeVisible();
          release();
          release = null;

          expect(
            page.getByRole("heading", { name: "Access denied" }).elements()
          ).toHaveLength(0);
          expect(visited).toEqual(["/users"]);
          expect(session.callsOf("authRefresh")).toHaveLength(0);
        });

        it("a refresh whose tokens were shared after the lock came free uses them (the cookie changed meanwhile)", async () => {
          session.setHandlers({ users: [unauthenticated({ users: null })] });
          await session.loginAs("administrator");
          release = await holdLock();
          session.render({ route: "/users", strict });
          await expect.poll(async () => (await lockCounts()).pending).toBe(1);
          // the other tab has refreshed: the shared marker cookie moves on
          const fresh = fakeAuthTokens("administrator", {
            accessExpiresInMs: NEWER,
          });
          authentication.setRefreshCookie({ token: "", ...fresh.refresh }); // the marker cookie keeps only the expiry

          release();
          release = null;
          open().post(message(fresh, "refresh"));

          await expect
            .element(page.getByText("seven@test.local"))
            .toBeVisible();
          expect(session.callsOf("authRefresh")).toHaveLength(0);
          expect(session.callsOf("users")[1].authorization).toBe(
            `Bearer ${fresh.access.token}`
          );
        });

        it("a refresh whose session was ended in another tab sends nothing and logs out once", async () => {
          session.setHandlers({ users: [unauthenticated({ users: null })] });
          await session.loginAs("administrator");
          const logout = vi.spyOn(user, "logout");
          release = await holdLock();
          const r = session.render({ route: "/users", strict });
          await expect.poll(async () => (await lockCounts()).pending).toBe(1);
          // the other tab logged out: it removed the marker cookie
          authentication.removeRefreshCookie();
          release();
          release = null;

          await expect.poll(() => r.history.location.pathname).toBe("/login");
          expect(session.callsOf("authRefresh")).toHaveLength(0);
          expect(logout).toHaveBeenCalledTimes(1);
        });
      });

      describe("the lock of the tab itself", () => {
        const logoutFromHeader = async () => {
          await page
            .getByRole("button", { name: "Administrator Test", exact: true })
            .click();
          await page.getByRole("menuitem", { name: "Logout" }).click();
        };

        it("a logout during the refresh of the tab itself waits for it, and the tab stays logged out", async () => {
          let releaseRefresh!: () => void;
          const answerHeld = new Promise<void>(
            (resolve) => (releaseRefresh = resolve)
          );
          const answer = userHandlers({ role: "administrator" })
            .authRefresh as (v: Record<string, unknown>) => unknown;
          session.setHandlers({
            firstProbe: [
              unauthenticated({ firstProbe: null }),
              { data: { firstProbe: "ok" } },
            ],
            authRefresh: (async (v: Record<string, unknown>) => {
              await answerHeld;
              return answer(v);
            }) as never,
          });
          await session.loginAs("administrator");
          const r = session.render({ ui: <Header />, strict });
          open();
          const query = session.client
            .query<unknown>({ query: PROBE })
            .catch(() => undefined);
          await expect
            .poll(() => session.callsOf("authRefresh").length)
            .toBe(1);

          await logoutFromHeader();
          // the logout queues behind the refresh of its own tab
          await expect.poll(async () => (await lockCounts()).pending).toBe(1);
          expect(session.callsOf("authLogout")).toHaveLength(0);
          releaseRefresh();

          await expect.poll(() => r.history.location.pathname).toBe("/login");
          await query;
          expect(session.callsOf("authLogout")).toHaveLength(1);
          expect(session.store.getState().user.authenticated).toBe(false);
          expect(authentication.getAuthToken()).toBeNull();
          // the refresh finished and posted before the logout was sent: nothing is posted after the logout
          expect(tab?.received.map((m) => m.reason)).toEqual(["refresh"]);
        });

        it("a logout that is answered 'maybe refresh' while its own tab's refresh waits behind it ends, and sends one refresh", async () => {
          session.setHandlers({
            authLogout: [unauthenticated({ authLogout: null })],
            firstProbe: [
              unauthenticated({ firstProbe: null }),
              { data: { firstProbe: "ok" } },
            ],
          });
          await session.loginAs("administrator");
          const r = session.render({ ui: <Header />, strict });
          release = await holdLock();

          await logoutFromHeader();
          await expect.poll(async () => (await lockCounts()).pending).toBe(1);
          // the refresh of the tab queues behind the logout
          const query = session.client
            .query<unknown>({ query: PROBE })
            .catch(() => undefined);
          await expect.poll(async () => (await lockCounts()).pending).toBe(2);
          release();
          release = null;

          await expect.poll(() => r.history.location.pathname).toBe("/login");
          await expect
            .poll(
              async () =>
                (await lockCounts()).held + (await lockCounts()).pending
            )
            .toBe(0);
          await query;
          expect(session.callsOf("authLogout")).toHaveLength(2);
          expect(session.callsOf("authRefresh")).toHaveLength(1);
          expect(session.store.getState().user.authenticated).toBe(false);
        });
      });

      it("a login waits for the lock at most 30 seconds, then goes ahead without it", async () => {
        session.setFallback({
          ...userHandlers({ role: "editor" }),
          ...eventListHandlers(),
        });
        const r = session.render({ route: "/login", strict });
        release = await holdLock();
        await userEvent.type(
          page.getByRole("textbox", { name: "Email Address" }),
          "someone@test.local"
        );
        await userEvent.type(byId("password"), "a-password");
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
        try {
          await page
            .getByRole("button", { name: "Login", exact: true })
            .click();
          await expect.poll(async () => (await lockCounts()).pending).toBe(1);
          expect(session.callsOf("authLogin")).toHaveLength(0);

          vi.advanceTimersByTime(30_000);
        } finally {
          vi.useRealTimers();
        }

        await expect.poll(() => r.history.location.pathname).toBe("/events");
        expect(session.callsOf("authLogin")).toHaveLength(1);
      });

      describe("without the browser APIs", () => {
        it("without Web Locks a refresh is sent at once", async () => {
          session.setHandlers({ users: [unauthenticated({ users: null })] });
          await session.loginAs("administrator");
          release = await holdLock();
          vi.spyOn(navigator, "locks", "get").mockReturnValue(
            undefined as never
          );
          session.render({ route: "/users", strict });

          await expect
            .element(page.getByText("seven@test.local"))
            .toBeVisible();
          expect(session.callsOf("authRefresh")).toHaveLength(1);
        });

        it("without BroadcastChannel a storage event 'logged-in' sends a tab with a user to the page of its role", async () => {
          await session.loginAs("administrator");
          const r = session.render({ route: "/users", strict });
          await expect
            .element(page.getByText("seven@test.local"))
            .toBeVisible();
          vi.stubGlobal("BroadcastChannel", undefined);

          window.dispatchEvent(
            new StorageEvent("storage", {
              key: "loginStatus",
              newValue: "logged-in",
            })
          );

          await expect.poll(() => r.history.location.pathname).toBe("/events");
        });

        it("with BroadcastChannel a storage event 'logged-in' does not navigate (the tokens arrive as a message)", async () => {
          await session.loginAs("administrator");
          const r = session.render({ route: "/users", strict });
          await expect
            .element(page.getByText("seven@test.local"))
            .toBeVisible();
          const visited = watch(r);

          window.dispatchEvent(
            new StorageEvent("storage", {
              key: "loginStatus",
              newValue: "logged-in",
            })
          );
          // messages and tasks queued before this one have run once the probe answers
          await session.client
            .query<unknown>({ query: PROBE })
            .catch(() => undefined);

          expect(visited).toEqual(["/users"]);
        });
      });
    }
  );
}
