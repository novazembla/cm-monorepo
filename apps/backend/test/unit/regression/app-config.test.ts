/**
 * The admin app's config (`config/config.ts`) merges the built-in defaults with the
 * app settings in `config/tmpappconfig.ts`; the list screens read `defaultPageSize` from it.
 * Leaf imports only (the `~/config` barrel pulls in the UI stack).
 */
import { describe, expect, it } from "vitest";
import { config, getAppConfig } from "~/config/config";
import { appConfig } from "~/config/tmpappconfig";

describe("admin app config", () => {
  it("defaultPageSize is the value set in tmpappconfig", () => {
    expect(appConfig.defaultPageSize).toBe(30);
    expect(config.defaultPageSize).toBe(appConfig.defaultPageSize);
    expect(getAppConfig().defaultPageSize).toBe(appConfig.defaultPageSize);
  });
});
