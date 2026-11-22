/**
 * Users journeys: session restore, token refresh through forced GraphQL answers, persisted refresh flags and the tab-wide
 * logout (@users). The e2e API cannot be controlled per spec, so a chosen request is answered by `routeGraphql` with the
 * exact UNAUTHENTICATED or FORBIDDEN body of the API, and `authRefresh` goes to the real API. Every login that is followed by a
 * reload or a refresh goes through `loginWithSession` (the refresh-token row must exist).
 *
 * Journeys (targets in the real app):
 * - apps/backend/src/components/app/AuthenticationSessionActiveGate.tsx › AuthenticationSessionActiveGate
 * - apps/backend/src/services/user.ts › refreshToken, login, logout
 * - apps/backend/src/services/apollo.ts › retryWithRefreshTokenLink (refresh branch, FORBIDDEN branch)
 * - apps/backend/src/redux/store.ts (persisted user slice with refreshing and allowRefresh)
 * - apps/backend/src/hooks/useAuthTabWideLogInOutReload.ts › useAuthTabWideLogInOutReload (logged-out branch)
 */
import { test, expect } from "../../support/network";
import { resetAndSeed } from "../../support/db";
import { loginWithSession, logout } from "../../support/auth";
import { API_URL } from "../../paths";
import { forbidden, routeGraphql, unauthenticated } from "../../support/graphql-route";
import { sidebarLink } from "./helpers";

