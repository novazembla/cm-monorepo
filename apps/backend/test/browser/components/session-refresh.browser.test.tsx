/**
 * services/user.ts › refreshToken with an answer it cannot use (session mode: real store, real
 * client, stubbed fetch). The service accepts a refresh only when the answer carries the access,
 * the preview and the refresh token and both tokens can be decoded; otherwise it logs out.
 *
 * Already pinned by `shell/session-user.browser.test.tsx` (U-UI37): refreshToken without the
 * cookie, and a successful refresh; by `shell/session-apollo.browser.test.tsx` (U-UI32): a refresh
 * the API refuses (the Apollo link's path).
 */
import { describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { authentication, user } from "~/services";
import { useSessionMode } from "../../support/session";
import { fakeAuthTokens } from "../../support/tokens";
import { userHandlers, userListItem } from "../../support/data";

describe("services/user.ts refreshToken with an unusable answer", () => {
  const session = useSessionMode({
    fallback: userHandlers({
      list: [userListItem({ id: 7, email: "seven@test.local" })],
    }),
  });

  const expectLoggedOutOnLogin = async (
    r: ReturnType<typeof session.render>
  ) => {
    await expect.poll(() => r.history.location.pathname).toBe("/login");
    expect(session.callsOf("authRefresh")).toHaveLength(1);
    expect(session.store.getState().user.authenticated).toBe(false);
    expect(authentication.getAuthToken()).toBeNull();
    expect(authentication.getRefreshCookie()).toBeUndefined();
    expect(localStorage.getItem("loginStatus")).toBe("logged-out");
  };

  it("a refresh answered without the preview token logs out and lands on /login (AG-CM15)", async () => {
    const fresh = fakeAuthTokens("administrator");
    session.setHandlers({
      authRefresh: {
        data: {
          authRefresh: {
            tokens: { access: fresh.access, refresh: fresh.refresh },
          },
        },
      },
    });
    await session.loginAs("administrator");
    const r = session.render({ route: "/users" });
    await expect.element(page.getByText("seven@test.local")).toBeVisible();

    await user.refreshToken();

    await expectLoggedOutOnLogin(r);
  });

  it("a refresh answered with tokens that cannot be decoded logs out and lands on /login (AG-CM15)", async () => {
    const fresh = fakeAuthTokens("administrator");
    const unreadable = { token: "not-a-token", expires: fresh.access.expires };
    session.setHandlers({
      authRefresh: {
        data: {
          authRefresh: {
            tokens: {
              access: unreadable,
              preview: unreadable,
              refresh: fresh.refresh,
            },
          },
        },
      },
    });
    await session.loginAs("administrator");
    const r = session.render({ route: "/users" });
    await expect.element(page.getByText("seven@test.local")).toBeVisible();

    await user.refreshToken();

    await expectLoggedOutOnLogin(r);
  });
});
