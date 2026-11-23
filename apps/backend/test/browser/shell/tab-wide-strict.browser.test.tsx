/**
 * The tab-wide login status listener under StrictMode (the dev server and e2e run the app inside it). The listener
 * attaches once per window (a module flag), so only a file of its own shows a strict first mount: the flag must
 * keep the double mount from attaching it twice, and one storage event must push /locations once.
 *
 * Targets:
 * - apps/backend/src/hooks/useAuthTabWideLogInOutReload.ts › useAuthTabWideLogInOutReload (storage listener, logged-in branch)
 * - apps/backend/src/components/app/LayoutLight.tsx › LayoutLight
 */
import { describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { renderAppRoutes } from "../../support/routes";
import { userHandlers } from "../../support/data";

const storageEvent = (key: string, newValue: string) => window.dispatchEvent(new StorageEvent("storage", { key, newValue }));

describe("tab-wide login status under StrictMode", () => {
  it("a loginStatus 'logged-in' storage event pushes /locations; other keys are ignored (U-UI28)", async () => {
    const r = renderAppRoutes({ route: "/forgot-password", user: null, strict: true });
    await expect.element(page.getByRole("heading", { name: "Forgot your password?" })).toBeVisible();

    // dispatchEvent runs the listener synchronously: nothing to wait for
    storageEvent("someOtherKey", "logged-in");
    expect(r.history.location.pathname).toBe("/forgot-password");

    storageEvent("loginStatus", "logged-in");

    await expect.poll(() => r.history.location.pathname).toBe("/locations");
    expect(r.history.entries.map((e) => e.pathname)).toEqual(["/forgot-password", "/locations"]);
  });

  it("a loginStatus 'logged-in' storage event pushes /profile once for a role user (U-UI28)", async () => {
    const r = renderAppRoutes({ route: "/profile", user: "user", handlers: userHandlers({ role: "user" }), strict: true });
    // another screen of the private layout, where the layout's listener is mounted
    r.history.push("/users");
    await expect.poll(() => r.history.location.pathname).toBe("/users");
    await expect.element(page.getByRole("heading", { name: "Access denied" })).toBeVisible();

    storageEvent("loginStatus", "logged-in");

    await expect.poll(() => r.history.location.pathname).toBe("/profile");
    expect(r.history.entries.map((e) => e.pathname)).toEqual(["/profile", "/users", "/profile"]);
  });
});
