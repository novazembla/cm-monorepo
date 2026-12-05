/**
 * The Apollo link chain of the admin app, run for real (session mode: real store, real client, stubbed fetch):
 * the Bearer header, the one refresh after an UNAUTHENTICATED answer, a failed refresh, parallel refreshes,
 * the FORBIDDEN answer and the retry of failed requests.
 *
 * Targets:
 * - apps/backend/src/services/apollo.ts › authLink (Bearer header from the in-memory token)
 * - apps/backend/src/services/apollo.ts › retryWithRefreshTokenLink (refresh branch, FORBIDDEN branch)
 * - apps/backend/src/services/apollo.ts › createApolloClient (RetryLink settings, via initializeClient)
 * - apps/backend/src/services/apollo.ts › errorLink
 * - apps/backend/src/services/user.ts › refreshToken, login, logout (as called by the links)
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { gql, ServerError } from "@apollo/client";
import { useQuery } from "@apollo/client/react";
import { useSelector } from "react-redux";
import type { RootState } from "~/redux/store";
import { authentication, user } from "~/services";
import { retryAfterOf } from "~/services/apollo";
import {
  forbidden,
  httpAnswer,
  unauthenticated,
  useSessionMode,
} from "../../support/session";
import type { GqlHandlerResult } from "../../support/apollo";
import { userHandlers, userListItem } from "../../support/data";
import { BUG_ASSERT } from "../form-messages-other/helpers";

const FIRST = gql`
  query firstProbe {
    firstProbe
  }
`;
const MOUNTED = gql`
  query mountedProbe {
    mountedProbe
  }
`;
type AuthRefreshHandler = (v: Record<string, unknown>) => GqlHandlerResult;

/** A query that stays mounted through the logout (outside the private routes) and shows when it is no longer loading. */
const MountedQuery = () => {
  const { loading, error, data } = useQuery<unknown>(MOUNTED);
  return (
    <p>
      {loading
        ? "mounted-loading"
        : error || data
          ? "mounted-settled"
          : "mounted-idle"}
    </p>
  );
};
const PROBE_MUTATION = gql`
  mutation probeMutation {
    probeMutation
  }
`;
const SECOND = gql`
  query secondProbe {
    secondProbe
  }
`;
/** Two queries that start together, as the queries of one screen do. */
const TwoQueries = () => {
  const a = useQuery<{ firstProbe?: string }>(FIRST);
  const b = useQuery<{ secondProbe?: string }>(SECOND);
  return (
    <p>
      {a.data?.firstProbe ?? "…"} {b.data?.secondProbe ?? "…"}
    </p>
  );
};

/** The queries of one screen, shown only while the user is logged in (as the app's routes do): after the logout nothing refetches. */
const TwoQueriesWhileLoggedIn = () => {
  const authenticated = useSelector(
    (state: RootState) => state.user.authenticated
  );
  return authenticated ? <TwoQueries /> : <p>logged-out</p>;
};

/** One query that shows "query-failed" once the link chain has given up. */
const OneQuery = () => {
  const a = useQuery<{ firstProbe?: string }>(FIRST);
  return <p>{a.error ? "query-failed" : (a.data?.firstProbe ?? "…")}</p>;
};

/**
 * Retry rule (owner decision; docs/rules/admin-app.md, "Client retries"): only transient failures are retried, and only for queries – a network error without an
 * answer, 408, 429, 502, 503, 504. Never retried: any mutation, 3xx, the other 4xx (validation, conflict, auth) and
 * the other 5xx (500, 501, 505…).
 */
const NOT_RETRIED = [307, 409, 422, 500, 501];

/** The API's answer to a refresh whose token row is gone or whose user is banned (measured against the real server). */
const REFRESH_REFUSED = {
  errors: [
    {
      message: "[auth.authRefresh] Please authenticate (2)",
      extensions: { code: "FORBIDDEN" },
    },
  ],
  data: null,
};

