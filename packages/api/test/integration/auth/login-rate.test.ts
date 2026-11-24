/**
 * Brute-force protection on login: after 10 wrong passwords for one account, the 11th attempt within the same
 * minute is refused, even with the correct password. The count is per e-mail address, upper and lower case alike;
 * a refused call is answered with HTTP 429, `TOO_MANY_REQUESTS` and a numeric `Retry-After`, and runs nothing.
 *
 * Own file: the limiter's state lives in the API process of this file (the production limit, 10 per minute, applies
 * here; the other test files run with a far higher one). Every test uses its own account. The requests run back to
 * back inside one real window (the limiter's timers do not follow a faked clock).
 *
 * Targets (file › function):
 * - packages/api/src/yoga/rateLimits.ts › fieldRateLimitsPlugin
 */
import { describe, expect, it } from "vitest";
import { getFactories, testDb } from "../../support/db";
import { startTestApi } from "../../support/api";
import { AUTH_LOGIN, accessTokenOf } from "./documents";

const PASSWORD = "correct-horse-battery";

const tenWrongAttempts = async (
  api: Awaited<ReturnType<typeof startTestApi>>,
  email: (i: number) => string
) => {
  for (let i = 1; i <= 10; i += 1) {
    const wrong = await api.gql(AUTH_LOGIN, {
      scope: "backend",
      email: email(i),
      password: `wrong-${i}`,
    });
    expect(accessTokenOf(wrong)).toBeUndefined();
  }
};

describe("login brute-force protection", () => {
  it("after 10 wrong passwords the 11th login attempt is refused even with the correct password", async () => {
    const api = await startTestApi({ rateLimits: "production" });
    const victim = await getFactories().user({
      role: "editor",
      password: PASSWORD,
    });

    const started = Date.now();
    await tenWrongAttempts(api, () => victim.email);
    const eleventh = await api.gql(AUTH_LOGIN, {
      scope: "backend",
      email: victim.email,
      password: PASSWORD,
    });
    expect(Date.now() - started).toBeLessThan(60_000);

    expect(accessTokenOf(eleventh)).toBeUndefined();
  });

  it("the refused attempt is answered with 429, TOO_MANY_REQUESTS and Retry-After, without data", async () => {
    const api = await startTestApi({ rateLimits: "production" });
    const victim = await getFactories().user({
      role: "editor",
      password: PASSWORD,
    });
    await tenWrongAttempts(api, () => victim.email);

    const eleventh = await api.gql(AUTH_LOGIN, {
      scope: "backend",
      email: victim.email,
      password: PASSWORD,
    });

    expect(eleventh.status).toBe(429);
    expect(eleventh.headers.get("retry-after")).toBe("60");
    expect(eleventh.errors).toEqual([
      {
        message: "Too many requests, please try again later",
        extensions: { code: "TOO_MANY_REQUESTS" },
      },
    ]);
    expect(eleventh.data).toBeUndefined();
  });

  it("upper and lower case spellings of the address share one count", async () => {
    const api = await startTestApi({ rateLimits: "production" });
    const victim = await getFactories().user({
      role: "editor",
      password: PASSWORD,
    });
    const spellings = [
      victim.email,
      victim.email.toUpperCase(),
      `${victim.email.slice(0, 1).toUpperCase()}${victim.email.slice(1)}`,
    ];

    await tenWrongAttempts(api, (i) => spellings[i % spellings.length]);
    const eleventh = await api.gql(AUTH_LOGIN, {
      scope: "backend",
      email: victim.email.toUpperCase(),
      password: PASSWORD,
    });

    expect(accessTokenOf(eleventh)).toBeUndefined();
    expect(eleventh.status).toBe(429);
  });

  it("another account is not affected by the refusals of the first", async () => {
    const api = await startTestApi({ rateLimits: "production" });
    const victim = await getFactories().user({
      role: "editor",
      password: PASSWORD,
    });
    const other = await getFactories().user({
      role: "editor",
      password: PASSWORD,
    });
    await tenWrongAttempts(api, () => victim.email);

    const ok = await api.gql(AUTH_LOGIN, {
      scope: "backend",
      email: other.email,
      password: PASSWORD,
    });

    expect(accessTokenOf(ok)).toBeTruthy();
  });

  it("eleven aliased logins in one request run no resolver", async () => {
    const api = await startTestApi({ rateLimits: "production" });
    const victim = await getFactories().user({
      role: "editor",
      password: PASSWORD,
    });
    const aliases = Array.from(
      { length: 11 },
      (_, i) =>
        `a${i}: authLogin(scope: "backend", email: "${victim.email}", password: "${PASSWORD}") { tokens { access { token } } }`
    ).join("\n");

    const res = await api.gql(`mutation { ${aliases} }`);

    expect(res.status).toBe(429);
    expect(res.data).toBeUndefined();
    expect(await testDb().token.count({ where: { userId: victim.id } })).toBe(
      0
    );
  });
});
