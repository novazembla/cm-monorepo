/**
 * Tab-wide login status: a `storage` event for `loginStatus` with "logged-in" sends the page to /locations.
 * The "logged-out" branch reloads the document and cannot be stubbed in Chromium, so it is not dispatched here.
 * This file holds the only test of the listener: the listener is attached once per window and navigates through
 * the router of the layout that mounted it last (each mounted layout refreshes its navigate function), so the test
 * renders a layout and dispatches the event while it is mounted.
 *
 * Targets:
 * - apps/backend/src/hooks/useAuthTabWideLogInOutReload.ts › useAuthTabWideLogInOutReload (storage listener, logged-in branch)
 * - apps/backend/src/hooks/useAuthTabWideLogInOutReload.ts › setTabWideAccessStatus
 * - apps/backend/src/components/app/LayoutLight.tsx › LayoutLight
 */
import { describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { setTabWideAccessStatus } from "~/hooks/useAuthTabWideLogInOutReload";
import { renderAppRoutes } from "../../support/routes";
import { userHandlers } from "../../support/data";

const storageEvent = (key: string, newValue: string) => window.dispatchEvent(new StorageEvent("storage", { key, newValue }));

describe("tab-wide login status", () => {
  it("a loginStatus 'logged-in' storage event pushes /locations; other keys are ignored (U-UI28)", async () => {
    const r = renderAppRoutes({ route: "/forgot-password", user: null });
    await expect.element(page.getByRole("heading", { name: "Forgot your password?" })).toBeVisible();

    // dispatchEvent runs the listener synchronously: nothing to wait for
    storageEvent("someOtherKey", "logged-in");
    expect(r.history.location.pathname).toBe("/forgot-password");

    storageEvent("loginStatus", "logged-in");

    await expect.poll(() => r.history.location.pathname).toBe("/locations");
  });

  it("a loginStatus 'logged-in' storage event pushes /profile for a role user (U-UI28)", async () => {
    const r = renderAppRoutes({ route: "/profile", user: "user", handlers: userHandlers({ role: "user" }) });
    // another screen of the private layout, where the layout's listener is mounted
    r.history.push("/users");
    await expect.poll(() => r.history.location.pathname).toBe("/users");
    await expect.element(page.getByRole("heading", { name: "Access denied" })).toBeVisible();

    storageEvent("loginStatus", "logged-in");

    await expect.poll(() => r.history.location.pathname).toBe("/profile");
  });

  it("setTabWideAccessStatus writes the status under the key loginStatus (U-UI28)", () => {
    setTabWideAccessStatus("logged-in");
    expect(localStorage.getItem("loginStatus")).toBe("logged-in");

    setTabWideAccessStatus("logged-out");
    expect(localStorage.getItem("loginStatus")).toBe("logged-out");
  });
});