describe("Apollo link chain", () => {
  const session = useSessionMode({
    fallback: userHandlers({
      list: [userListItem({ id: 7, email: "seven@test.local" })],
    }),
  });

  it("a request of a logged-in user carries the in-memory access token as Bearer (U-UI30)", async () => {
    const tokens = await session.loginAs("administrator");
    session.render({ route: "/users" });

    await expect.element(page.getByText("seven@test.local")).toBeVisible();
    expect(session.lastCall("users")?.authorization).toBe(
      `Bearer ${tokens.access.token}`
    );
    expect(authentication.getAuthToken()?.token).toBe(tokens.access.token);
  });

  it("a request without a session carries no Authorization header (U-UI30)", async () => {
    session.render({ route: "/forgot-password" });
    await userEvent.type(
      page.getByRole("textbox", { name: "Email Address" }),
      "editor@test.local"
    );

    await page
      .getByRole("button", { name: "Request reset link", exact: true })
      .click();

    await expect
      .element(page.getByRole("heading", { name: "Thank you!" }))
      .toBeVisible();
    expect(session.callsOf("authPasswordRequest")).toHaveLength(1);
    expect(
      session.lastCall("authPasswordRequest")?.authorization
    ).toBeUndefined();
  });

  it("an UNAUTHENTICATED answer leads to one authRefresh, and the query is repeated with the new token (U-UI31)", async () => {
    session.setHandlers({ users: [unauthenticated({ users: null })] });
    const first = await session.loginAs("administrator");
    session.render({ route: "/users" });

    await expect.element(page.getByText("seven@test.local")).toBeVisible();
    expect(session.callsOf("authRefresh")).toHaveLength(1);
    expect(session.lastCall("authRefresh")?.variables).toEqual({
      scope: "backend",
    });
    const users = session.callsOf("users");
    expect(users).toHaveLength(2);
    expect(users[0].authorization).toBe(`Bearer ${first.access.token}`);
    const refreshed = authentication.getAuthToken()?.token;
    expect(refreshed).not.toBe(first.access.token);
    expect(users[1].authorization).toBe(`Bearer ${refreshed}`);
    expect(session.store.getState().user.authenticated).toBe(true);
  });

  it("a refused refresh logs the user out and lands on /login (U-UI32)", async () => {
    session.setHandlers({
      users: [unauthenticated({ users: null })],
      authRefresh: REFRESH_REFUSED,
    });
    await session.loginAs("administrator");
    const r = session.render({ route: "/users" });

    await expect.poll(() => r.history.location.pathname).toBe("/login");
    expect(session.callsOf("authRefresh")).toHaveLength(1);
    expect(session.store.getState().user.authenticated).toBe(false);
    expect(authentication.getAuthToken()).toBeNull();
    expect(authentication.getRefreshCookie()).toBeUndefined();
    expect(localStorage.getItem("loginStatus")).toBe("logged-out");
  });

  it("a refused refresh settles every waiting request, leaves no unhandled rejection, logs out once and sends nothing afterwards (U-UI32)", async () => {
    const unhandled: string[] = [];
    const collect = (event: PromiseRejectionEvent) =>
      unhandled.push(String(event.reason));
    window.addEventListener("unhandledrejection", collect);
    try {
      session.setHandlers({
        users: [unauthenticated({ users: null })],
        firstProbe: unauthenticated({ firstProbe: null }),
        probeMutation: unauthenticated({ probeMutation: null }),
        mountedProbe: unauthenticated({ mountedProbe: null }),
        authRefresh: REFRESH_REFUSED,
      });
      await session.loginAs("administrator");
      let callsAtLogout = -1;
      const callThrough = user.logout.bind(user);
      const logout = vi.spyOn(user, "logout").mockImplementation(async () => {
        callsAtLogout = session.calls.length;
        return callThrough();
      });
      try {
        const r = session.render({
          route: "/users",
          besides: <MountedQuery />,
        });
        // a query and a mutation wait for the same refresh as the screen's own query
        const waitingQuery = session.client.query<unknown>({ query: FIRST });
        const waitingMutation = session.client.mutate<unknown>({
          mutation: PROBE_MUTATION,
        });

        // every waiting request settles (a hanging promise would time the test out)
        const [query, mutation] = await Promise.allSettled([
          waitingQuery,
          waitingMutation,
        ]);
        // measured: the store clear rejects the waiting query, and the waiting mutation resolves with an error;
        // the test only needs both to be settled
        expect(["rejected", "fulfilled"]).toContain(query.status);
        expect(["rejected", "fulfilled"]).toContain(mutation.status);
        // the query hook that stays mounted leaves its loading state too
        await expect.element(page.getByText("mounted-settled")).toBeVisible();
        await expect
          .poll(() => r.history.location.pathname, { timeout: 10000 })
          .toBe("/login");
        expect(logout).toHaveBeenCalledTimes(1);
        // the browser reports a rejection nobody listens to after the microtask queue has run dry
        await new Promise((done) => setTimeout(done, 500));

        expect(session.callsOf("authRefresh")).toHaveLength(1);
        expect(callsAtLogout).toBeGreaterThan(-1);
        expect(session.calls).toHaveLength(callsAtLogout);
        expect(unhandled).toEqual([]);
      } finally {
        logout.mockRestore();
      }
    } finally {
      window.removeEventListener("unhandledrejection", collect);
    }
  });

  it("a refresh that finished before the second UNAUTHENTICATED answer arrives starts no second refresh, and the second query is repeated with the new token (U-UI33)", async () => {
    const first = await session.loginAs("administrator");
    session.setHandlers({
      firstProbe: [
        unauthenticated({ firstProbe: null }),
        { data: { firstProbe: "first-ok" } },
      ],
      secondProbe: [
        // answered only after the first query's refresh has stored the new token
        async () => {
          await expect
            .poll(() => authentication.getAuthToken()?.token)
            .not.toBe(first.access.token);
          return unauthenticated({ secondProbe: null });
        },
        { data: { secondProbe: "second-ok" } },
      ],
    });
    session.render({ ui: <TwoQueries /> });

    await expect.element(page.getByText("first-ok second-ok")).toBeVisible();

    expect(session.callsOf("authRefresh")).toHaveLength(1);
    const refreshed = authentication.getAuthToken()?.token;
    expect(refreshed).not.toBe(first.access.token);
    expect(session.callsOf("secondProbe")[0].authorization).toBe(
      `Bearer ${first.access.token}`
    );
    expect(session.callsOf("secondProbe")[1].authorization).toBe(
      `Bearer ${refreshed}`
    );
    expect(session.store.getState().user.authenticated).toBe(true);
  });

  it("two parallel UNAUTHENTICATED answers and a refused refresh cause one authRefresh and one logout (U-UI33)", async () => {
    session.setHandlers({
      firstProbe: unauthenticated({ firstProbe: null }),
      secondProbe: unauthenticated({ secondProbe: null }),
      authRefresh: REFRESH_REFUSED,
    });
    await session.loginAs("administrator");
    const logout = vi.spyOn(user, "logout");
    try {
      session.render({ ui: <TwoQueriesWhileLoggedIn /> });

      await expect
        .element(page.getByText("logged-out"), { timeout: 10000 })
        .toBeVisible();

      expect(session.callsOf("authRefresh")).toHaveLength(1);
      expect(session.callsOf("firstProbe")).toHaveLength(1);
      expect(session.callsOf("secondProbe")).toHaveLength(1);
      expect(logout).toHaveBeenCalledTimes(1);
      expect(session.store.getState().user.authenticated).toBe(false);
      expect(localStorage.getItem("loginStatus")).toBe("logged-out");
    } finally {
      logout.mockRestore();
    }
  });

  it("a query for data anonymous callers may read, answered UNAUTHENTICATED because of a stale token, causes one refresh and is repeated (U-UI31)", async () => {
    session.setHandlers({
      firstProbe: [
        unauthenticated({ firstProbe: null }),
        { data: { firstProbe: "first-ok" } },
      ],
    });
    const first = await session.loginAs("editor");
    session.render({ ui: <OneQuery /> });

    await expect.element(page.getByText("first-ok")).toBeVisible();

    expect(session.callsOf("authRefresh")).toHaveLength(1);
    const probes = session.callsOf("firstProbe");
    expect(probes).toHaveLength(2);
    expect(probes[0].authorization).toBe(`Bearer ${first.access.token}`);
    expect(probes[1].authorization).toBe(
      `Bearer ${authentication.getAuthToken()?.token}`
    );
    expect(session.store.getState().user.authenticated).toBe(true);
  });

  it("two parallel queries answered UNAUTHENTICATED cause one authRefresh, and the user stays logged in (U-UI33)", async () => {
    session.setHandlers({
      firstProbe: [
        unauthenticated({ firstProbe: null }),
        { data: { firstProbe: "first-ok" } },
      ],
      secondProbe: [
        unauthenticated({ secondProbe: null }),
        { data: { secondProbe: "second-ok" } },
      ],
    });
    await session.loginAs("administrator");
    session.render({ ui: <TwoQueries /> });

    await expect.element(page.getByText("first-ok second-ok")).toBeVisible();

    expect(session.callsOf("authRefresh")).toHaveLength(1);
    expect(session.store.getState().user.authenticated).toBe(true);
  });

  it("a timer refresh in flight and an UNAUTHENTICATED answer share one authRefresh, and the user stays logged in (U-UI33)", async () => {
    let release!: () => void;
    const gate = new Promise<void>((ok) => {
      release = ok;
    });
    session.setHandlers({
      firstProbe: [
        unauthenticated({ firstProbe: null }),
        { data: { firstProbe: "first-ok" } },
      ],
      authRefresh: async () => {
        await gate;
        return (
          userHandlers({ role: "administrator" })
            .authRefresh as AuthRefreshHandler
        )({});
      },
    });
    const first = await session.loginAs("administrator");

    // the refresh the timer starts shortly before the token expires
    const timer = user.refreshToken();
    await expect.poll(() => session.callsOf("authRefresh").length).toBe(1);
    session.render({ ui: <OneQuery /> });
    await expect.poll(() => session.callsOf("firstProbe").length).toBe(1);
    release();
    await timer;

    await expect.element(page.getByText("first-ok")).toBeVisible();
    expect(session.callsOf("authRefresh")).toHaveLength(1);
    expect(session.callsOf("firstProbe")[1].authorization).toBe(
      `Bearer ${authentication.getAuthToken()?.token}`
    );
    expect(authentication.getAuthToken()?.token).not.toBe(first.access.token);
    expect(session.store.getState().user.authenticated).toBe(true);
  });

  it("one operation answered FORBIDDEN shows an error and keeps the session (U-UI34)", async () => {
    session.setHandlers({ users: [forbidden({ users: null })] });
    await session.loginAs("administrator");
    const r = session.render({ route: "/users" });

    await expect
      .element(
        page.getByText(
          "Something went wrong and the needed information could not be loaded.",
          { exact: false }
        ),
        BUG_ASSERT
      )
      .toBeVisible();

    expect(session.store.getState().user.authenticated).toBe(true);
    expect(r.history.location.pathname).toBe("/users");
    expect(authentication.getAuthToken()).not.toBeNull();
  });

  it("a mutation answered with HTTP 500 is sent once, not retried (U-UI35)", async () => {
    session.setHandlers({ authPasswordRequest: httpAnswer(500) });
    session.render({ route: "/forgot-password" });
    await userEvent.type(
      page.getByRole("textbox", { name: "Email Address" }),
      "editor@test.local"
    );

    await page
      .getByRole("button", { name: "Request reset link", exact: true })
      .click();

    // the page shows its form error once the link has given up (after the retries, if any)
    await expect
      .element(
        page.getByText("The reset request has failed. Please try again."),
        { timeout: 10000 }
      )
      .toBeVisible();
    expect(session.callsOf("authPasswordRequest")).toHaveLength(1);
  });

  for (const status of NOT_RETRIED) {
    it(`a query answered with HTTP ${status} is sent once, not retried (U-UI35)`, async () => {
      session.setHandlers({ firstProbe: httpAnswer(status) });
      await session.loginAs("administrator");
      session.render({ ui: <OneQuery /> });

      await expect
        .element(page.getByText("query-failed"), { timeout: 10000 })
        .toBeVisible();
      expect(session.callsOf("firstProbe")).toHaveLength(1);
    });
  }

  it("a query answered with HTTP 503 is retried (U-UI35)", async () => {
    session.setHandlers({
      firstProbe: [httpAnswer(503), { data: { firstProbe: "first-ok" } }],
    });
    await session.loginAs("administrator");
    session.render({ ui: <OneQuery /> });

    await expect
      .element(page.getByText("first-ok"), { timeout: 10000 })
      .toBeVisible();
    expect(session.callsOf("firstProbe")).toHaveLength(2);
  });

  it("a mutation answered with HTTP 503 is sent once, not retried (U-UI35)", async () => {
    session.setHandlers({ authPasswordRequest: httpAnswer(503) });
    session.render({ route: "/forgot-password" });
    await userEvent.type(
      page.getByRole("textbox", { name: "Email Address" }),
      "editor@test.local"
    );

    await page
      .getByRole("button", { name: "Request reset link", exact: true })
      .click();

    await expect
      .element(
        page.getByText("The reset request has failed. Please try again."),
        { timeout: 10000 }
      )
      .toBeVisible();
    expect(session.callsOf("authPasswordRequest")).toHaveLength(1);
  });

  describe("under StrictMode", () => {
    it("an UNAUTHENTICATED answer leads to one authRefresh, and the query is repeated with the new token (U-UI31)", async () => {
      session.setHandlers({ users: [unauthenticated({ users: null })] });
      const first = await session.loginAs("administrator");
      session.render({ route: "/users", strict: true });

      await expect.element(page.getByText("seven@test.local")).toBeVisible();
      expect(session.callsOf("authRefresh")).toHaveLength(1);
      expect(session.lastCall("authRefresh")?.variables).toEqual({
        scope: "backend",
      });
      const users = session.callsOf("users");
      expect(users).toHaveLength(2);
      expect(users[0].authorization).toBe(`Bearer ${first.access.token}`);
      const refreshed = authentication.getAuthToken()?.token;
      expect(refreshed).not.toBe(first.access.token);
      expect(users[1].authorization).toBe(`Bearer ${refreshed}`);
      expect(session.store.getState().user.authenticated).toBe(true);
    });

    it("a timer refresh in flight and an UNAUTHENTICATED answer share one authRefresh, and the user stays logged in (U-UI33)", async () => {
      let release!: () => void;
      const gate = new Promise<void>((ok) => {
        release = ok;
      });
      session.setHandlers({
        firstProbe: [
          unauthenticated({ firstProbe: null }),
          { data: { firstProbe: "first-ok" } },
        ],
        authRefresh: async () => {
          await gate;
          return (
            userHandlers({ role: "administrator" })
              .authRefresh as AuthRefreshHandler
          )({});
        },
      });
      const first = await session.loginAs("administrator");

      // the refresh the timer starts shortly before the token expires
      const timer = user.refreshToken();
      await expect.poll(() => session.callsOf("authRefresh").length).toBe(1);
      session.render({ ui: <OneQuery />, strict: true });
      await expect.poll(() => session.callsOf("firstProbe").length).toBe(1);
      release();
      await timer;

      await expect.element(page.getByText("first-ok")).toBeVisible();
      expect(session.callsOf("authRefresh")).toHaveLength(1);
      expect(session.callsOf("firstProbe")[1].authorization).toBe(
        `Bearer ${authentication.getAuthToken()?.token}`
      );
      expect(authentication.getAuthToken()?.token).not.toBe(first.access.token);
      expect(session.store.getState().user.authenticated).toBe(true);
    });
  });
});

