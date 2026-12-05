/**
 * The mails of the auth operations (password reset request, e-mail verification request, signup) in Mailpit:
 * link, token row, text, recipient, and what happens when the transport fails or the scope is unknown.
 *
 * Own file: the first startTestApi of the file carries the Mailpit config (and English mail text).
 *
 * Targets (file › function):
 * - packages/api/src/schema/auth.ts › authPasswordRequest, authRequestEmailVerificationEmail
 * - packages/api/src/schema/user.ts › userSignup
 * - packages/api/src/services/serviceAuth.ts › authRequestPasswordResetEmail, authRequestEmailVerificationEmail, authSendEmailConfirmationEmail
 * - packages/api/src/services/serviceToken.ts › tokenGenerateResetPasswordToken, tokenGenerateVerifyEmailToken
 * - packages/api/src/services/serviceEmail.ts › sendEmail, sendResetPasswordEmail, sendEmailConfirmationEmail
 * - packages/api/src/services/serviceUser.ts › userRegister
 */
import { expectData } from "../../support/graphql-result";
import type { ResultData, SignedUpData, SignupData } from "../auth/types";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import bcrypt from "bcrypt";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { startTestApi } from "../../support/api";
import { startMailCapture, type MailCapture } from "../../support/mail";
import { apiModule, failCall, holdCall } from "../../support/interleave";
import { withDeadline } from "../../support/child-api";
import { setPublicRegistration } from "../../support/public-registration";
import { makeToken } from "../../support/tokens";
import {
  AUTH_PASSWORD_REQUEST,
  AUTH_REQUEST_VERIFICATION,
  AUTH_VERIFY_EMAIL,
} from "../auth/documents";
import { bodyOf, settleTokenDeletes } from "./helpers";
import { expectFound } from "../../support/graphql-result";

let mail: MailCapture;

const USER_SIGNUP = /* GraphQL */ `
  mutation userSignup($scope: String!, $data: UserSignupInput!) {
    userSignup(scope: $scope, data: $data) {
      user { id }
      tokens { access { token expires } refresh { expires } preview { token } }
    }
  }
`;

beforeAll(async () => {
  mail = await startMailCapture();
  await startTestApi({ config: { ...mail.apiConfig, defaultLanguage: "en" } }); // first startTestApi of the file
}, 120_000);

beforeEach(async () => {
  await mail.clear();
});

afterEach(() => vi.restoreAllMocks());

const backendUrl = async () =>
  String(
    (
      await apiModule<typeof import("../../../src/config")>("config")
    ).getApiConfig().baseUrl.backend
  );
const tokenOf = (text: string) => /token=([\w.-]+)/.exec(text)?.[1];

/**
 * Mails to `to` that arrived by the time a later mail to another address (the sentinel) has arrived.
 * Best effort: the API's transport is not pooled, every mail goes over its own connection, so the
 * sentinel arriving does not guarantee that an earlier mail has arrived too.
 */
async function mailsToAfterSentinel(to: string) {
  const api = await startTestApi();
  const sentinel = getBaseline().users.contributor.email;
  await api.gql<ResultData<"authPasswordRequest">>(AUTH_PASSWORD_REQUEST, {
    scope: "backend",
    email: sentinel,
  });
  await mail.waitFor(sentinel);
  return mail.messages(to);
}

