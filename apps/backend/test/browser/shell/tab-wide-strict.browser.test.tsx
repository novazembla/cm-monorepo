/**
 * The tab-wide login listener under StrictMode (the dev server and e2e run the app inside it). The listeners attach
 * once per window (a module flag), so only a file of its own shows a strict first mount: the flag must keep the double
 * mount from attaching them twice, and one message of another tab's login must push the page of the new role once.
 *
 * Targets:
 * - apps/backend/src/hooks/useAuthTabWideLogInOutReload.ts › useAuthTabWideLogInOutReload (storage listener, adopted session)
 * - apps/backend/src/components/app/LayoutLight.tsx › LayoutLight
 */
import { afterAll, describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { useSessionMode } from "../../support/session";
import { userHandlers, userListItem } from "../../support/data";
import { fakeAuthTokens } from "../../support/tokens";

const storageEvent = (key: string, newValue: string) =>
  window.dispatchEvent(new StorageEvent("storage", { key, newValue }));

describe("tab-wide login status under StrictMode", () => {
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

  it("a login of another user in another tab pushes /locations once; storage events of other keys are ignored (U-UI28)", async () => {
    await session.loginAs("administrator");
    const r = session.render({ route: "/users", strict: true });
    await expect.element(page.getByText("seven@test.local")).toBeVisible();

    // dispatchEvent runs the listener synchronously: nothing to wait for
    storageEvent("someOtherKey", "logged-in");
    expect(r.history.location.pathname).toBe("/users");

    login("editor");

    await expect.poll(() => r.history.location.pathname).toBe("/locations");
    expect(r.history.entries.map((e) => e.pathname)).toEqual([
      "/users",
      "/locations",
    ]);
  });

  it("a login of another user with the role user in another tab pushes /profile once (U-UI28)", async () => {
    await session.loginAs("user");
    const r = session.render({ route: "/profile", strict: true });
    // another screen of the private layout, where the layout's listener is mounted
    r.history.push("/users");
    await expect.poll(() => r.history.location.pathname).toBe("/users");
    await expect
      .element(page.getByRole("heading", { name: "Access denied" }))
      .toBeVisible();

    login("user", 4711);

    await expect.poll(() => r.history.location.pathname).toBe("/profile");
    expect(r.history.entries.map((e) => e.pathname)).toEqual([
      "/profile",
      "/users",
      "/profile",
    ]);
  });
});
