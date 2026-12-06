/**
 * The exchange of an edit link is limited per client address: the 11th call within the minute is refused with
 * HTTP 429, `TOO_MANY_REQUESTS` and a `Retry-After`, before any resolver runs, whether the link is right or
 * not. Own file: the limiter's state lives in the API process of this file (the production limit applies here).
 *
 * Targets:
 * - packages/api/src/yoga/rateLimits.ts › fieldRateLimitsPlugin
 */
import { describe, expect, it } from "vitest";
import { getFactories, testDb } from "../../support/db";
import { startTestApi } from "../../support/api";
import { apiModule } from "../../support/interleave";
import {
  SHARE_LOGIN,
  SHARE_REFRESH,
  createShareLink,
} from "../../support/share";

describe("authShareLogin rate limit", () => {
  it("the 11th login within the window is refused with 429, even with the right link, and creates no session", async () => {
    const api = await startTestApi({ rateLimits: "production" });
    const loc = await getFactories().location();
    const link = await createShareLink("Location", loc.id);

    for (let i = 0; i < 10; i += 1) {
      const wrong = await api.gql(SHARE_LOGIN, { token: "A".repeat(43) });
      expect(wrong.status).toBe(200);
      expect(wrong.errors?.[0]?.message).toBe("Invalid share link");
    }
    const eleventh = await api.gql(SHARE_LOGIN, { token: link.token });

    expect(eleventh.status).toBe(429);
    expect(eleventh.headers.get("retry-after")).toBe("60");
    expect(eleventh.errors).toEqual([
      {
        message: "Too many requests, please try again later",
        extensions: { code: "TOO_MANY_REQUESTS" },
      },
    ]);
    expect(eleventh.data).toBeUndefined();
    expect(eleventh.setCookie).toEqual([]);
    expect(await testDb().shareSession.count()).toBe(0);
  });

  it("eleven aliased logins in one request run no resolver", async () => {
    const api = await startTestApi({ rateLimits: "production" });
    const loc = await getFactories().location();
    const link = await createShareLink("Location", loc.id);
    const aliases = Array.from(
      { length: 11 },
      (_, i) => `a${i}: authShareLogin(token: "${link.token}") { recordId }`
    ).join("\n");

    const res = await api.gql(`mutation { ${aliases} }`);

    expect(res.status).toBe(429);
    expect(await testDb().shareSession.count()).toBe(0);
  });

  it("the refresh of an open session is not limited by the exchange", async () => {
    const api = await startTestApi({ rateLimits: "production" });
    const loc = await getFactories().location();
    const link = await createShareLink("Location", loc.id);
    const service = await apiModule<
      typeof import("../../../src/services/serviceShareLink")
    >("services/serviceShareLink");
    const dao =
      await apiModule<typeof import("../../../src/dao/shareLink")>(
        "dao/shareLink"
      );
    // a session made without the exchange, as the limit of this file is used up
    const value = service.shareSecretNew();
    await dao.daoShareSessionCreate(
      link.id,
      service.shareSecretHash(value),
      link.expiresAt
    );
    const cookie = `shareRefreshToken=${value}`;

    for (let i = 0; i < 15; i += 1) {
      const res = await api.gql(SHARE_REFRESH, {}, { cookie });
      expect(res.status).toBe(200);
      expect(res.errors).toBeUndefined();
    }
  });
});
