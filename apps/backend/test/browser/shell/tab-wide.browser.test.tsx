/**
 * Tab-wide login status: another tab's login reaches this tab as a message with the tokens (BroadcastChannel). A tab
 * that follows another user goes to that user's page (/locations, /profile for a role user); `loginStatus` events of
 * other keys are ignored. The "logged-out" branch reloads the document and a logged-out tab loads its start page
 * from a message: the reload cannot be stubbed in Chromium (e2e/tests/users/session.spec.ts covers both with real
 * tabs; session-share.browser.test.tsx has the cases of the messages). This file holds the only test of the
 * listener: the listener is attached once per window and navigates through the router of the layout that mounted it
 * last (each mounted layout refreshes its navigate function), so the test renders a layout and posts the message
 * while it is mounted.
 *
 * Targets:
 * - apps/backend/src/hooks/useAuthTabWideLogInOutReload.ts › useAuthTabWideLogInOutReload (storage listener, adopted session)
 * - apps/backend/src/hooks/useAuthTabWideLogInOutReload.ts › setTabWideAccessStatus
 * - apps/backend/src/components/app/LayoutLight.tsx › LayoutLight
 */
import { afterAll, describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { setTabWideAccessStatus } from "~/hooks/useAuthTabWideLogInOutReload";
import { useSessionMode } from "../../support/session";
import { userHandlers, userListItem } from "../../support/data";
import { fakeAuthTokens } from "../../support/tokens";

const storageEvent = (key: string, newValue: string) =>
  window.dispatchEvent(new StorageEvent("storage", { key, newValue }));

describe("tab-wide login status", () => {
  const session = useSessionMode({
    fallback: userHandlers({
      list: [userListItem({ id: 7, email: "seven@test.local" })],
    }),
  });
  const channel = new BroadcastChannel("cm-admin-session");
  afterAll(() => channel.close());

  const login = (role: "editor" | "user", id?: number) => {
    const { access, preview } = fakeAuthTokens(role, {
      accessExpiresInMs: 40 * 60_000,
      user: id ? { id } : undefined,
    });
    channel.postMessage({
      kind: "cm-session",
      v: 1,
      reason: "login",
      access,
      preview,
    });
  };

  it("a login of another user in another tab pushes /locations; storage events of other keys are ignored (U-UI28)", async () => {
    await session.loginAs("administrator");
    const r = session.render({ route: "/users" });
    await expect.element(page.getByText("seven@test.local")).toBeVisible();

    // dispatchEvent runs the listener synchronously: nothing to wait for
    storageEvent("someOtherKey", "logged-in");
    expect(r.history.location.pathname).toBe("/users");

    login("editor");

    await expect.poll(() => r.history.location.pathname).toBe("/locations");
  });

  it("a login of another user with the role user in another tab pushes /profile (U-UI28)", async () => {
    await session.loginAs("user");
    const r = session.render({ route: "/profile" });
    // another screen of the private layout, where the layout's listener is mounted
    r.history.push("/users");
    await expect.poll(() => r.history.location.pathname).toBe("/users");
    await expect
      .element(page.getByRole("heading", { name: "Access denied" }))
      .toBeVisible();

    login("user", 4711);

    await expect.poll(() => r.history.location.pathname).toBe("/profile");
  });

  it("setTabWideAccessStatus writes the status under the key loginStatus (U-UI28)", () => {
    setTabWideAccessStatus("logged-in");
    expect(localStorage.getItem("loginStatus")).toBe("logged-in");

    setTabWideAccessStatus("logged-out");
    expect(localStorage.getItem("loginStatus")).toBe("logged-out");
  });
});
