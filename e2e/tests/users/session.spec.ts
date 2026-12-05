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
 * - apps/backend/src/services/sessionShare.ts (tokens shared between tabs, refreshes taking turns under a lock)
 * - apps/backend/src/hooks/useAuthTabWideLogInOutReload.ts › useAuthTabWideLogInOutReload (logged-out branch: a logout reloads
 *   the other tabs; logged-in branch: a login in one tab logs the other tabs in with the shared tokens, no reload)
 */
import type { Page } from "@playwright/test";
import { test, expect } from "../../support/network";
import { resetAndSeed } from "../../support/db";
import { loginWithSession, logout } from "../../support/auth";
import { API_URL } from "../../paths";
import {
  forbidden,
  routeGraphql,
  unauthenticated,
} from "../../support/graphql-route";
import { sidebarLink } from "./helpers";

test.describe("Users session @users", () => {
  test("a reload of a logged-in session keeps the user logged in on the same screen (U-P10)", async ({
    page,
    network,
  }) => {
    const { f } = await resetAndSeed();
    await f.event({ title: "Sessionsevent" });
    await loginWithSession(page, "editor");
    await sidebarLink(page, "Events").first().click();
    await expect(page.getByText("Sessionsevent")).toBeVisible();
    // the store saves its state to localStorage with a delay: wait until the logged-in user is in it
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            JSON.parse(
              window.localStorage.getItem("redux_localstorage_simple") ?? "{}"
            ).user?.authenticated
        )
      )
      .toBe(true);

    await page.reload();

    await expect(page).toHaveURL(/\/events$/);
    await expect(page.getByText("Sessionsevent")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Editor Test", exact: true })
    ).toBeVisible();
    expect(network.blocked).toEqual([]);
  });

  test("one query answered UNAUTHENTICATED leads to exactly one real authRefresh and the screen loads (U-P11)", async ({
    page,
    network,
  }) => {
    const { f } = await resetAndSeed();
    await f.user({
      role: "user",
      email: "eine.person@example.test",
      password: "pw-person-1",
      firstName: "Eine",
      lastName: "Person",
    });
    await loginWithSession(page, "administrator");
    const gql = await routeGraphql(page, [
      { operation: "users", on: [1], body: unauthenticated({ users: null }) },
    ]);

    await sidebarLink(page, "Users").first().click();

    await expect(page.getByText("eine.person@example.test")).toBeVisible();
    await expect(page).toHaveURL(/\/users$/);
    expect(gql.count("authRefresh")).toBe(1);
    expect(gql.requests("users").map((r) => r.forced)).toEqual([true, false]);
    expect(network.blocked).toEqual([]);
  });

  test("the queries of one screen sent with a refused token cause one authRefresh, and the user stays logged in (U-P12)", async ({
    page,
    network,
  }) => {
    const { f } = await resetAndSeed();
    await f.event({ title: "Sessionsevent" });
    await loginWithSession(page, "editor");
    // the login lands on the events list: let it load completely, so that none of its requests meets the forced answers
    await expect(page.getByText("Sessionsevent")).toBeVisible();
    // the Locations screen sends `userProfileRead` and `locations` together
    const gql = await routeGraphql(page, [
      // a request sent after the refresh carries the new token, which the real API accepts
      {
        operation: "events",
        on: [1],
        body: unauthenticated({ events: null }),
        onlyFirstToken: true,
      },
      {
        operation: "locations",
        on: [1],
        body: unauthenticated({ locations: null }),
        onlyFirstToken: true,
      },
      {
        operation: "userProfileRead",
        on: [1],
        body: unauthenticated(),
        onlyFirstToken: true,
      },
    ]);

    await sidebarLink(page, "Locations").first().click();
    await expect.poll(() => gql.count("authRefresh")).toBe(1);
    await sidebarLink(page, "Events").first().click();

    // settled: either the list shows or the session was lost
    await expect
      .poll(
        async () =>
          page.url().endsWith("/login") ||
          (await page.getByText("Sessionsevent").isVisible()),
        { timeout: 20_000 }
      )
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

  test("a Bearer token the API does not accept on the events list leads to exactly one real authRefresh and the list loads", async ({
    page,
    network,
  }) => {
    const { f } = await resetAndSeed();
    await f.event({ title: "Sessionsevent" });
    await loginWithSession(page, "editor");
    // the login lands on the events list: open another screen first, so that the click on Events sends a new query
    await sidebarLink(page, "Locations").first().click();
    await expect(page).toHaveURL(/\/locations$/);
    await expect(page.getByText(/^Total count: \d+$/)).toBeVisible();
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
        return route.fallback({
          headers: {
            ...request.headers(),
            authorization: "Bearer not-a-token",
          },
        });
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

  test("one query answered FORBIDDEN shows an error and keeps the session (U-P13)", async ({
    page,
    network,
  }) => {
    await resetAndSeed();
    await loginWithSession(page, "administrator");
    await routeGraphql(page, [
      { operation: "users", on: [1], body: forbidden({ users: null }) },
    ]);

    await sidebarLink(page, "Users").first().click();

    await expect(
      page.getByText(
        "Something went wrong and the needed information could not be loaded.",
        { exact: false }
      )
    ).toBeVisible();
    await expect(page).toHaveURL(/\/users$/);
    await expect(
      page.getByRole("button", { name: "Administrator Test", exact: true })
    ).toBeVisible();
    expect(network.blocked).toEqual([]);
  });

  test("refresh flags persisted by a reload during a refresh do not stop the next page load from refreshing (U-UI38)", async ({
    page,
    network,
  }) => {
    await resetAndSeed();
    await loginWithSession(page, "administrator");
    await sidebarLink(page, "Tours").first().click();
    await expect(
      page.getByRole("heading", { name: "Tours" }).first()
    ).toBeVisible();
    // the store saves its state to localStorage with a delay: wait until the logged-in user is in it
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            JSON.parse(
              window.localStorage.getItem("redux_localstorage_simple") ?? "{}"
            ).user?.authenticated
        )
      )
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

    await expect(
      page.getByRole("heading", { name: "Tours" }).first()
    ).toBeVisible();
    await expect.poll(() => gql.count("tours")).toBeGreaterThanOrEqual(1);
    expect(gql.count("authRefresh")).toBe(1);
    expect(network.blocked).toEqual([]);
  });

  test("a logout in another tab of the same browser reloads this tab, which then shows /login (U-UI28)", async ({
    page,
    context,
    network,
  }) => {
    await resetAndSeed();
    await loginWithSession(page, "administrator");
    await sidebarLink(page, "Events").first().click();
    await expect(page).toHaveURL(/\/events$/);
    await page.evaluate(
      () =>
        ((window as unknown as { tabMarker: string }).tabMarker = "first load")
    );

    const other = await context.newPage();
    await other.goto("/events");
    await expect(
      other.getByRole("button", { name: "Administrator Test", exact: true })
    ).toBeVisible();
    await logout(other, "Administrator Test");

    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole("heading", { name: "Login" })).toBeVisible();
    expect(
      await page.evaluate(
        () => (window as unknown as { tabMarker?: string }).tabMarker
      )
    ).toBeUndefined();
    expect(network.blocked).toEqual([]);
  });
  for (const [role, landing] of [
    ["user", /\/profile$/],
    ["administrator", /\/events$/],
  ] as const) {
    test(`three tabs: a login in one logged-out tab logs the other two in without a reload or a refresh, and they land by role: ${role} (U-UI28)`, async ({
      context,
      network,
    }) => {
      await resetAndSeed();
      const [tab1, tab2, tab3] = [
        await context.newPage(),
        await context.newPage(),
        await context.newPage(),
      ];
      await loginWithSession(tab1, role);
      await tab2.goto("/events");
      await tab3.goto("/events");
      for (const tab of [tab2, tab3])
        await expect(tab.getByRole("button", { name: /Test$/ })).toBeVisible();
      // a logout in tab 3 reloads the other tabs, which end on /login
      await logout(tab3);
      await expect(tab1).toHaveURL(/\/login$/);
      await expect(tab2).toHaveURL(/\/login$/);
      await expect(tab1.getByRole("heading", { name: "Login" })).toBeVisible();
      await expect(tab2.getByRole("heading", { name: "Login" })).toBeVisible();
      for (const tab of [tab1, tab2])
        await tab.evaluate(
          () =>
            ((window as unknown as { tabMarker: string }).tabMarker =
              "first load")
        );
      const routes = await Promise.all(
        [tab1, tab2, tab3].map((tab) => routeGraphql(tab, []))
      );
      const refreshes = () =>
        routes.reduce((sum, r) => sum + r.count("authRefresh"), 0);

      await loginWithSession(tab3, role);

      for (const tab of [tab1, tab2]) {
        await expect(tab).toHaveURL(landing);
        await expect(
          tab.getByRole("heading", { name: "Access denied" })
        ).toHaveCount(0);
        await expect(tab.getByRole("button", { name: /Test$/ })).toBeVisible();
        // no reload: the tab keeps its page and logs in with the tokens the other tab sent
        expect(
          await tab.evaluate(
            () => (window as unknown as { tabMarker?: string }).tabMarker
          )
        ).toBe("first load");
      }
      if (role === "administrator") {
        await sidebarLink(tab1, "Events").first().click();
        await expect(tab1).toHaveURL(/\/events$/);
        await expect(
          tab1.getByRole("heading", { name: "Events" }).first()
        ).toBeVisible();
      }
      expect(refreshes()).toBe(0);
      expect(network.blocked).toEqual([]);
    });
  }

  test("two logged-in tabs reloaded together send exactly one authRefresh and both stay logged in", async ({
    context,
    network,
  }) => {
    await resetAndSeed();
    const [a, b] = [await context.newPage(), await context.newPage()];
    await loginWithSession(a, "administrator");
    await a.goto("/events");
    await b.goto("/events");
    await expect(
      b.getByRole("button", { name: "Administrator Test", exact: true })
    ).toBeVisible();
    await expect(
      a.getByRole("button", { name: "Administrator Test", exact: true })
    ).toBeVisible();
    // the store saves its state with a delay: both tabs must have it before they reload
    for (const tab of [a, b]) {
      await expect
        .poll(() =>
          tab.evaluate(
            () =>
              JSON.parse(
                window.localStorage.getItem("redux_localstorage_simple") ?? "{}"
              ).user?.authenticated
          )
        )
        .toBe(true);
    }
    const routes = await Promise.all(
      [a, b].map((tab) => routeGraphql(tab, []))
    );
    const visited: string[] = [];
    for (const tab of [a, b])
      tab.on(
        "framenavigated",
        (frame) => frame === tab.mainFrame() && visited.push(frame.url())
      );
    // the first refresh of either tab is held until the other tab has sent its refresh, or waits for the lock of the
    // first: only then were the two reloaded together. Without the lock both go out with the same refresh cookie, and
    // the API refuses the one that comes second
    const sent = new Map<Page, () => void>();
    const sentPromise = new Map<Page, Promise<void>>();
    for (const tab of [a, b])
      sentPromise.set(tab, new Promise<void>((ok) => sent.set(tab, ok)));
    let held = false;
    for (const [tab, other] of [
      [a, b],
      [b, a],
    ] as const)
      await tab.route(`${API_URL}/graphql`, async (route) => {
        const post =
          route.request().method() === "POST"
            ? (route.request().postDataJSON() as { operationName?: string })
            : null;
        if (post?.operationName === "authRefresh") {
          sent.get(tab)?.();
          if (!held) {
            held = true;
            // the poll that loses the race must not reject later: it ends quietly
            // biome-ignore lint/correctness/noPlaywrightMissingAwait: the poll is raced against the other request on purpose; the promise is awaited through Promise.race
            const lockPending = expect
              .poll(
                () =>
                  other.evaluate(
                    async () =>
                      (await navigator.locks.query()).pending?.length ?? 0
                  ),
                { timeout: 15_000 }
              )
              .toBeGreaterThan(0)
              .catch(() => undefined);
            await Promise.race([sentPromise.get(other), lockPending]);
          }
        }
        await route.fallback();
      });

    await Promise.all([a.reload(), b.reload()]);

    for (const tab of [a, b]) {
      await expect(
        tab.getByRole("button", { name: "Administrator Test", exact: true })
      ).toBeVisible();
      await expect(tab).toHaveURL(/\/events$/);
    }
    expect(visited.filter((url) => url.endsWith("/login"))).toEqual([]);
    expect(routes.reduce((sum, r) => sum + r.count("authRefresh"), 0)).toBe(1);
    expect(network.blocked).toEqual([]);
  });
});