describe("authPasswordRequest mail", () => {
  it("stores a reset token that expires at the configured lifetime and mails the link with that token (U-A20)", async () => {
    const api = await startTestApi();
    const editor = getBaseline().users.editor;
    const res = await api.gql(AUTH_PASSWORD_REQUEST, {
      scope: "backend",
      email: editor.email,
    });
    const resData = expectData<ResultData<"authPasswordRequest">>(res);
    expect(resData.authPasswordRequest.result).toBe(true);

    // the token is made after the answer
    const row = expectFound(
      await vi.waitFor(async () => {
        const found = await testDb().token.findFirst({
          where: { userId: editor.id, type: "resetPassword" },
        });
        expect(found).toBeTruthy();
        return found;
      }),
      "row"
    );
    const minutes = (row.expires.getTime() - Date.now()) / 60_000;
    expect(Math.abs(minutes - 240)).toBeLessThan(2);

    const [msg] = await mail.waitFor(editor.email);
    expect(msg.to).toEqual([editor.email]);
    expect(msg.text).toContain(
      `${await backendUrl()}/reset-password/?token=${row.token}`
    );
  });

  it("an e-mail typed in another case finds the user and the mail goes to the address as typed (U-A21)", async () => {
    const api = await startTestApi();
    const editor = getBaseline().users.editor;
    const typed = "Editor@Test.LOCAL";
    const res = await api.gql(AUTH_PASSWORD_REQUEST, {
      scope: "backend",
      email: typed,
    });
    const resData = expectData<ResultData<"authPasswordRequest">>(res);
    expect(resData.authPasswordRequest.result).toBe(true);
    const [msg] = await mail.waitFor(typed);
    expect(msg.to[0].split("@")[0]).toBe("Editor"); // the local part as typed, not the stored "editor" (the mail transport lowercases the domain)
    expect(
      await testDb().token.count({
        where: { userId: editor.id, type: "resetPassword" },
      })
    ).toBe(1);
  });

  it("two requests leave two reset tokens and the first one still resets the password (U-A22)", async () => {
    const api = await startTestApi();
    const editor = getBaseline().users.editor;
    await api.gql<ResultData<"authPasswordRequest">>(AUTH_PASSWORD_REQUEST, {
      scope: "backend",
      email: editor.email,
    });
    await api.gql<ResultData<"authPasswordRequest">>(AUTH_PASSWORD_REQUEST, {
      scope: "backend",
      email: editor.email,
    });
    const mails = await mail.waitFor(editor.email, { count: 2 });
    const tokens = mails.map((m) => tokenOf(m.text));
    expect(new Set(tokens).size).toBe(2);
    expect(
      await testDb().token.count({
        where: { userId: editor.id, type: "resetPassword" },
      })
    ).toBe(2);

    const first = expectFound(
      await testDb().token.findFirst({
        where: { userId: editor.id, type: "resetPassword" },
        orderBy: { id: "asc" },
      }),
      "first"
    );
    const res = await settleTokenDeletes(() =>
      api.gql(
        `mutation { authPasswordReset(password: "a-new-password-1", token: "${first.token}") { result } }`
      )
    );
    const resData = expectData<ResultData<"authPasswordReset">>(res);
    expect(resData.authPasswordReset.result).toBe(true);
  });

  it("the English text: subject and body (U-A23)", async () => {
    const api = await startTestApi();
    const editor = getBaseline().users.editor;
    await api.gql<ResultData<"authPasswordRequest">>(AUTH_PASSWORD_REQUEST, {
      scope: "backend",
      email: editor.email,
    });
    const [msg] = await mail.waitFor(editor.email);
    const link = `${await backendUrl()}/reset-password/?token=${tokenOf(msg.text)}`;
    expect(msg.subject).toBe("[test] Password reset requested");
    expect(msg.text).toContain("Dear user,");
    expect(msg.text).toContain(
      `To reset your password, click on this link: ${link}`
    );
    expect(msg.text).toContain(
      "If you did not request any password resets, then ignore this email."
    );
    expect(msg.text).toContain("CultureMap Test team");
  });

  it("a request for a registered address answers before its reset token is made, so the answer time does not reveal the address", async () => {
    const api = await startTestApi();
    const editor = getBaseline().users.editor;
    const tokens = await apiModule<
      typeof import("../../../src/services/serviceToken")
    >("services/serviceToken");
    const hold = holdCall(tokens, "tokenGenerateResetPasswordToken");

    const answer = await withDeadline(
      api.gql<ResultData<"authPasswordRequest">>(AUTH_PASSWORD_REQUEST, {
        scope: "backend",
        email: editor.email,
      }),
      2_000
    );
    hold.release();
    await hold.settled;

    expect(
      answer.timedOut ? "no answer within 2 s" : answer.value.data
    ).toEqual({ authPasswordRequest: { result: true } });
    const [msg] = await mail.waitFor(editor.email);
    const row = expectFound(
      await testDb().token.findFirst({
        where: { userId: editor.id, type: "resetPassword" },
      }),
      "row"
    );
    expect(msg.text).toContain(`/reset-password/?token=${row.token}`);
  });

  it("a failing mail transport still answers true (U-A24)", async () => {
    const api = await startTestApi();
    const editor = getBaseline().users.editor;
    const email = await apiModule<
      typeof import("../../../src/services/serviceEmail")
    >("services/serviceEmail");
    const failing = failCall(email.default.transport, "sendMail", {
      error: new Error("smtp down"),
    });
    const res = await api.gql(AUTH_PASSWORD_REQUEST, {
      scope: "backend",
      email: editor.email,
    });
    const resData = expectData<ResultData<"authPasswordRequest">>(res);
    expect(res.errors).toBeUndefined();
    expect(resData.authPasswordRequest.result).toBe(true);
    await vi.waitFor(() => expect(failing.calls).toBe(1));
    expect(await mail.messages(editor.email)).toEqual([]);
  });

  it("a password request with an unknown scope is refused and sends no mail with an undefined link (U-A45)", async () => {
    const api = await startTestApi();
    const editor = getBaseline().users.editor;
    const res = await api.gql<ResultData<"authPasswordRequest">>(
      AUTH_PASSWORD_REQUEST,
      {
        scope: "bogus",
        email: editor.email,
      }
    );
    const sent = await mailsToAfterSentinel(editor.email); // before the first assertion, so this test's mail is (best effort) in before the next test starts
    expect(res.data?.authPasswordRequest ?? null).toBeNull();
    expect(sent.filter((m) => m.text.includes("undefined/"))).toEqual([]);
  });
});