/** What the link chain does with failed requests today (the contract the Apollo upgrade must keep). */
describe("Apollo link chain: which failures are retried", () => {
  const session = useSessionMode({
    fallback: userHandlers({
      list: [userListItem({ id: 7, email: "seven@test.local" })],
    }),
  });

  for (const status of [400, 403, 404]) {
    it(`a query answered with HTTP ${status} is sent once, not retried, and ends in its error state (AD-A1)`, async () => {
      session.setHandlers({ firstProbe: httpAnswer(status) });
      await session.loginAs("administrator");
      session.render({ ui: <OneQuery /> });

      await expect
        .element(page.getByText("query-failed"), { timeout: 10000 })
        .toBeVisible();
      // a retry would come after the first delay (500 ms or more): give it the time to show up
      await new Promise((done) => setTimeout(done, 1500));
      expect(session.callsOf("firstProbe")).toHaveLength(1);
      expect(session.store.getState().user.authenticated).toBe(true);
    });
  }

  it("a login answered with HTTP 429 shows the form error and stays on /login (AD-A2)", async () => {
    session.setHandlers({
      authLogin: httpAnswer(429, {
        errors: [
          {
            message: "Too many requests, please try again later",
            extensions: { code: "TOO_MANY_REQUESTS" },
          },
        ],
      }),
    });
    const r = session.render({ route: "/login" });

    await userEvent.type(
      page.getByRole("textbox", { name: "Email Address" }),
      "editor@test.local"
    );
    await userEvent.type(
      page.elementLocator(document.getElementById("password") as HTMLElement),
      "a-password"
    );
    await page.getByRole("button", { name: "Login", exact: true }).click();

    await expect
      .element(page.getByText("The login failed. Please try again."), {
        timeout: 20000,
      })
      .toBeVisible();
    expect(r.history.location.pathname).toBe("/login");
    expect(session.store.getState().user.authenticated).toBe(false);
  });

  it("a login answered with HTTP 429 is sent once, not retried (AD-A2)", async () => {
    session.setHandlers({
      authLogin: httpAnswer(429, {
        errors: [
          {
            message: "Too many requests, please try again later",
            extensions: { code: "TOO_MANY_REQUESTS" },
          },
        ],
      }),
    });
    session.render({ route: "/login" });

    await userEvent.type(
      page.getByRole("textbox", { name: "Email Address" }),
      "editor@test.local"
    );
    await userEvent.type(
      page.elementLocator(document.getElementById("password") as HTMLElement),
      "a-password"
    );
    await page.getByRole("button", { name: "Login", exact: true }).click();

    // the page shows its form error once the link has given up (after the retries, if any)
    await expect
      .element(page.getByText("The login failed. Please try again."), {
        timeout: 20000,
      })
      .toBeVisible();
    expect(session.callsOf("authLogin")).toHaveLength(1);
  });

  it("a query whose first attempt fails with a network error is retried once and then shows its data (AD-A3)", async () => {
    session.setHandlers({
      firstProbe: [
        () => {
          throw new TypeError("Failed to fetch");
        },
        { data: { firstProbe: "first-ok" } },
      ],
    });
    await session.loginAs("administrator");
    session.render({ ui: <OneQuery /> });

    await expect
      .element(page.getByText("first-ok"), { timeout: 10000 })
      .toBeVisible();
    expect(session.callsOf("firstProbe")).toHaveLength(2);
    expect(session.store.getState().user.authenticated).toBe(true);
  });

  it("a query whose attempts all fail with a network error is sent 3 times, then ends in its error state (AD-A3)", async () => {
    session.setHandlers({
      firstProbe: () => {
        throw new TypeError("Failed to fetch");
      },
    });
    await session.loginAs("administrator");
    session.render({ ui: <OneQuery /> });

    await expect
      .element(page.getByText("query-failed"), { timeout: 20000 })
      .toBeVisible();
    await new Promise((done) => setTimeout(done, 1500));
    expect(session.callsOf("firstProbe")).toHaveLength(3);
  });

  for (const status of [408, 429, 502, 504]) {
    it(`a query answered with HTTP ${status} is retried (U-UI35)`, async () => {
      session.setHandlers({
        firstProbe: [httpAnswer(status), { data: { firstProbe: "first-ok" } }],
      });
      await session.loginAs("administrator");
      session.render({ ui: <OneQuery /> });

      await expect
        .element(page.getByText("first-ok"), { timeout: 10000 })
        .toBeVisible();
      expect(session.callsOf("firstProbe")).toHaveLength(2);
    });
  }

  for (const status of [401, 505]) {
    it(`a query answered with HTTP ${status} is sent once, not retried (U-UI35)`, async () => {
      session.setHandlers({ firstProbe: httpAnswer(status) });
      await session.loginAs("administrator");
      session.render({ ui: <OneQuery /> });

      await expect
        .element(page.getByText("query-failed"), { timeout: 10000 })
        .toBeVisible();
      expect(session.callsOf("firstProbe")).toHaveLength(1);
    });
  }

  it("a mutation whose request fails with a network error is sent once, not retried (U-UI35)", async () => {
    session.setHandlers({
      authPasswordRequest: () => {
        throw new TypeError("Failed to fetch");
      },
    });
    session.render({ route: "/forgot-password" });
    await userEvent.type(
      page.getByRole("textbox", { name: "Email Address" }),
      "editor@test.local"
    );

    await page
      .getByRole("button", { name: "Request reset link", exact: true })
      .click();

    await expect
      .element(
        page.getByText("The reset request has failed. Please try again."),
        { timeout: 10000 }
      )
      .toBeVisible();
    expect(session.callsOf("authPasswordRequest")).toHaveLength(1);
  });

  for (const status of [502, 504]) {
    it(`a mutation answered with HTTP ${status} is sent once, not retried (U-UI35)`, async () => {
      session.setHandlers({ authPasswordRequest: httpAnswer(status) });
      session.render({ route: "/forgot-password" });
      await userEvent.type(
        page.getByRole("textbox", { name: "Email Address" }),
        "editor@test.local"
      );

      await page
        .getByRole("button", { name: "Request reset link", exact: true })
        .click();

      await expect
        .element(
          page.getByText("The reset request has failed. Please try again."),
          { timeout: 10000 }
        )
        .toBeVisible();
      expect(session.callsOf("authPasswordRequest")).toHaveLength(1);
    });
  }

  it("a query answered with HTTP 429 and Retry-After 2 is sent again only after 2 seconds", async () => {
    const sentAt: number[] = [];
    session.setHandlers({
      firstProbe: [
        () => {
          sentAt.push(performance.now());
          return httpAnswer(429, "", { "Retry-After": "2" });
        },
        () => {
          sentAt.push(performance.now());
          return { data: { firstProbe: "first-ok" } } as never;
        },
      ],
    });
    await session.loginAs("administrator");
    session.render({ ui: <OneQuery /> });

    await expect
      .element(page.getByText("first-ok"), { timeout: 10000 })
      .toBeVisible();
    expect(session.callsOf("firstProbe")).toHaveLength(2);
    expect(sentAt[1] - sentAt[0]).toBeGreaterThanOrEqual(1900);
  });

  it("a query answered with HTTP 429 and a Retry-After above 20 seconds is sent once", async () => {
    session.setHandlers({
      firstProbe: httpAnswer(429, "", { "Retry-After": "21" }),
    });
    await session.loginAs("administrator");
    session.render({ ui: <OneQuery /> });

    await expect
      .element(page.getByText("query-failed"), { timeout: 10000 })
      .toBeVisible();
    expect(session.callsOf("firstProbe")).toHaveLength(1);
  });
});

