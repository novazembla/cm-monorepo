/**
 * Rate limit on the public `/suggestionImage` route (plan round two §4.1: 11 requests from one
 * client within one minute → at least one 429; intended limit 10 per minute).
 *
 * Alone in its file: the API instance (and so a future rate limiter's store) is per test file,
 * so other suggestion uploads cannot use up the window. All requests are sent within one real
 * window; timers are never faked.
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getFactories } from "../../support/db";
import { fixtureImages } from "../../support/images";
import { upload } from "../../support/uploads";

describe("public suggestion image upload rate", () => {
  it("eleven /suggestionImage uploads from one client within a minute get at least one 429", async () => {
    const api = await startTestApi();
    await getFactories().user({
      role: "editor",
      ownsSubmittedSuggestions: true,
    });
    const img = await fixtureImages();

    const statuses: number[] = [];
    for (let i = 0; i < 11; i += 1) {
      const res = await upload(api, "/suggestionImage", {
        file: { path: img.png, type: "image/png" },
      });
      statuses.push(res.status);
    }

    expect(statuses).toContain(429);
  }, 30_000);

  it("a refused 1 MiB upload with the file first gets a clean 429, without a socket error", async () => {
    const api = await startTestApi();
    for (let i = 0; i < 11; i += 1) {
      await upload(api, "/suggestionImage", {
        file: { content: "x", filename: "a.png", type: "image/png" },
      });
    }

    const res = await upload(api, "/suggestionImage", {
      file: {
        content: Buffer.alloc(1024 * 1024),
        filename: "big.png",
        type: "image/png",
      },
      order: "file-first",
    });

    expect(res.status).toBe(429);
  }, 30_000);
});
