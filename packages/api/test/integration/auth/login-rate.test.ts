/**
 * Brute-force protection on login. Target: after 10 wrong passwords for one account, the
 * 11th attempt within the same minute is refused, even with the correct password.
 *
 * Own file: once a limiter exists, its state lives in the API process of this file and must
 * not throttle the other auth tests. The requests run back to back inside one real window
 * (the limiter's timers do not follow a faked clock).
 */
import { describe, expect, it } from "vitest";
import { getFactories } from "../../support/db";
import { startTestApi } from "../../support/api";
import { AUTH_LOGIN, accessTokenOf } from "./documents";

describe("login brute-force protection", () => {
  it("[BUG] S9 after 10 wrong passwords the 11th login attempt is refused even with the correct password", async () => {
    const api = await startTestApi();
    const password = "correct-horse-battery";
    const victim = await getFactories().user({ role: "editor", password });

    const started = Date.now();
    for (let i = 1; i <= 10; i += 1) {
      const wrong = await api.gql(AUTH_LOGIN, { scope: "backend", email: victim.email, password: `wrong-${i}` });
      expect(accessTokenOf(wrong)).toBeUndefined();
    }
    const eleventh = await api.gql(AUTH_LOGIN, { scope: "backend", email: victim.email, password });
    expect(Date.now() - started).toBeLessThan(60_000);

    expect(accessTokenOf(eleventh)).toBeUndefined();
  });
});