/** What the retry link reads from the Retry-After header of an answer: a wait in ms, or nothing for an unreadable value. */
describe("Retry-After header", () => {
  const answered = (value: string) =>
    new ServerError("HTTP 429", {
      response: new Response("", {
        status: 429,
        headers: { "Retry-After": value },
      }),
      bodyText: "",
    });

  it("seconds are read as a wait in milliseconds", () => {
    expect(retryAfterOf(answered("2"))).toBe(2000);
    expect(retryAfterOf(answered("0"))).toBe(0);
  });

  it("an HTTP date is read as the wait until then", () => {
    const wait = retryAfterOf(
      answered(new Date(Date.now() + 5000).toUTCString())
    );
    expect(wait).toBeGreaterThan(3000);
    expect(wait).toBeLessThanOrEqual(5000);
  });

  for (const value of ["1.5", "-1", "12/31/2999", "soon", "2 seconds", ""]) {
    it(`the value "${value}" is not a wait: it counts as absent`, () => {
      expect(retryAfterOf(answered(value))).toBeUndefined();
    });
  }

  it("an answer without the header and an error without an answer give no wait", () => {
    expect(
      retryAfterOf(
        new ServerError("HTTP 503", {
          response: new Response("", { status: 503 }),
          bodyText: "",
        })
      )
    ).toBeUndefined();
    expect(retryAfterOf(new TypeError("Failed to fetch"))).toBeUndefined();
  });
});

