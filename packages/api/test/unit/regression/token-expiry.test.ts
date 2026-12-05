/**
 * `tokenVerify` rejects a token whose expiry has passed and accepts one that is still valid.
 * The clock is frozen, so "one second ago" and "in one minute" are exact.
 */
import { describe, expect, it } from "vitest";
import { generateToken, tokenVerify } from "../../../src/services/serviceToken";
import { FIXED_NOW, freezeDate } from "../../support/time";

const ONE_SECOND = 1000;
const ONE_MINUTE = 60 * ONE_SECOND;

const tokenExpiringAt = (expires: Date) =>
  generateToken(
    "backend",
    { id: 7, scope: "backend" },
    "editor",
    expires,
    "access"
  );

describe("token expiry", () => {
  it("a token whose expiry was one second ago is rejected with 401", () => {
    freezeDate(FIXED_NOW);
    const token = tokenExpiringAt(new Date(FIXED_NOW.getTime() - ONE_SECOND));

    let error: { statusCode?: number } | null = null;
    try {
      tokenVerify(token);
    } catch (e) {
      error = e as { statusCode?: number };
    }
    expect(error?.statusCode).toBe(401);
  });

  it("a token that expires in one minute is accepted", () => {
    freezeDate(FIXED_NOW);
    const token = tokenExpiringAt(new Date(FIXED_NOW.getTime() + ONE_MINUTE));

    const payload = tokenVerify(token);
    expect(payload?.user).toMatchObject({ id: 7, role: "editor" });
    expect(payload?.exp).toBe((FIXED_NOW.getTime() + ONE_MINUTE) / 1000);
  });
});
