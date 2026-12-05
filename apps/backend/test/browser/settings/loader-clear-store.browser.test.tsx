/**
 * SettingsLoader in the real session: the app-wide settings request is sent on start, and a logout (the
 * session gate runs one on a start without a session) clears the Apollo cache while that request is still
 * on its way. The settings and modules must still reach the store.
 *
 * Targets:
 * - apps/backend/src/components/app/SettingsLoader.tsx › SettingsLoader
 * - apps/backend/src/services/user.ts › logout
 */
import { describe, expect, it } from "vitest";
import { SettingsLoader } from "~/components/app/SettingsLoader";
import { user } from "~/services";
import {
  defaultModules,
  moduleRows,
  settingsFixture,
  settingsQueryHandler,
} from "../../support/data";
import type { GqlHandlerResult, GqlVariables } from "../../support/apollo";
import { useSessionMode } from "../../support/session";

describe("SettingsLoader and a logout", () => {
  const session = useSessionMode();

  it("settings and modules reach the store when a logout clears the cache while the request is in flight", async () => {
    let release: (() => void) | undefined;
    const held = new Promise<void>((done) => {
      release = done;
    });
    const answer = settingsQueryHandler({
      settings: settingsFixture(),
      modules: moduleRows(),
    });
    session.setHandlers({
      settings: async (variables: GqlVariables) => {
        await held;
        return (answer as (v: GqlVariables) => GqlHandlerResult)(variables);
      },
    });
    session.render({ ui: <SettingsLoader /> });
    await expect
      .poll(() => session.callsOf("settings").length)
      .toBeGreaterThan(0);

    await user.logout();
    release?.();

    await expect
      .poll(() => Object.keys(session.store.getState().modules.modules).length)
      .toBe(Object.keys(defaultModules).length);
    expect(
      Object.keys(session.store.getState().settings.settings).length
    ).toBeGreaterThan(0);
  });
});