/**
 * The refresh mutation is the one mutation that is retried (owner decision; docs/rules/admin-app.md, "Client retries"): when the API most likely never saw the
 * request – a network error without an answer, or HTTP 503 – and only within the query limits (3 sends, Retry-After up
 * to 20 s). A 502 or 504 may come after the API rotated the refresh token, so a retry would send a dead token.
 */
for (const strict of [false, true]) {
  describe(
    strict
      ? "Apollo link chain: retry of authRefresh, under StrictMode"
      : "Apollo link chain: retry of authRefresh",
    () => {
      const session = useSessionMode({
        fallback: userHandlers({
          list: [userListItem({ id: 7, email: "seven@test.local" })],
        }),
      });

      const networkError = () => {
        throw new TypeError("Failed to fetch");
      };

      // the spies of one test must not count the calls of the next
      afterEach(() => {
        vi.restoreAllMocks();
      });

      /** Logs in, lets the users query answer UNAUTHENTICATED once, and counts logins and logouts from then on. */
      const startWith = async (authRefresh: unknown) => {
        session.setHandlers({
          users: [unauthenticated({ users: null })],
          authRefresh,
        } as never);
        await session.loginAs("administrator");
        const login = vi.spyOn(user, "login");
        const logout = vi.spyOn(user, "logout");
        return { login, logout };
      };

      for (const [how, first] of [
        ["HTTP 503", () => httpAnswer(503)],
        ["a network error", networkError],
      ] as const) {
        it(`a refresh answered with ${how} is sent again; the second answer logs in, no logout, the query is repeated once`, async () => {
          const { login, logout } = await startWith([first]);
          session.render({ route: "/users", strict });

          // the refresh has ended one way or the other
          await expect
            .poll(() => login.mock.calls.length + logout.mock.calls.length, {
              timeout: 10000,
            })
            .toBeGreaterThan(0);
          expect(session.callsOf("authRefresh")).toHaveLength(2);
          expect(login).toHaveBeenCalledTimes(1);
          expect(logout).not.toHaveBeenCalled();
          expect(session.callsOf("users")).toHaveLength(2);
          expect(session.store.getState().user.authenticated).toBe(true);
          await expect
            .element(page.getByText("seven@test.local"))
            .toBeVisible();
        });
      }

      for (const status of [502, 504]) {
        it(`a refresh answered with HTTP ${status} is sent once, not retried, and logs out once`, async () => {
          const { logout } = await startWith(httpAnswer(status));
          const r = session.render({ route: "/users", strict });

          await expect
            .poll(() => r.history.location.pathname, { timeout: 10000 })
            .toBe("/login");
          // the logout comes after the link has delivered its last error, so the send count is final here
          expect(session.callsOf("authRefresh")).toHaveLength(1);
          expect(logout).toHaveBeenCalledTimes(1);
        });
      }

      it("a refresh whose requests all fail with a network error is sent 3 times and logs out once", async () => {
        const { login, logout } = await startWith(networkError);
        const r = session.render({ route: "/users", strict });

        await expect
          .poll(() => r.history.location.pathname, { timeout: 20000 })
          .toBe("/login");
        expect(session.callsOf("authRefresh")).toHaveLength(3);
        expect(logout).toHaveBeenCalledTimes(1);
        expect(login).not.toHaveBeenCalled();
      });

      it("a refresh answered with HTTP 503 and a Retry-After of 60 seconds is sent once and logs out once", async () => {
        const { logout } = await startWith(
          httpAnswer(503, "", { "Retry-After": "60" })
        );
        const r = session.render({ route: "/users", strict });

        await expect
          .poll(() => r.history.location.pathname, { timeout: 10000 })
          .toBe("/login");
        expect(session.callsOf("authRefresh")).toHaveLength(1);
        expect(logout).toHaveBeenCalledTimes(1);
      });
    }
  );
}
