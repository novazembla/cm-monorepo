/**
 * AuthenticationSessionActiveGate on mount (session mode with `gate: true`): without a local session it ends the
 * session and sends private paths to /login; with one it refreshes the token once.
 *
 * Targets:
 * - apps/backend/src/components/app/AuthenticationSessionActiveGate.tsx › AuthenticationSessionActiveGate
 * - apps/backend/src/services/user.ts › isLocalSessionValid, logout, refreshToken
 */
import { describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { authentication } from "~/services";
import { useSessionMode } from "../../support/session";
import { userHandlers } from "../../support/data";

describe("AuthenticationSessionActiveGate", () => {
  const session = useSessionMode({
    fallback: userHandlers({ role: "administrator" }),
  });

  /**
   * The state of a page load: the refresh cookie and the stored user are there, the tokens in memory are not.
   * The tests wait for a new token, not for "another value than the login's": an empty token is not the refresh's.
   */
  const pageLoadSession = async () => {
    const first = await session.loginAs("administrator");
    authentication.removeAuthToken();
    authentication.removePreviewToken();
    return first;
  };

  it("without a local session on a private path it logs out and goes to /login (U-UI36)", async () => {
    const r = session.render({ route: "/users", gate: true });

    await expect
      .element(page.getByRole("heading", { name: "Login" }))
      .toBeVisible();
    expect(r.history.location.pathname).toBe("/login");
    expect(localStorage.getItem("loginStatus")).toBe("logged-out");
    expect(session.store.getState().user.authenticated).toBe(false);
    expect(session.calls).toHaveLength(0);
  });

  it("without a local session on a public path it logs out but stays on the path (U-UI36)", async () => {
    const r = session.render({ route: "/forgot-password", gate: true });

    await expect
      .element(page.getByRole("heading", { name: "Forgot your password?" }))
      .toBeVisible();
    expect(r.history.location.pathname).toBe("/forgot-password");
    expect(localStorage.getItem("loginStatus")).toBe("logged-out");
    expect(session.calls).toHaveLength(0);
  });

  it("without a local session on /email-confirmation (public and private) it stays on the path (U-UI36)", async () => {
    const r = session.render({ route: "/email-confirmation", gate: true });

    await expect
      .poll(() => localStorage.getItem("loginStatus"))
      .toBe("logged-out");
    expect(r.history.location.pathname).toBe("/email-confirmation");
    expect(session.calls).toHaveLength(0);
  });

  it("with a valid local session it refreshes the token exactly once and keeps the path (U-UI36)", async () => {
    const first = await pageLoadSession();
    const r = session.render({ route: "/users", gate: true });

    await expect
      .poll(() => authentication.getAuthToken()?.token ?? first.access.token)
      .not.toBe(first.access.token);
    await expect.element(page.getByText("editor@test.local")).toBeVisible();
    expect(session.callsOf("authRefresh")).toHaveLength(1);
    expect(r.history.location.pathname).toBe("/users");
    expect(session.store.getState().user.authenticated).toBe(true);
  });

  describe("under StrictMode", () => {
    it("with a valid local session it refreshes the token exactly once and keeps the path (U-UI36)", async () => {
      const first = await pageLoadSession();
      const r = session.render({ route: "/users", gate: true, strict: true });

      await expect
        .poll(() => authentication.getAuthToken()?.token ?? first.access.token)
        .not.toBe(first.access.token);
      await expect.element(page.getByText("editor@test.local")).toBeVisible();
      expect(session.callsOf("authRefresh")).toHaveLength(1);
      expect(r.history.location.pathname).toBe("/users");
      expect(session.store.getState().user.authenticated).toBe(true);
    });
  });
});
