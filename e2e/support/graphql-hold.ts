/**
 * Hold the answer of chosen GraphQL requests of the SPA (`page.route` on the API's /graphql) until the spec releases them,
 * so a screen can be pictured in its loading state. Every request of the operation is held while the hold is active; after
 * `release()` the held requests and all later ones go to the real API untouched.
 *
 *   const hold = await holdGraphql(page, "settings");
 *   await sidebarLink(page, "Settings").click();
 *   await hold.reached;                 // the request has arrived and is held
 *   await expect(page).toHaveScreenshot(…);
 *   hold.release();                     // the screen loads
 *
 * The operation name is the `operationName` of the POST body (the name of the query in the SPA's source).
 */
import type { Page, Route } from "@playwright/test";
import { API_URL } from "../paths";

export interface GraphqlHold {
  /** Resolves when the first request of the operation is being held. */
  reached: Promise<void>;
  /** Lets every held request, and all later ones, through to the API. */
  release(): void;
}

export async function holdGraphql(
  page: Page,
  operation: string
): Promise<GraphqlHold> {
  let released = false;
  let markReached!: () => void;
  const reached = new Promise<void>((resolve) => (markReached = resolve));
  const waiting: Route[] = [];
  await page.route(`${API_URL}/graphql`, async (route) => {
    const request = route.request();
    let name: string | undefined;
    try {
      name =
        request.method() === "POST"
          ? request.postDataJSON()?.operationName
          : undefined;
    } catch {
      name = undefined;
    }
    if (released || name !== operation) return route.fallback();
    waiting.push(route);
    markReached();
  });
  return {
    reached,
    release() {
      released = true;
      for (const route of waiting.splice(0)) void route.fallback();
    },
  };
}