describe("authRequestEmailVerificationEmail mail", () => {
  it.each(["administrator", "editor", "contributor"] as const)(
    "a %s requests the mail for themselves and gets the link with a stored token (U-A33)",
    async (role) => {
      const api = await startTestApi();
      const user = getBaseline().users[role];
      const token = await makeToken({ userId: user.id, type: "access" });
      const res = await api.gql(
        AUTH_REQUEST_VERIFICATION,
        { scope: "backend", userId: user.id },
        { token }
      );
      const resData =
        expectData<ResultData<"authRequestEmailVerificationEmail">>(res);
      expect(res.errors).toBeUndefined();
      expect(resData.authRequestEmailVerificationEmail.result).toBe(true);

      const row = expectFound(
        await testDb().token.findFirst({
          where: { userId: user.id, type: "verifyEmail" },
        }),
        "row"
      );
      expect(row).toBeTruthy();
      const [msg] = await mail.waitFor(user.email);
      expect(msg.text).toContain(
        `${await backendUrl()}/email-confirmation/?token=${row.token}`
      );
      expect(msg.subject).toBe("[test] Please verify your email");
    }
  );

  it("an already verified user still gets a mail (U-A36)", async () => {
    const api = await startTestApi();
    const editor = getBaseline().users.editor;
    expect(
      (await testDb().user.findUnique({ where: { id: editor.id } }))
        ?.emailVerified
    ).toBe(true);
    const token = await makeToken({ userId: editor.id, type: "access" });
    const res = await api.gql(
      AUTH_REQUEST_VERIFICATION,
      { scope: "backend", userId: editor.id },
      { token }
    );
    const resData =
      expectData<ResultData<"authRequestEmailVerificationEmail">>(res);
    expect(resData.authRequestEmailVerificationEmail.result).toBe(true);
    const [msg] = await mail.waitFor(editor.email);
    expect(msg.text).toMatch(/email-confirmation\/\?token=/);
  });

  it("the token of the mail verifies the address (U-A33)", async () => {
    const api = await startTestApi();
    const u = await getFactories().user({ role: "user", emailVerified: false });
    const token = await makeToken({ userId: u.id, type: "access" });
    await api.gql<ResultData<"authRequestEmailVerificationEmail">>(
      AUTH_REQUEST_VERIFICATION,
      { scope: "backend", userId: u.id },
      { token }
    );
    const [msg] = await mail.waitFor(u.email);
    const res = await settleTokenDeletes(() =>
      api.gql<ResultData<"authVerifyEmail">>(AUTH_VERIFY_EMAIL, {
        token: expectFound(tokenOf(msg.text), "tokenOf(msg.text)"),
      })
    );
    const resData = expectData<ResultData<"authVerifyEmail">>(res);
    expect(resData.authVerifyEmail.result).toBe(true);
    expect(
      (await testDb().user.findUnique({ where: { id: u.id } }))?.emailVerified
    ).toBe(true);
  });

  it("a verification request with an unknown scope is refused and sends no mail with an undefined link (U-A45)", async () => {
    const api = await startTestApi();
    const editor = getBaseline().users.editor;
    const token = await makeToken({ userId: editor.id, type: "access" });
    const res = await api.gql<ResultData<"authRequestEmailVerificationEmail">>(
      AUTH_REQUEST_VERIFICATION,
      { scope: "bogus", userId: editor.id },
      { token }
    );
    const sent = await mailsToAfterSentinel(editor.email); // before the first assertion (see above)
    expect(res.data?.authRequestEmailVerificationEmail ?? null).toBeNull();
    expect(sent.filter((m) => m.text.includes("undefined/"))).toEqual([]);
  });
});

