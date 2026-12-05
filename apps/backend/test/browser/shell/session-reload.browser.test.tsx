/**
 * A page load of a valid session whose login the store had not saved yet (a reload within the store's save delay):
 * the user slice starts logged out, the refresh cookie is valid, so the gate refreshes the token and the screen must
 * stay where it is while the refresh runs and after it answered.
 *
 * Targets:
 * - apps/backend/src/services/user.ts › login, refreshToken
 * - apps/backend/src/components/app/AuthenticationSessionActiveGate.tsx › AuthenticationSessionActiveGate
 * - apps/backend/src/hooks/useAuthentication.ts › useAuthentication (isLoggedIn)
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { authentication, user } from "~/services";
import { userLogout } from "~/redux/slices/user";
import { httpAnswer, useSessionMode } from "../../support/session";
import { userHandlers } from "../../support/data";

describe("Session page load before the login was saved", () => {
  const session = useSessionMode({
    fallback: userHandlers({ role: "administrator" }),
  });

  it("a reload of a valid session before the store saved the login stays on the same screen", async () => {
    await session.loginAs("administrator");
    // the answer of authRefresh is held until the screen is on show (while refreshing, the private screen renders)
    let screenShown!: () => void;
    const held = new Promise<void>((resolve) => (screenShown = resolve));
    const answer = userHandlers({ role: "administrator" }).authRefresh as (
      v: Record<string, unknown>
    ) => unknown;
    session.setHandlers({
      authRefresh: async (v: Record<string, unknown>) => {
        await held;
        return answer(v);
      },
    } as never);
    // the page start: tokens are gone with the old page, the refresh cookie is valid, the saved store holds no login
    authentication.removeAuthToken();
    session.store.dispatch(userLogout());
    expect(session.store.getState().user.authenticated).toBe(false);
    expect(authentication.getRefreshCookie()).toBeTruthy();

    const r = session.render({ route: "/users", gate: true });
    const visited: string[] = [r.history.location.pathname];
    (
      r.history as unknown as {
        listen(fn: (l: { pathname: string }) => void): void;
      }
    ).listen((l) => visited.push(l.pathname));

    await expect.poll(() => session.callsOf("authRefresh").length).toBe(1);
    expect(session.store.getState().user.refreshing).toBe(true);
    await expect
      .element(page.getByRole("button", { name: "User Profile" }))
      .toBeVisible();
    screenShown();
    await expect
      .poll(() => session.store.getState().user.authenticated)
      .toBe(true);

    expect(visited).toEqual(["/users"]);
    expect(r.history.location.pathname).toBe("/users");
  });
});

/** The API's answer to a refresh whose token row is gone or whose user is banned (measured against the real server). */
const REFRESH_REFUSED = {
  errors: [
    {
      message: "[auth.authRefresh] Please authenticate (2)",
      extensions: { code: "FORBIDDEN" },
    },
  ],
  data: null,
};

/** How the refresh of the page load ends without a new session. */
const REFRESH_FAILURES: Record<string, () => unknown> = {
  "a GraphQL error": () => REFRESH_REFUSED,
  "HTTP 401": () => httpAnswer(401),
  "HTTP 500": () => httpAnswer(500),
  "a network error": () => {
    throw new TypeError("Failed to fetch");
  },
};

/** Sends of the refresh until it gives up: a network error is sent again (3 sends in all), every other failure once. */
const REFRESH_SENDS: Record<string, number> = { "a network error": 3 };

type Role = "administrator" | "user";

