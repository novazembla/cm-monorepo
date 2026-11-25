/**
 * Pins that a password hash stored by bcrypt 5 (`$2b$`, cost 10, as `dao/user.ts` and the
 * seeds write it) still verifies with `bcrypt.compare`, the call of the login path
 * (`dao/user.ts`). Stored user passwords must keep working across a bcrypt upgrade.
 * The hash below was made once with bcrypt 5.1.1: `bcrypt.hash("pin-password", 10)`.
 */
import bcrypt from "bcrypt";
import { describe, expect, it } from "vitest";

const STORED = "$2b$10$rJJaZgWmBH6EDx4G9J5Ah.B4AiB7pgq63jboK6BEwmfORq8iN06HK";

describe("bcrypt stored hash", () => {
  it("verifies the right password against a stored $2b$10$ hash", async () => {
    expect(await bcrypt.compare("pin-password", STORED)).toBe(true);
  });

  it("rejects a wrong password against the same hash", async () => {
    expect(await bcrypt.compare("pin-passwort", STORED)).toBe(false);
  });
});