test.describe("Users session @users", () => {
  test("a reload of a logged-in session keeps the user logged in on the same screen (U-P10)", async ({ page, network }) => {
    const { f } = await resetAndSeed();
    await f.event({ title: "Sessionsevent" });
    await loginWithSession(page, "editor");
    await sidebarLink(page, "Events").first().click();
    await expect(page.getByText("Sessionsevent")).toBeVisible();
    // the store saves its state to localStorage with a delay: wait until the logged-in user is in it
    await expect
      .poll(() => page.evaluate(() => JSON.parse(window.localStorage.getItem("redux_localstorage_simple") ?? "{}").user?.authenticated))
      .toBe(true);

    await page.reload();

    await expect(page).toHaveURL(/\/events$/);
    await expect(page.getByText("Sessionsevent")).toBeVisible();
    await expect(page.getByRole("button", { name: "Editor Test", exact: true })).toBeVisible();
    expect(network.blocked).toEqual([]);
  });

  test("one query answered UNAUTHENTICATED leads to exactly one real authRefresh and the screen loads (U-P11)", async ({ page, network }) => {
    const { f } = await resetAndSeed();
    await f.user({ role: "user", email: "eine.person@example.test", password: "pw-person-1", firstName: "Eine", lastName: "Person" });
    await loginWithSession(page, "administrator");
    const gql = await routeGraphql(page, [{ operation: "users", on: [1], body: unauthenticated({ users: null }) }]);

    await sidebarLink(page, "Users").first().click();

    await expect(page.getByText("eine.person@example.test")).toBeVisible();
    await expect(page).toHaveURL(/\/users$/);
    expect(gql.count("authRefresh")).toBe(1);
    expect(gql.requests("users").map((r) => r.forced)).toEqual([true, false]);
    expect(network.blocked).toEqual([]);
  });

  test("the queries of one screen sent with a refused token cause one authRefresh, and the user stays logged in (U-P12)", async ({ page, network }) => {
    const { f } = await resetAndSeed();
    await f.event({ title: "Sessionsevent" });
    await loginWithSession(page, "editor");
    const gql = await routeGraphql(page, [
      // a request sent after the refresh carries the new token, which the real API accepts
      { operation: "events", on: [1], body: unauthenticated({ events: null }), onlyFirstToken: true },
      { operation: "locations", on: [1], body: unauthenticated({ locations: null }), onlyFirstToken: true },
    ]);

    await sidebarLink(page, "Events").first().click();

    // settled: either the list shows or the session was lost
    await expect
      .poll(async () => page.url().endsWith("/login") || (await page.getByText("Sessionsevent").isVisible()), { timeout: 20_000 })
      .toBe(true);
    expect(gql.count("events")).toBeGreaterThanOrEqual(1);
    expect(gql.count("locations")).toBeGreaterThanOrEqual(1);
    // the screen sends `events` only after the `locations` answer, i.e. after the refresh: it carries the new token and
    // the real API answers it (the parallel case of two refused answers is the browser test in session-apollo)
    expect(gql.requests("locations")[0].forced).toBe(true);
    expect(gql.count("authRefresh")).toBe(1);
    await expect(page).toHaveURL(/\/events$/);
    expect(network.blocked).toEqual([]);
  });

  test("a Bearer token the API does not accept on the events list leads to exactly one real authRefresh and the list loads", async ({ page, network }) => {
    const { f } = await resetAndSeed();
    await f.event({ title: "Sessionsevent" });
    await loginWithSession(page, "editor");
    const gql = await routeGraphql(page, []);
    // the first events request goes out with a token the API refuses; everything else is untouched
    let rewritten = false;
    await page.route(`${API_URL}/graphql`, async (route) => {
      const request = route.request();
      let operation: string | undefined;
      try {
        operation = request.postDataJSON()?.operationName;
      } catch {
        operation = undefined;
      }
      if (request.method() === "POST" && operation === "events" && !rewritten) {
        rewritten = true;
        return route.fallback({ headers: { ...request.headers(), authorization: "Bearer not-a-token" } });
      }
      return route.fallback();
    });

    await sidebarLink(page, "Events").first().click();

    await expect(page.getByText("Sessionsevent")).toBeVisible();
    await expect(page).toHaveURL(/\/events$/);
    expect(rewritten).toBe(true);
    expect(gql.count("authRefresh")).toBe(1);
    expect(network.blocked).toEqual([]);
  });

  test("one query answered FORBIDDEN shows an error and keeps the session (U-P13)", async ({ page, network }) => {
    await resetAndSeed();
    await loginWithSession(page, "administrator");
    await routeGraphql(page, [{ operation: "users", on: [1], body: forbidden({ users: null }) }]);

    await sidebarLink(page, "Users").first().click();

    await expect(page.getByText("Something went wrong and the needed information could not be loaded.", { exact: false })).toBeVisible();
    await expect(page).toHaveURL(/\/users$/);
    await expect(page.getByRole("button", { name: "Administrator Test", exact: true })).toBeVisible();
    expect(network.blocked).toEqual([]);
  });

  test("[BUG] KB-11004 refresh flags persisted by a reload during a refresh do not stop the next page load from refreshing (U-UI38)", async ({ page, network }) => {
    await resetAndSeed();
    await loginWithSession(page, "administrator");
    await sidebarLink(page, "Tours").first().click();
    await expect(page.getByRole("heading", { name: "Tours" }).first()).toBeVisible();
    // the store saves its state to localStorage with a delay: wait until the logged-in user is in it
    await expect
      .poll(() => page.evaluate(() => JSON.parse(window.localStorage.getItem("redux_localstorage_simple") ?? "{}").user?.authenticated))
      .toBe(true);
    // the store as a tab leaves it when it is closed in the middle of a refresh: both flags are saved
    await page.addInitScript(() => {
      const key = "redux_localstorage_simple";
      const saved = JSON.parse(window.localStorage.getItem(key) ?? "{}");
      if (saved.user) {
        saved.user.refreshing = true;
        saved.user.allowRefresh = false;
        window.localStorage.setItem(key, JSON.stringify(saved));
      }
    });
    const gql = await routeGraphql(page, []);

    await page.reload();

    await expect(page.getByRole("heading", { name: "Tours" }).first()).toBeVisible();
    await expect.poll(() => gql.count("tours")).toBeGreaterThanOrEqual(1);
    expect(gql.count("authRefresh")).toBe(1);
    expect(network.blocked).toEqual([]);
  });

  test("a logout in another tab of the same browser reloads this tab, which then shows /login (U-UI28)", async ({ page, context, network }) => {
    await resetAndSeed();
    await loginWithSession(page, "administrator");
    await sidebarLink(page, "Events").first().click();
    await expect(page).toHaveURL(/\/events$/);
    await page.evaluate(() => ((window as unknown as { tabMarker: string }).tabMarker = "first load"));

    const other = await context.newPage();
    await other.goto("/events");
    await expect(other.getByRole("button", { name: "Administrator Test", exact: true })).toBeVisible();
    await logout(other, "Administrator Test");

    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole("heading", { name: "Login" })).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { tabMarker?: string }).tabMarker)).toBeUndefined();
    expect(network.blocked).toEqual([]);
  });
});
