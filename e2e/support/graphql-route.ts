/**
 * Answer chosen GraphQL requests of the SPA with a fixed JSON body and count every request per operation name
 * (`page.route` on the API's /graphql). Everything else goes to the real API untouched. The e2e API cannot be
 * controlled per spec (it runs inside the webServer), so session cases force the answer here and let `authRefresh`
 * reach the real API.
 *
 *   import { routeGraphql, unauthenticated, forbidden } from "../../support/graphql-route";
 *   const gql = await routeGraphql(page, [{ operation: "locations", on: [1], body: unauthenticated() }]);   // the 1st `locations` request
 *   await loginWithSession(page, "editor");        // login-race-safe: the refresh row exists, so the real authRefresh works
 *   await page.getByRole("link", { name: "Locations" }).first().click();
 *   await expect.poll(() => gql.count("authRefresh")).toBe(1);     // exactly one real authRefresh
 *   gql.count("locations")                          // 2: the forced answer and the repeat
 *   gql.counts()                                    // { operationName: n, … } of all requests seen
 *   gql.requests("authRefresh")                     // [{ n, variables, forced }]
 *
 * Rules: `on` lists the 1-based request numbers of that operation to answer (default `[1]`; `"all"` answers every one).
 * `onlyFirstToken: true` answers only requests that carry the Bearer token of the first POST the route saw, as the real API
 * would (it accepts the token a refresh returned): a request sent after the refresh goes to the real API.
 * `body` is the whole response JSON; `status` defaults to 200 (the API answers GraphQL errors with 200). Use `unauthenticated(data)`
 * and `forbidden(data)` for the exact bodies the API sends: `data` is `null` for operations whose field is non-null (`userProfileRead`)
 * and `{ <field>: null }` for nullable fields (`users`), as the real answers (measured through the API, see the e2e smoke).
 * Only POST requests count; the CORS preflight is answered by the browser/Playwright and is not counted. `page.unroute` is not
 * needed: routes die with the page.
 */
import type { Page, Route } from "@playwright/test";
import { API_URL } from "../paths";

export interface GraphqlRule {
  /** `operationName` of the request, e.g. "locations", "authRefresh". */
  operation: string;
  /** 1-based request numbers of this operation to answer, or "all". Default `[1]`. */
  on?: number[] | "all";
  body: unknown;
  status?: number;
  /** Answer only requests carrying the Bearer token of the first POST seen (the token before any refresh). */
  onlyFirstToken?: boolean;
}

export interface GraphqlRequestLog {
  /** Which request of this operation it was (1-based). */
  n: number;
  variables: unknown;
  /** Answered by a rule instead of the real API. */
  forced: boolean;
}

export interface GraphqlRoute {
  count(operation: string): number;
  counts(): Record<string, number>;
  requests(operation: string): GraphqlRequestLog[];
}

/** The answer of the API when only the refresh token is valid: the admin app refreshes on exactly this message. */
export const UNAUTHENTICATED_ERROR = {
  message: "Authentication failed (maybe refresh)",
  extensions: { code: "UNAUTHENTICATED" },
};
/** The answer of the API when the caller lacks the permission (also anonymous callers). */
export const FORBIDDEN_ERROR = {
  message: "Access Denied",
  extensions: { code: "FORBIDDEN" },
};

export const unauthenticated = (data: unknown = null) => ({
  errors: [UNAUTHENTICATED_ERROR],
  data,
});
export const forbidden = (data: unknown = null) => ({
  errors: [FORBIDDEN_ERROR],
  data,
});

const operationNameOf = (post: {
  operationName?: string;
  query?: string;
}): string =>
  post.operationName ??
  /\b(?:query|mutation)\s+(\w+)/.exec(post.query ?? "")?.[1] ??
  "(anonymous)";

export async function routeGraphql(
  page: Page,
  rules: GraphqlRule[]
): Promise<GraphqlRoute> {
  const seen = new Map<string, GraphqlRequestLog[]>();
  let firstToken: string | undefined;
  await page.route(`${API_URL}/graphql`, async (route: Route) => {
    const request = route.request();
    if (request.method() !== "POST") return route.continue();
    let post: { operationName?: string; query?: string; variables?: unknown } =
      {};
    try {
      post = request.postDataJSON() ?? {};
    } catch {
      return route.continue();
    }
    const authorization = request.headers().authorization;
    if (firstToken === undefined) firstToken = authorization ?? "";
    const operation = operationNameOf(post);
    const log = seen.get(operation) ?? [];
    seen.set(operation, log);
    const n = log.length + 1;
    const rule = rules.find(
      (r) =>
        r.operation === operation &&
        (r.on === "all" || (r.on ?? [1]).includes(n)) &&
        (!r.onlyFirstToken || (authorization ?? "") === firstToken)
    );
    log.push({ n, variables: post.variables, forced: Boolean(rule) });
    if (!rule) return route.continue();
    const origin = request.headers().origin;
    return route.fulfill({
      status: rule.status ?? 200,
      contentType: "application/json",
      headers: origin
        ? {
            "access-control-allow-origin": origin,
            "access-control-allow-credentials": "true",
          }
        : {},
      body: JSON.stringify(rule.body),
    });
  });
  return {
    count: (operation) => seen.get(operation)?.length ?? 0,
    counts: () => Object.fromEntries([...seen].map(([k, v]) => [k, v.length])),
    requests: (operation) => [...(seen.get(operation) ?? [])],
  };
}
