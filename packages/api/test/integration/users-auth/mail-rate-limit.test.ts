/**
 * The rate limit of the operations that send mail: eleven requests for one address (for the verification mail: one user,
 * for the signup: one client) within a minute are not all accepted (same rule as the login limit). One test per operation.
 * The requests run back to back inside one real window; no mail capture is needed (the transport's failure is swallowed).
 *
 * Own file: the limiter's state lives in the API process of this file, which runs with the production limit (10 per minute).
 *
 * Targets (file › function):
 * - packages/api/src/schema/auth.ts › authPasswordRequest, authRequestEmailVerificationEmail
 * - packages/api/src/schema/user.ts › userSignup
 */
import type { ResultData, SignupData } from "../auth/types";
import { describe, expect, it } from "vitest";
import { getBaseline } from "../../support/db";
import { startTestApi } from "../../support/api";
import { setPublicRegistration } from "../../support/public-registration";
import { makeToken } from "../../support/tokens";
import {
  AUTH_PASSWORD_REQUEST,
  AUTH_REQUEST_VERIFICATION,
} from "../auth/documents";

const USER_SIGNUP = /* GraphQL */ `
  mutation userSignup($scope: String!, $data: UserSignupInput!) {
    userSignup(scope: $scope, data: $data) { user { id } }
  }
`;

describe("mail-sending operations with a limit", () => {
  it("after ten password requests for one address the eleventh within a minute is refused (U-A46)", async () => {
    const api = await startTestApi({ rateLimits: "production" });
    const email = getBaseline().users.editor.email;
    const started = Date.now();
    for (let i = 1; i <= 10; i += 1) {
      const res = await api.gql<ResultData<"authPasswordRequest">>(
        AUTH_PASSWORD_REQUEST,
        {
          scope: "backend",
          email,
        }
      );
      expect(res.data?.authPasswordRequest?.result).toBe(true);
    }
    const eleventh = await api.gql<ResultData<"authPasswordRequest">>(
      AUTH_PASSWORD_REQUEST,
      {
        scope: "backend",
        email,
      }
    );
    expect(Date.now() - started).toBeLessThan(60_000);
    expect(eleventh.data?.authPasswordRequest ?? null).toBeNull();
  });

  it("after ten verification requests for one user the eleventh within a minute is refused (U-A46)", async () => {
    const api = await startTestApi({ rateLimits: "production" });
    const editor = getBaseline().users.editor;
    const token = await makeToken({ userId: editor.id, type: "access" });
    const started = Date.now();
    for (let i = 1; i <= 10; i += 1) {
      const res = await api.gql<
        ResultData<"authRequestEmailVerificationEmail">
      >(
        AUTH_REQUEST_VERIFICATION,
        { scope: "backend", userId: editor.id },
        { token }
      );
      expect(res.data?.authRequestEmailVerificationEmail?.result).toBe(true);
    }
    const eleventh = await api.gql<
      ResultData<"authRequestEmailVerificationEmail">
    >(
      AUTH_REQUEST_VERIFICATION,
      { scope: "backend", userId: editor.id },
      { token }
    );
    expect(Date.now() - started).toBeLessThan(60_000);
    expect(eleventh.data?.authRequestEmailVerificationEmail ?? null).toBeNull();
  });

  it("after ten signups from one client the eleventh within a minute is refused (U-A46)", async () => {
    const api = await startTestApi({ rateLimits: "production" });
    await setPublicRegistration(true);
    const signup = (i: number) =>
      api.gql<SignupData>(USER_SIGNUP, {
        scope: "backend",
        data: {
          firstName: "Neu",
          lastName: `Nutzer${i}`,
          email: `flood-${i}@test.local`,
          password: "long-enough-pw-1",
          acceptedTerms: true,
        },
      });
    const started = Date.now();
    for (let i = 1; i <= 10; i += 1)
      expect((await signup(i)).data?.userSignup?.user?.id).toBeTruthy();
    const eleventh = await signup(11);
    expect(Date.now() - started).toBeLessThan(60_000);
    expect(eleventh.data?.userSignup ?? null).toBeNull();
  });

  it("upper and lower case spellings of one address share the password request count", async () => {
    const api = await startTestApi({ rateLimits: "production" });
    const email = getBaseline().users.contributor.email;
    for (let i = 1; i <= 10; i += 1) {
      const res = await api.gql<ResultData<"authPasswordRequest">>(
        AUTH_PASSWORD_REQUEST,
        {
          scope: "backend",
          email: i % 2 ? email : email.toUpperCase(),
        }
      );
      expect(res.data?.authPasswordRequest?.result).toBe(true);
    }
    const eleventh = await api.gql<ResultData<"authPasswordRequest">>(
      AUTH_PASSWORD_REQUEST,
      {
        scope: "backend",
        email: email.toUpperCase(),
      }
    );
    expect(eleventh.status).toBe(429);
    expect(eleventh.data ?? null).toBeNull();
  });
});
