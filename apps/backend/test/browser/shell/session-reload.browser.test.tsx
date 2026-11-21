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
import { describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { authentication } from "~/services";
import { userLogout } from "~/redux/slices/user";
import { useSessionMode } from "../../support/session";
import { userHandlers } from "../../support/data";

describe("Session page load before the login was saved", () => {
  const session = useSessionMode({ fallback: userHandlers({ role: "administrator" }) });

  it("[BUG] KB-12302 a reload of a valid session before the store saved the login stays on the same screen", async () => {
    await session.loginAs("administrator");
    // the answer of authRefresh is held until the screen is on show (while refreshing, the private screen renders)
    let screenShown!: () => void;
    const held = new Promise<void>((resolve) => (screenShown = resolve));
    const answer = userHandlers({ role: "administrator" }).authRefresh as (v: Record<string, unknown>) => unknown;
    session.setHandlers({ authRefresh: async (v: Record<string, unknown>) => (await held, answer(v)) } as never);
    // the page start: tokens are gone with the old page, the refresh cookie is valid, the saved store holds no login
    authentication.removeAuthToken();
    session.store.dispatch(userLogout());
    expect(session.store.getState().user.authenticated).toBe(false);
    expect(authentication.getRefreshCookie()).toBeTruthy();

    const r = session.render({ route: "/users", gate: true });
    const visited: string[] = [r.history.location.pathname];
    (r.history as unknown as { listen(fn: (l: { pathname: string }) => void): void }).listen((l) => visited.push(l.pathname));

    await expect.poll(() => session.callsOf("authRefresh").length).toBe(1);
    expect(session.store.getState().user.refreshing).toBe(true);
    await expect.element(page.getByRole("button", { name: "User Profile" })).toBeVisible();
    screenShown();
    await expect.poll(() => session.store.getState().user.authenticated).toBe(true);

    expect(visited).toEqual(["/users"]);
    expect(r.history.location.pathname).toBe("/users");
  });
});
