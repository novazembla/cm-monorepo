/**
 * Switch `enablePublicRegistration` of the running API for one test, with automatic restore.
 * `packages/api/test/fixtures/site-config/culturemap.js` sets it to `false` (owner decision); `userSignup`'s authorize reads the config per call,
 * so a switch takes effect at once and needs no new API.
 *
 *   import { setPublicRegistration } from "../../support/public-registration";
 *   const api = await startTestApi();                 // the file's first startTestApi (with { config: mail.apiConfig } in mail files)
 *   await setPublicRegistration(true);                // signup is open for this test
 *   … api.gql(userSignupMutationGQL, …) …
 *   // nothing to restore: an afterEach of this module sets the value back to what it was before the first switch
 *
 * Limits: the API must already be started (the helper throws otherwise: `startTestApi()` applies `culturemap.js` and would
 * overwrite an earlier switch). It changes only this flag of the process-wide config; other tests of the same file see
 * `false` again after each test, so a `describe`-wide switch needs a `beforeEach(() => setPublicRegistration(true))`.
 * A disabled signup is answered by `formatError` branch "Not authorized" → `AuthenticationError`, not "Access Denied".
 */
import { afterEach } from "vitest";
import type { ApiConfigOverwrite } from "../../src/config";
import { apiModule } from "./interleave";

let original: boolean | undefined;

export async function setPublicRegistration(enabled: boolean): Promise<void> {
  if (!(globalThis as { __cmTestApi?: unknown }).__cmTestApi) {
    throw new Error(
      "setPublicRegistration: start the test API first (await startTestApi()); culturemap.js is applied at its start"
    );
  }
  const config = await apiModule<typeof import("../../src/config")>("config");
  original ??= config.getApiConfig().enablePublicRegistration;
  config.updateApiConfig({
    enablePublicRegistration: enabled,
  } as ApiConfigOverwrite);
}

afterEach(async () => {
  if (original === undefined) return;
  const config = await apiModule<typeof import("../../src/config")>("config");
  config.updateApiConfig({
    enablePublicRegistration: original,
  } as ApiConfigOverwrite);
  original = undefined;
});
