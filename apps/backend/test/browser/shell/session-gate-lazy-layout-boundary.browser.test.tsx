/**
 * The lazily loaded private layout has a loading boundary of its own. A login on /login that moves to a private screen
 * loads the layout for the first time: the boundary around the session gate and the route announcer must not suspend
 * for that, or React hides both for a moment (and, in development, runs their effects again on the reveal).
 * Only a file of its own sees the first load of the layout, because the module is cached per test file.
 *
 * Targets:
 * - apps/backend/src/app/appRoutes.tsx › createAppRoutes (the layout's own Suspense)
 * - apps/backend/src/components/app/RouteAnnouncer.tsx › RouteAnnouncer
 */
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { useSessionMode } from "../../support/session";
import { userHandlers } from "../../support/data";
import { eventListHandlers } from "../events/fixtures";
import { present } from "../../support/narrow";

const byId = (id: string) =>
  page.elementLocator(present(document.getElementById(id), `#${id}`));

/**
 * Records every time an element of the page was hidden by React's Suspense (`display: none` on it, seen as the old value of a
 * later change). React hides suspended content with `display: none`, which is what the user sees.
 */
const watchHiding = () => {
  const hidden: string[] = [];
  const observer = new MutationObserver((records) => {
    for (const record of records) {
      if (
        record.oldValue?.includes("display: none") &&
        record.target instanceof HTMLElement
      ) {
        hidden.push(
          record.target.getAttribute("role") ?? record.target.tagName
        );
      }
    }
  });
  observer.observe(document.body, {
    attributes: true,
    attributeFilter: ["style"],
    attributeOldValue: true,
    subtree: true,
  });
  return { hidden, stop: () => observer.disconnect() };
};

describe("the lazy private layout has its own loading boundary", () => {
  const session = useSessionMode();

  it("the first load of the layout does not hide the route announcer", async () => {
    session.setHandlers({
      ...eventListHandlers(),
      ...userHandlers({ role: "editor" }),
    });
    const r = session.render({ route: "/login", gate: true });
    await expect
      .element(page.getByRole("status"))
      .toHaveTextContent("Navigated to /login");
    const watch = watchHiding();
    try {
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
      await expect
        .element(page.getByRole("status"))
        .toHaveTextContent("Navigated to /events");
      expect(watch.hidden).toEqual([]);
    } finally {
      watch.stop();
    }
  });
});