for (const strict of [false, true]) {
  describe(
    strict
      ? "Session page load: what the screen shows while the refresh runs, under StrictMode"
      : "Session page load: what the screen shows while the refresh runs",
    () => {
      const session = useSessionMode({
        fallback: userHandlers({ role: "administrator" }),
      });

      /**
       * The page start of a valid session: tokens gone, the refresh cookie valid, the saved store without a login.
       * The answer of authRefresh is held until `release()`; `settle` decides how it ends.
       */
      const releases: (() => void)[] = [];
      let refused = false;
      // a held answer left open by a failed test would keep the shared refresh of the next tests pending; it is
      // released with a refusal, so that its late answer ends in a logout and never logs the user back in
      afterEach(() => {
        refused = true;
        releases.splice(0).forEach((release) => {
          release();
        });
      });

      beforeEach(() => {
        refused = false;
      });

      const pageStart = async (role: Role, settle?: () => unknown) => {
        await session.loginAs(role);
        let release: () => void = () => undefined;
        const held = new Promise<void>((resolve) => (release = resolve));
        releases.push(release);
        const answer = userHandlers({ role }).authRefresh as (
          v: Record<string, unknown>
        ) => unknown;
        session.setHandlers({
          ...userHandlers({ role }),
          authRefresh: async (v: Record<string, unknown>) => {
            await held;
            return refused ? REFRESH_REFUSED : settle ? settle() : answer(v);
          },
        } as never);
        authentication.removeAuthToken();
        session.store.dispatch(userLogout());
        expect(authentication.getRefreshCookie()).toBeTruthy();
        return release;
      };

      const watch = (r: { history: { location: { pathname: string } } }) => {
        const visited: string[] = [r.history.location.pathname];
        (
          r.history as unknown as {
            listen(fn: (l: { pathname: string }) => void): void;
          }
        ).listen((l) => visited.push(l.pathname));
        return visited;
      };

      it("a reload of a valid session before the store saved the login stays on the same screen and sends one authRefresh", async () => {
        const release = await pageStart("administrator");
        const r = session.render({ route: "/users", gate: true, strict });
        const visited = watch(r);

        await expect.poll(() => session.callsOf("authRefresh").length).toBe(1);
        expect(session.store.getState().user.refreshing).toBe(true);
        await expect
          .element(page.getByRole("button", { name: "User Profile" }))
          .toBeVisible();
        release();
        await expect
          .poll(() => session.store.getState().user.authenticated)
          .toBe(true);

        expect(visited).toEqual(["/users"]);
        await expect.element(page.getByText("editor@test.local")).toBeVisible();
        expect(session.callsOf("authRefresh")).toHaveLength(1);
      });

      it("while the refresh of the reload runs, the screen shows no Access denied", async () => {
        const release = await pageStart("administrator");
        const r = session.render({ route: "/users", gate: true, strict });

        await expect.poll(() => session.callsOf("authRefresh").length).toBe(1);
        await expect
          .element(page.getByRole("button", { name: "User Profile" }))
          .toBeVisible();
        expect(
          page.getByRole("heading", { name: "Access denied" }).elements()
        ).toHaveLength(0);
        release();
        await expect.element(page.getByText("editor@test.local")).toBeVisible();
        expect(r.history.location.pathname).toBe("/users");
      });

      it("a route rendered while a refresh runs and no user is known yet shows no Access denied", async () => {
        const release = await pageStart("administrator");
        // the refresh is already running when the first route renders (no gate: only the route guard decides)
        await user.refreshToken();
        await expect.poll(() => session.callsOf("authRefresh").length).toBe(1);
        const r = session.render({ route: "/users", strict });

        await expect
          .element(page.getByRole("button", { name: "User Profile" }))
          .toBeVisible();
        expect(
          page.getByRole("heading", { name: "Access denied" }).elements()
        ).toHaveLength(0);
        release();
        await expect.element(page.getByText("editor@test.local")).toBeVisible();
        expect(r.history.location.pathname).toBe("/users");
      });

      it("a reload whose refresh is refused ends on /login and never shows /events", async () => {
        const release = await pageStart("administrator", () => REFRESH_REFUSED);
        const r = session.render({ route: "/users", gate: true, strict });
        const visited = watch(r);

        await expect.poll(() => session.callsOf("authRefresh").length).toBe(1);
        release();
        await expect.poll(() => r.history.location.pathname).toBe("/login");

        expect(
          (
            r.history.location as unknown as {
              state?: { from?: { pathname?: string } };
            }
          ).state?.from?.pathname
        ).toBe("/users");
        expect(visited).not.toContain("/events");
        expect(session.store.getState().user.authenticated).toBe(false);
      });

      for (const [how, settle] of Object.entries(REFRESH_FAILURES)) {
        it(`a reload whose refresh ends with ${how} lands on /login, not on an endless loading view`, async () => {
          const release = await pageStart("administrator", settle);
          const r = session.render({ route: "/users", gate: true, strict });

          await expect
            .poll(() => session.callsOf("authRefresh").length)
            .toBe(1);
          release();
          // a refresh that fails with a network error is sent again after a back-off of up to 3 s in all
          await expect
            .element(page.getByRole("heading", { name: "Login" }), {
              timeout: 10000,
            })
            .toBeVisible();

          expect(r.history.location.pathname).toBe("/login");
          expect(session.store.getState().user.refreshing).toBe(false);
          expect(session.callsOf("authRefresh")).toHaveLength(
            REFRESH_SENDS[how] ?? 1
          );
        });

        it(`a route waiting for a refresh that ends with ${how} lands on /login, not on an endless loading view`, async () => {
          const release = await pageStart("administrator", settle);
          await user.refreshToken();
          await expect
            .poll(() => session.callsOf("authRefresh").length)
            .toBe(1);
          const r = session.render({ route: "/users", strict });

          release();
          // a refresh that fails with a network error is sent again after a back-off of up to 3 s in all
          await expect
            .element(page.getByRole("heading", { name: "Login" }), {
              timeout: 10000,
            })
            .toBeVisible();

          expect(r.history.location.pathname).toBe("/login");
          expect(session.store.getState().user.refreshing).toBe(false);
        });
      }

      it("a reload on / of a role-user session before the store saved the login lands on /profile, never on /events", async () => {
        const release = await pageStart("user");
        const r = session.render({ route: "/", gate: true, strict });
        const visited = watch(r);

        await expect.poll(() => session.callsOf("authRefresh").length).toBe(1);
        release();
        await expect
          .poll(() => session.store.getState().user.authenticated)
          .toBe(true);
        await expect.poll(() => r.history.location.pathname).toBe("/profile");

        expect(visited).not.toContain("/events");
      });
    }
  );
}
