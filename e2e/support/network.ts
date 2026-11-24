/**
 * Network guard for e2e (test plan §2.4/§5). Every page in a test gets a route
 * handler on its browser context:
 *   - requests to VITE_FRONTEND_URL (http://127.0.0.1:9) are recorded and aborted,
 *   - any non-loopback request is recorded and aborted,
 *   - loopback (SPA :4498, API :4499) passes.
 *
 *   import { test, expect } from "../../support/network";   // use instead of @playwright/test
 *   test("…", async ({ page, network }) => {
 *     …
 *     expect(network.frontendRequests).toHaveLength(8);    // cache-warming calls
 *     expect(network.blocked).toEqual([]);                 // nothing external attempted
 *   });
 */
import { test as base, expect, type BrowserContext } from "@playwright/test";
import { FRONTEND_URL } from "../paths";

export interface NetworkLog {
  /** URLs of aborted requests to the frontend site. */
  frontendRequests: string[];
  /** URLs of aborted non-loopback requests. */
  blocked: string[];
}

const LOOPBACK = new Set(["127.0.0.1", "localhost", "[::1]", "::1"]);
const frontendOrigin = new URL(FRONTEND_URL).origin;

export async function installNetworkGuard(
  context: BrowserContext
): Promise<NetworkLog> {
  const log: NetworkLog = { frontendRequests: [], blocked: [] };
  await context.route("**/*", (route) => {
    const url = route.request().url();
    let u: URL;
    try {
      u = new URL(url);
    } catch {
      return route.continue();
    }
    if (u.protocol === "data:" || u.protocol === "blob:")
      return route.continue();
    if (u.origin === frontendOrigin) {
      log.frontendRequests.push(url);
      return route.abort();
    }
    if (!LOOPBACK.has(u.hostname)) {
      log.blocked.push(url);
      return route.abort();
    }
    return route.continue();
  });
  return log;
}

export const test = base.extend<{ network: NetworkLog }>({
  network: [
    async ({ context }, use) => {
      await use(await installNetworkGuard(context));
    },
    { auto: true },
  ],
});

export { expect };
