/**
 * Users round smoke: `setPublicRegistration` switches `enablePublicRegistration` of the running API per test and
 * restores it. Both values are tried on `userSignup`. The value of the site config (`packages/api/test/fixtures/site-config/culturemap.js`)
 * is `false`, so a test that does not switch sees a refused signup.
 */
import type { SignupData } from "../auth/types";
import { describe, expect, it } from "vitest";
import { userSignupMutationGQL } from "@culturemap/core";
import { startTestApi } from "../../support/api";
import { testDb } from "../../support/db";
import { setPublicRegistration } from "../../support/public-registration";

const signupVars = (email: string) => ({
  scope: "backend",
  firstName: "New",
  lastName: "Person",
  email,
  password: "a-long-password-1",
  acceptedTerms: true,
});
const registrationFlag = async () =>
  (await import("../../../src/config")).getApiConfig().enablePublicRegistration;

describe("setPublicRegistration smoke", () => {
  it("the site config closes public registration: userSignup is refused and creates no user", async () => {
    const api = await startTestApi();
    expect(await registrationFlag()).toBe(false);

    const res = await api.gql<SignupData>(
      userSignupMutationGQL,
      signupVars("closed@example.test")
    );
    expect(res.data).toBeNull();
    // measured: a closed signup is answered through formatError's "Not authorized" branch, not as "Access Denied"
    expect(res.errors?.map((e) => [e.message, e.extensions?.code])).toEqual([
      ["Not authorized", "UNAUTHENTICATED"],
    ]);
    expect(
      await testDb().user.count({ where: { email: "closed@example.test" } })
    ).toBe(0);
  });

  it("switched on, userSignup creates a user with role user and answers with tokens and the refresh cookie", async () => {
    const api = await startTestApi();
    await setPublicRegistration(true);
    expect(await registrationFlag()).toBe(true);

    const res = await api.gql<SignupData>(
      userSignupMutationGQL,
      signupVars("open@example.test")
    );
    expect(res.errors).toBeUndefined();
    expect(res.data?.userSignup?.tokens?.access?.token).toBeTruthy();
    expect(res.setCookie.some((c) => c.startsWith("refreshToken="))).toBe(true);
    const row = await testDb().user.findUnique({
      where: { email: "open@example.test" },
    });
    expect(row).toMatchObject({
      role: "user",
      emailVerified: false,
      acceptedTerms: true,
    });
  });

  it("the switch is undone after the previous test: the flag is false again and signup is refused", async () => {
    const api = await startTestApi();
    expect(await registrationFlag()).toBe(false);
    const res = await api.gql<SignupData>(
      userSignupMutationGQL,
      signupVars("again@example.test")
    );
    expect(res.data).toBeNull();
    expect(res.errors).toBeTruthy();
  });

  it("switching on and off again inside one test works", async () => {
    const api = await startTestApi();
    await setPublicRegistration(true);
    await setPublicRegistration(false);
    expect(await registrationFlag()).toBe(false);
    const res = await api.gql<SignupData>(
      userSignupMutationGQL,
      signupVars("off@example.test")
    );
    expect(res.data).toBeNull();
  });
});
