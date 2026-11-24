/**
 * The upload rate limit window comes from the config the API is started with, and every started
 * API has its own counters.
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { fixtureImages } from "../../support/images";
import { upload } from "../../support/uploads";

describe("upload rate limit window", () => {
  it("the configured window is the one the limiter announces", async () => {
    // the app module is loaded before the config is set, as the real server does
    await import("../../../src/app");
    const api = await startTestApi({
      config: { uploadRateLimit: { windowSeconds: 1, public: 1 } },
    });
    const img = await fixtureImages();

    const res = await upload(api, "/suggestionImage", {
      file: { path: img.png, type: "image/png" },
    });

    expect(res.headers.get("ratelimit-policy")).toBe("1;w=1");
  });
});