describe("userSignup mail", () => {
  const data = {
    firstName: "Neu",
    lastName: "Nutzer",
    email: "signup-mail@test.local",
    password: "long-enough-pw-1",
    acceptedTerms: true,
  };

  it("a signup with public registration on creates the user, answers with tokens and a cookie, mails a working verification link and the user can log in (U-A39)", async () => {
    const api = await startTestApi();
    await setPublicRegistration(true);
    const res = await api.gql(USER_SIGNUP, { scope: "backend", data });
    const resData = expectData<SignedUpData>(res);
    expect(res.errors).toBeUndefined();

    const user = expectFound(
      await testDb().user.findUnique({
        where: { email: data.email },
      }),
      "user"
    );
    expect(user).toMatchObject({
      role: "user",
      emailVerified: false,
      acceptedTerms: true,
      firstName: "Neu",
      lastName: "Nutzer",
    });
    expect(user.password).not.toBe(data.password);
    expect(await bcrypt.compare(data.password, user.password)).toBe(true);

    const tokens = resData.userSignup.tokens;
    expect(resData.userSignup.user.id).toBe(user.id);
    expect(tokens.access.token).toBeTruthy();
    expect(tokens.preview.token).toBeTruthy();
    expect(tokens.refresh.expires).toBeTruthy();
    expect(
      res.setCookie.find((c) => c.startsWith("refreshToken=eyJ"))
    ).toBeTruthy();

    const [msg] = await mail.waitFor(data.email);
    expect(msg.text).toContain(
      `${await backendUrl()}/email-confirmation/?token=`
    );
    const verified = await settleTokenDeletes(() =>
      api.gql<ResultData<"authVerifyEmail">>(AUTH_VERIFY_EMAIL, {
        token: expectFound(tokenOf(msg.text), "tokenOf(msg.text)"),
      })
    );
    const verifiedData = expectData<ResultData<"authVerifyEmail">>(verified);
    expect(verifiedData.authVerifyEmail.result).toBe(true);
    expect(
      (await testDb().user.findUnique({ where: { id: user.id } }))
        ?.emailVerified
    ).toBe(true);

    expect((await api.login(data.email, data.password)).user.id).toBe(user.id);
  });

  it("with public registration off the signup is refused as Not authorized / UNAUTHENTICATED, creates no user and sends no mail (U-A43)", async () => {
    const api = await startTestApi();
    await setPublicRegistration(false);
    const res = await api.gql<SignupData>(USER_SIGNUP, {
      scope: "backend",
      data,
    });
    expect(res.status).toBe(200);
    expect(bodyOf(res)).toEqual({
      errors: [{ message: "Not authorized", code: "UNAUTHENTICATED" }],
      data: null,
    });
    expect(await testDb().user.count({ where: { email: data.email } })).toBe(0);
    expect(await mailsToAfterSentinel(data.email)).toEqual([]);
  });

  it("a signup with an unknown scope is refused and sends no mail with an undefined link (U-A45)", async () => {
    const api = await startTestApi();
    await setPublicRegistration(true);
    const res = await api.gql<SignupData>(USER_SIGNUP, {
      scope: "bogus",
      data: { ...data, email: "signup-bogus@test.local" },
    });
    const sent = await mailsToAfterSentinel("signup-bogus@test.local"); // before the first assertion (see above)
    expect(res.data?.userSignup ?? null).toBeNull();
    expect(sent.filter((m) => m.text.includes("undefined/"))).toEqual([]);
  });
});
