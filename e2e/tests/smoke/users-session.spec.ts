/**
 * Users round smoke for the e2e helpers: `logout(page)` through the Header, `tokenFor` / `waitForToken`, the
 * `page.route` helper for GraphQL answers (`routeGraphql`) with the exact UNAUTHENTICATED and FORBIDDEN bodies,
 * the login-race-safe `loginWithSession`, and the "several pages of users" scenario.
 *
 * Mechanism of the session journeys: one query of the screen is answered with the UNAUTHENTICATED body the API sends
 * when only the refresh token is valid; the admin app then sends `authRefresh` to the real API and repeats the query.
 */
import { test, expect } from "../../support/network";
import { resetAndSeed } from "../../support/db";
import { loginAs, loginWithSession, logout } from "../../support/auth";
import { tokenFor, waitForToken } from "../../support/db";
import {
  forbidden,
  routeGraphql,
  unauthenticated,
} from "../../support/graphql-route";
import { usersSeveralPages } from "../../support/scenarios";
import { API_URL } from "../../paths";

test.describe("Users session smoke", () => {
  test("logout through the Header ends on /login and a protected page then redirects to /login", async ({
    page,
    network,
  }) => {
    await resetAndSeed();
    await loginAs(page, "editor");
    await logout(page);
    await page.goto("/events");
    await expect(page).toHaveURL(/\/login$/);
    // the menu button can also be picked by the user's name
    await loginAs(page, "administrator");
    await logout(page, "Administrator Test");
    expect(network.blocked).toEqual([]);
  });

  test("one query answered UNAUTHENTICATED leads to exactly one real authRefresh and the screen loads", async ({
    page,
    network,
  }) => {
    const { f } = await resetAndSeed();
    await f.event({ title: "Sessionsevent" });
    const attempts = await loginWithSession(page, "editor");
    expect(attempts).toBeGreaterThan(0);
    // the login lands on the events list: open another screen first, so that the click on Events sends a new query
    await page.getByRole("link", { name: "Locations" }).first().click();
    await expect(page).toHaveURL(/\/locations$/);
    await expect(page.getByText(/^Total count: \d+$/)).toBeVisible();

    const gql = await routeGraphql(page, [
      { operation: "events", on: [1], body: unauthenticated({ events: null }) },
    ]);
    await page.getByRole("link", { name: "Events" }).first().click();

    await expect(page.getByText("Sessionsevent")).toBeVisible();
    await expect(page).toHaveURL(/\/events$/);
    expect(gql.count("authRefresh")).toBe(1);
    const events = gql.requests("events");
    expect(events[0].forced).toBe(true);
    expect(events.slice(1).every((r) => !r.forced)).toBe(true);
    expect(events.length).toBeGreaterThanOrEqual(2);
    expect(network.blocked).toEqual([]);
  });

  test("the UNAUTHENTICATED and FORBIDDEN bodies of the route helper equal what the real API sends", async ({
    request,
  }) => {
    const { base } = await resetAndSeed();
    const post = async (query: string, headers: Record<string, string> = {}) =>
      (
        await request.post(`${API_URL}/graphql`, {
          headers,
          data: { query, variables: {} },
        })
      ).json();

    const login = await post(
      `mutation { authLogin(scope: "backend", email: "${base.users.editor.email}", password: "${base.users.editor.password}") { tokens { access { token } } } }`
    );
    const access = login.data.authLogin.tokens.access.token as string;

    // only the refresh cookie (kept by the request context): the API asks the client to refresh
    expect(
      await post(
        `query { userProfileRead(scope: "backend", id: ${base.users.editor.id}) { id } }`
      )
    ).toEqual(unauthenticated());
    expect(await post(`query { users { totalCount } }`)).toEqual(
      unauthenticated({ users: null })
    );
    // a valid access token without the permission
    expect(
      await post(`query { users { totalCount } }`, {
        authorization: `Bearer ${access}`,
      })
    ).toEqual(forbidden({ users: null }));
  });

  test("tokenFor reads a token row from the database and waitForToken polls for it", async () => {
    const { base, f } = await resetAndSeed();
    expect(
      await tokenFor(base.users.editor.id, "resetPassword")
    ).toBeUndefined();
    const row = await f.token({
      userId: base.users.editor.id,
      type: "resetPassword",
      token: "reset-token-1",
    });
    await f.token({
      userId: base.users.editor.id,
      type: "resetPassword",
      token: "reset-token-2",
    });
    expect(row.token).toBe("reset-token-1");
    expect(await tokenFor(base.users.editor.id, "resetPassword")).toBe(
      "reset-token-2"
    );
    expect(await waitForToken(base.users.editor.id, "resetPassword")).toBe(
      "reset-token-2"
    );
    expect(
      await tokenFor(base.users.administrator.id, "resetPassword")
    ).toBeUndefined();
  });

  test("the several-pages scenario creates 69 users in all and the Users list shows the total", async ({
    page,
    network,
  }) => {
    const { f } = await resetAndSeed();
    const scenario = await usersSeveralPages(f);
    expect(scenario).toMatchObject({ total: 69, pageSize: 30, pages: 3 });
    await loginAs(page, "administrator");
    await page.getByRole("link", { name: "Users" }).first().click();
    await expect(page).toHaveURL(/\/users$/);
    await expect(
      page.getByText("Total count: 69", { exact: true })
    ).toBeVisible();
    expect(network.blocked).toEqual([]);
  });
});
