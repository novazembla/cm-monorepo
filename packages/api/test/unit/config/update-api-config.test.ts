/**
 * `updateApiConfig` merges the site config (`apps/api/culturemap.js`) into the API config.
 * Each test loads a fresh config module, so no state leaks between tests.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const freshConfig = async () => import("../../../src/config");

beforeEach(() => {
  vi.resetModules();
});

describe("updateApiConfig", () => {
  it("overrides a scalar and a nested object key", async () => {
    const config = await freshConfig();
    config.updateApiConfig({ geoCodingProvider: { autocomplete: "here", import: "komoot" } } as any);
    expect(config.getApiConfig().geoCodingProvider).toEqual({ autocomplete: "here", import: "komoot" });
  });

  it("an array from the site config replaces the default array (no duplicates)", async () => {
    const config = await freshConfig();
    expect(config.getApiConfig().geoCodingRegions).toEqual(["DEU"]);

    config.updateApiConfig({ geoCodingRegions: ["DEU", "GBR"] } as any);
    expect(config.getApiConfig().geoCodingRegions).toEqual(["DEU", "GBR"]);
  });

  it("the real site config yields geoCodingRegions without duplicates", async () => {
    const config = await freshConfig();
    const site = await import("../../../../../apps/api/culturemap.js");
    config.updateApiConfig(site.default as any);
    expect(config.getApiConfig().geoCodingRegions).toEqual(["DEU", "GBR"]);
  });

  it("[BUG] F36 the top-level defaultPageSize of the site config sets the list page size", async () => {
    const config = await freshConfig();
    config.updateApiConfig({ defaultPageSize: 20 } as any);
    expect(config.getApiConfig().db.defaultPageSize).toBe(20);
  });
});
