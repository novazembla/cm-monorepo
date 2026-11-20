/**
 * No rate limit on the operations that send mail: eleven requests for one address within a minute must not all
 * be accepted (same rule as the login limit). One test per operation. The requests run back to back inside one real
 * window; no mail capture is needed (the transport's failure is swallowed).
 *
 * Own file: once a limiter exists, its state lives in the API process of this file.
 *
 * Targets (file › function):
 * - packages/api/src/nexus-graphql/types/nexusTypesAuth.ts › authPasswordRequest, authRequestEmailVerificationEmail
 * - packages/api/src/nexus-graphql/types/nexusTypesUser.ts › userSignup
 */
import { describe, expect, it } from "vitest";
import { getBaseline } from "../../support/db";
import { startTestApi } from "../../support/api";
import { setPublicRegistration } from "../../support/public-registration";
import { makeToken } from "../../support/tokens";
import { AUTH_PASSWORD_REQUEST, AUTH_REQUEST_VERIFICATION } from "../auth/documents";

const USER_SIGNUP = /* GraphQL */ `
  mutation userSignup($scope: String!, $data: UserSignupInput!) {
    userSignup(scope: $scope, data: $data) { user { id } }
  }
`;

describe("mail-sending operations without a limit", () => {
  it("[BUG] KB-10702 after ten password requests for one address the eleventh within a minute is refused (U-A46)", async () => {
    const api = await startTestApi();
    const email = getBaseline().users.editor.email;
    const started = Date.now();
    for (let i = 1; i <= 10; i += 1) {
      const res = await api.gql(AUTH_PASSWORD_REQUEST, { scope: "backend", email });
      expect(res.data?.authPasswordRequest?.result).toBe(true);
    }
    const eleventh = await api.gql(AUTH_PASSWORD_REQUEST, { scope: "backend", email });
    expect(Date.now() - started).toBeLessThan(60_000);
    expect(eleventh.data?.authPasswordRequest ?? null).toBeNull();
  });

  it("[BUG] KB-10702 after ten verification requests for one user the eleventh within a minute is refused (U-A46)", async () => {
    const api = await startTestApi();
    const editor = getBaseline().users.editor;
    const token = await makeToken({ userId: editor.id, type: "access" });
    const started = Date.now();
    for (let i = 1; i <= 10; i += 1) {
      const res = await api.gql(AUTH_REQUEST_VERIFICATION, { scope: "backend", userId: editor.id }, { token });
      expect(res.data?.authRequestEmailVerificationEmail?.result).toBe(true);
    }
    const eleventh = await api.gql(AUTH_REQUEST_VERIFICATION, { scope: "backend", userId: editor.id }, { token });
    expect(Date.now() - started).toBeLessThan(60_000);
    expect(eleventh.data?.authRequestEmailVerificationEmail ?? null).toBeNull();
  });

  it("[BUG] KB-10702 after ten signups from one client the eleventh within a minute is refused (U-A46)", async () => {
    const api = await startTestApi();
    await setPublicRegistration(true);
    const signup = (i: number) =>
      api.gql(USER_SIGNUP, {
        scope: "backend",
        data: { firstName: "Neu", lastName: `Nutzer${i}`, email: `flood-${i}@test.local`, password: "long-enough-pw-1", acceptedTerms: true },
      });
    const started = Date.now();
    for (let i = 1; i <= 10; i += 1) expect((await signup(i)).data?.userSignup?.user?.id).toBeTruthy();
    const eleventh = await signup(11);
    expect(Date.now() - started).toBeLessThan(60_000);
    expect(eleventh.data?.userSignup ?? null).toBeNull();
  });
});
