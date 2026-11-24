/**
 * NotFound page inside the app's route table: an unknown path renders it in the blank layout.
 *
 * Targets:
 * - apps/backend/src/pages/NotFound/NotFound.tsx › NotFound
 * - apps/backend/src/components/app/LayoutBlank.tsx › LayoutBlank
 */
import { describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { renderAppRoutes } from "../../support/routes";

describe("NotFound", () => {
  it("an unknown path shows the NotFound page with its text and no app navigation (U-UI13)", async () => {
    const r = renderAppRoutes({ route: "/no-such-page", user: "editor" });

    await expect
      .element(page.getByRole("heading", { name: "Not found" }))
      .toBeVisible();
    await expect
      .element(page.getByText("The requested URL could not be found."))
      .toBeVisible();
    expect(r.history.location.pathname).toBe("/no-such-page");
    // LayoutBlank: neither the sidebar nor the header menu of the full layout
    expect(
      page.getByRole("link", { name: "Locations" }).elements()
    ).toHaveLength(0);
    expect(
      page.getByRole("button", { name: "Open menu" }).elements()
    ).toHaveLength(0);
  });

  it("'Go back to home screen' leads a logged-out visitor on to /login (U-UI13)", async () => {
    const r = renderAppRoutes({ route: "/no-such-page", user: null });

    await page.getByRole("link", { name: "Go back to home screen" }).click();

    await expect.poll(() => r.history.location.pathname).toBe("/login");
  });
});
