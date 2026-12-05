/**
 * `updateApiConfig` merges the site config (`packages/api/test/fixtures/site-config/culturemap.js`) into the API config.
 * Each test loads a fresh config module, so no state leaks between tests.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiConfigOverwrite } from "../../../src/config";

const freshConfig = async () => import("../../../src/config");

beforeEach(() => {
  vi.resetModules();
});

describe("updateApiConfig", () => {
  it("overrides a scalar and a nested object key", async () => {
    const config = await freshConfig();
    config.updateApiConfig({
      geoCodingProvider: { autocomplete: "here", import: "komoot" },
    } as ApiConfigOverwrite);
    expect(config.getApiConfig().geoCodingProvider).toEqual({
      autocomplete: "here",
      import: "komoot",
    });
  });

  it("an array from the site config replaces the default array (no duplicates)", async () => {
    const config = await freshConfig();
    expect(config.getApiConfig().geoCodingRegions).toEqual(["DEU"]);

    config.updateApiConfig({
      geoCodingRegions: ["DEU", "GBR"],
    } as ApiConfigOverwrite);
    expect(config.getApiConfig().geoCodingRegions).toEqual(["DEU", "GBR"]);
  });

  it("the real site config yields geoCodingRegions without duplicates", async () => {
    const config = await freshConfig();
    const site = await import("../../fixtures/site-config/culturemap.js");
    config.updateApiConfig(site.default as ApiConfigOverwrite);
    expect(config.getApiConfig().geoCodingRegions).toEqual(["DEU", "GBR"]);
  });

  it("the top-level defaultPageSize of the site config sets the list page size", async () => {
    const config = await freshConfig();
    config.updateApiConfig({ defaultPageSize: 20 } as ApiConfigOverwrite);
    expect(config.getApiConfig().db.defaultPageSize).toBe(20);
  });

  it("top-level privateJSONDataKeys of the site config add to the built-in private keys (password and fullText stay)", async () => {
    const config = await freshConfig();
    config.updateApiConfig({
      privateJSONDataKeys: {
        all: ["secretA"],
        event: ["secretB"],
        user: ["secretC"],
      },
    } as ApiConfigOverwrite);
    const keys = config.getApiConfig().db.privateJSONDataKeys;
    expect(keys.all).toEqual(["password", "secretA"]);
    expect(keys.event).toEqual(["fullText", "secretB"]);
    expect(keys.user).toEqual(["password", "fullText", "secretC"]);
    expect(keys.location).toEqual(["fullText"]);
  });

  it("merging the same site config twice leaves each private key list without duplicates", async () => {
    const config = await freshConfig();
    const site = {
      privateJSONDataKeys: { all: ["password", "test1"], event: ["test3"] },
    } as ApiConfigOverwrite;
    config.updateApiConfig(site);
    config.updateApiConfig(site);
    const keys = config.getApiConfig().db.privateJSONDataKeys;
    expect(keys.all).toEqual(["password", "test1"]);
    expect(keys.event).toEqual(["fullText", "test3"]);
  });
});
