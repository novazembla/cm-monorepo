/**
 * The session gate wraps the routes inside the same Suspense boundary as the lazily loaded private layout. A login on
 * /login that moves to a private screen loads that layout for the first time: the boundary hides the gate for a moment
 * and shows it again. That must not run the gate's mount work a second time (an extra token refresh right after the
 * login). This file is the only one that loads the layout without StrictMode (the strict twin is `session-gate-lazy-layout-strict.browser.test.tsx`), so the first load happens inside the test.
 *
 * Targets:
 * - apps/backend/src/components/app/AuthenticationSessionActiveGate.tsx › AuthenticationSessionActiveGate
 * - apps/backend/src/app/appRoutes.tsx › createAppRoutes (gate and lazy layout in one Suspense boundary)
 */
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { useSessionMode } from "../../support/session";
import { userHandlers } from "../../support/data";
import { eventListHandlers } from "../events/fixtures";
import { present } from "../../support/narrow";

const byId = (id: string) =>
  page.elementLocator(present(document.getElementById(id), `#${id}`));

describe("AuthenticationSessionActiveGate with the lazy private layout", () => {
  const session = useSessionMode();

  it("a login that loads the private layout for the first time sends no authRefresh", async () => {
    session.setHandlers({
      ...eventListHandlers(),
      ...userHandlers({ role: "editor" }),
    });
    const r = session.render({ route: "/login", gate: true });

    await userEvent.type(
      page.getByRole("textbox", { name: "Email Address" }),
      "someone@test.local"
    );
    await userEvent.type(byId("password"), "a-password");
    await page.getByRole("button", { name: "Login", exact: true }).click();

    await expect.poll(() => r.history.location.pathname).toBe("/events");
    await expect
      .element(page.getByRole("heading", { name: "Events", level: 2 }))
      .toBeVisible();
    // The extra refresh would start with the first mount of the layout, together with its list query.
    await expect
      .poll(() => session.callsOf("events").length)
      .toBeGreaterThan(0);
    expect(session.callsOf("authRefresh")).toHaveLength(0);
  });
});
