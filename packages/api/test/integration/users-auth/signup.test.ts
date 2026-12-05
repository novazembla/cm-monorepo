/**
 * userSignup refusals and validation with public registration switched on (the default of the site config is off).
 * The success path with its mails is in `auth-mails.test.ts`; the closed signup is there too because it asserts "no mail".
 *
 * Targets (file › function):
 * - packages/api/src/schema/user.ts › userSignup (UserSignupInput)
 * - packages/api/src/services/serviceUser.ts › userRegister
 * - packages/api/src/dao/user.ts › daoUserCreate, daoUserCheckIsEmailTaken
 */
import type { SignupData } from "../auth/types";
import { beforeEach, describe, expect, it } from "vitest";
import { testDb } from "../../support/db";
import { startTestApi } from "../../support/api";
import { setPublicRegistration } from "../../support/public-registration";
import { bodyOf } from "./helpers";
import { expectFound } from "../../support/graphql-result";

const USER_SIGNUP = /* GraphQL */ `
  mutation userSignup($scope: String!, $data: UserSignupInput!) {
    userSignup(scope: $scope, data: $data) {
      user { id }
      tokens { access { token expires } refresh { expires } preview { token } }
    }
  }
`;

const data = (over: Record<string, unknown> = {}) => ({
  firstName: "Neu",
  lastName: "Nutzer",
  email: "signup-new@test.local",
  password: "long-enough-pw-1",
  acceptedTerms: true,
  ...over,
});

const signup = async (d: Record<string, unknown>) =>
  (await startTestApi()).gql<SignupData>(USER_SIGNUP, {
    scope: "backend",
    data: d,
  });
const userCount = (email: string) => testDb().user.count({ where: { email } });

beforeEach(async () => {
  await startTestApi();
  await setPublicRegistration(true);
});

describe("userSignup", () => {
  it("without accepted terms the signup is refused with the terms message and creates no user (U-A40)", async () => {
    const res = await signup(data({ acceptedTerms: false }));
    expect(res.data).toBeNull();
    expect(res.errors).toHaveLength(1);
    expect(expectFound(res.errors, "res.errors")[0].message).toBe(
      "Please accept our terms and conditions"
    );
    expect(await userCount("signup-new@test.local")).toBe(0);
  });

  it("refused terms are answered with code BAD_USER_INPUT, not INTERNAL_SERVER_ERROR (U-A40)", async () => {
    const res = await signup(data({ acceptedTerms: false }));
    expect(res.errors?.[0]?.extensions?.code).toBe("BAD_USER_INPUT");
  });

  it("an e-mail that is already in use is refused with Email already taken / BAD_REQUEST (U-A41)", async () => {
    const taken = "editor@test.local";
    const before = await testDb().user.count();
    const res = await signup(data({ email: taken }));
    expect(bodyOf(res)).toEqual({
      errors: [{ message: "Email already taken", code: "BAD_REQUEST" }],
      data: null,
    });
    expect(await testDb().user.count()).toBe(before);
  });

  it("a field outside UserSignupInput (role) fails GraphQL validation and creates no user (U-A42)", async () => {
    const res = await signup(data({ role: "administrator" }));
    expect(res.status).toBe(400);
    expect(res.errors).toHaveLength(1);
    expect(expectFound(res.errors, "res.errors")[0].extensions?.code).toBe(
      "BAD_USER_INPUT"
    );
    expect(expectFound(res.errors, "res.errors")[0].message).toContain(
      'Variable "$data" has invalid value: Expected value of type "UserSignupInput" not to include unknown field "role"'
    );
    expect(await userCount("signup-new@test.local")).toBe(0);
  });

  it("a signup with a password shorter than ten characters is refused (U-A44)", async () => {
    const res = await signup(data({ password: "abcdefghi" }));
    expect(res.data?.userSignup ?? null).toBeNull();
    expect(await userCount("signup-new@test.local")).toBe(0);
  });

  it("an empty password is refused with the same answer as a short one; exactly ten characters are accepted", async () => {
    const empty = await signup(data({ password: "" }));
    expect([
      empty.errors?.[0]?.message,
      empty.errors?.[0]?.extensions?.code,
    ]).toEqual(["Invalid password input", "BAD_USER_INPUT"]);
    expect(await userCount("signup-new@test.local")).toBe(0);

    const ten = await signup(data({ password: "abcdefghij" }));
    expect(ten.errors).toBeUndefined();
    expect(await userCount("signup-new@test.local")).toBe(1);
  });
});
