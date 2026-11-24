/**
 * Users round smoke (node `unit` project): which admin-app session modules load without a browser.
 * - `services/user.ts` does NOT load in node: its imports reach `~/config` → `config/settings.ts` → the map
 *   components → leaflet, which reads `window` at module load. Session-service cases therefore live in the browser
 *   project (session mode, apps/backend/test/support/session.tsx).
 * - `services/authentication.ts` loads in node, and the fake tokens of apps/backend/test/support/tokens.ts decode
 *   through its `getTokenPayload`.
 *
 * Targets:
 * - apps/backend/src/services/user.ts › (module load)
 * - apps/backend/src/services/authentication.ts › getTokenPayload
 */
import { expect, it } from "vitest";
import { fakeAuthTokens } from "../../support/tokens";

it("services/user.ts cannot be imported in the node unit project (leaflet needs window at load)", async () => {
  await expect(import("~/services/user")).rejects.toThrow(
    /window is not defined/
  );
  // a cold transform of the whole import chain can take about 5 s (FLAKE-5, owner approval)
}, 20_000);

it("services/authentication.ts loads in node and getTokenPayload accepts the fake tokens", async () => {
  const { getTokenPayload } = await import("~/services/authentication");
  const t = fakeAuthTokens("contributor");

  expect(getTokenPayload(t.access)?.user).toMatchObject({
    id: 3,
    role: "contributor",
  });
  expect(
    getTokenPayload(fakeAuthTokens("contributor", { expired: true }).access)
  ).toBeNull();
});
