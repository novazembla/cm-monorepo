/**
 * The signup over the limit: answered with 429 and Retry-After, and the refused call creates no user.
 *
 * Own file: the limiter's state lives in the API process of this file (production limit, 10 signups per minute and
 * client); `mail-rate-limit.test.ts` uses up the client's count in its own process.
 *
 * Targets (file › function):
 * - packages/api/src/yoga/rateLimits.ts › fieldRateLimitsPlugin (userSignup)
 */
import type { SignupData } from "../auth/types";
import { describe, expect, it } from "vitest";
import { testDb } from "../../support/db";
import { startTestApi } from "../../support/api";
import { setPublicRegistration } from "../../support/public-registration";

const USER_SIGNUP = /* GraphQL */ `
  mutation userSignup($scope: String!, $data: UserSignupInput!) {
    userSignup(scope: $scope, data: $data) { user { id } }
  }
`;

describe("signup over the limit", () => {
  it("the refused signup creates no user and is answered with 429 and Retry-After", async () => {
    const api = await startTestApi({ rateLimits: "production" });
    await setPublicRegistration(true);
    const signup = (i: number) =>
      api.gql<SignupData>(USER_SIGNUP, {
        scope: "backend",
        data: {
          firstName: "Neu",
          lastName: `Nutzer${i}`,
          email: `refused-${i}@test.local`,
          password: "long-enough-pw-1",
          acceptedTerms: true,
        },
      });
    for (let i = 1; i <= 10; i += 1)
      expect((await signup(i)).data?.userSignup?.user?.id).toBeTruthy();

    const eleventh = await signup(11);

    expect(eleventh.status).toBe(429);
    expect(eleventh.headers.get("retry-after")).toBe("60");
    expect(
      await testDb().user.count({ where: { email: "refused-11@test.local" } })
    ).toBe(0);
  });
});
