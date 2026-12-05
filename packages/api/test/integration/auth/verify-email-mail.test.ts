/**
 * Email verification with two users: verifying one user's address must not invalidate the
 * other user's pending verification token. The tokens are taken from the mails in Mailpit.
 *
 * The verify mutation does not wait for its token delete, so the test waits for that delete
 * (held and released at once by the interleaving helper) before the second user verifies;
 * otherwise the outcome would depend on timing.
 *
 * Own file: the first startTestApi of the file passes the Mailpit config.
 */
import type { ResultData } from "./types";
import { beforeAll, describe, expect, it } from "vitest";
import { getFactories, testDb } from "../../support/db";
import { startTestApi } from "../../support/api";
import { startMailCapture, type MailCapture } from "../../support/mail";
import { apiModule, holdCall } from "../../support/interleave";
import {
  AUTH_REQUEST_VERIFICATION,
  AUTH_VERIFY_EMAIL,
  settlesWithin,
} from "./documents";
import { expectFound } from "../../support/graphql-result";

let mail: MailCapture;
const FALLBACK_MS = 5_000; // only reached once the code waits for the held delete (after a fix); bcrypt in login needs headroom under load

beforeAll(async () => {
  mail = await startMailCapture();
  await startTestApi({ config: mail.apiConfig }); // first startTestApi of the file
}, 120_000);

/** A user with an unverified address who has requested a verification mail; returns the token from the mail. */
async function pendingVerification(): Promise<{
  id: number;
  email: string;
  token: string;
}> {
  const api = await startTestApi();
  const u = await getFactories().user({ role: "user", emailVerified: false });
  const s = await api.login(u.email, u.password);
  const res = await api.gql<ResultData<"authRequestEmailVerificationEmail">>(
    AUTH_REQUEST_VERIFICATION,
    { scope: "backend", userId: u.id },
    { as: s }
  );
  expect(res.data?.authRequestEmailVerificationEmail?.result).toBe(true);
  const [msg] = await mail.waitFor(u.email);
  const token = expectFound(/token=([\w.-]+)/.exec(msg.text)?.[1], "token");
  expect(token).toBeTruthy();
  return { id: u.id, email: u.email, token: token };
}

/** Verifies with `token` and waits until the verify mutation's token delete has finished. */
async function verifyAndSettle(token: string) {
  const api = await startTestApi();
  const hold = holdCall(
    await apiModule<typeof import("../../../src/dao/token")>("dao/token"),
    "daoTokenDeleteMany"
  );
  const res = api.gql<ResultData<"authVerifyEmail">>(AUTH_VERIFY_EMAIL, {
    token,
  });
  const settledDelete = hold.reached.then(async () => {
    hold.release();
    await hold.settled;
  });
  const out = await res;
  if (hold.calls > 0) await settledDelete;
  hold.restore();
  return out;
}

describe("email verification", () => {
  it("a user verifies their address with the token from the mail", async () => {
    await mail.clear();
    const a = await pendingVerification();
    const res = await verifyAndSettle(a.token);
    expect(res.data?.authVerifyEmail?.result).toBe(true);
    expect(
      (await testDb().user.findUnique({ where: { id: a.id } }))?.emailVerified
    ).toBe(true);
  });

  it("when one user verifies, another user's pending verification token still works", async () => {
    await mail.clear();
    const a = await pendingVerification();
    const b = await pendingVerification();

    const first = await verifyAndSettle(a.token);
    expect(first.data?.authVerifyEmail?.result).toBe(true);

    const second = await verifyAndSettle(b.token);
    expect(second.data?.authVerifyEmail?.result ?? null).toBe(true);
    expect(
      (await testDb().user.findUnique({ where: { id: b.id } }))?.emailVerified
    ).toBe(true);
  });

  it("the verification token is deleted by the time the verification answers (it cannot be used twice)", async () => {
    await mail.clear();
    const api = await startTestApi();
    const a = await pendingVerification();
    const hold = holdCall(
      await apiModule<typeof import("../../../src/dao/token")>("dao/token"),
      "daoTokenDeleteMany"
    );
    const first = api.gql<ResultData<"authVerifyEmail">>(AUTH_VERIFY_EMAIL, {
      token: a.token,
    });
    await hold.reached;
    // after a fix the verification waits for the held delete; release it after a bounded wait instead of timing out
    if (!(await settlesWithin(first, FALLBACK_MS))) {
      hold.release();
      await hold.settled;
    }
    expect((await first).data?.authVerifyEmail?.result).toBe(true);
    const again = await api.gql<ResultData<"authVerifyEmail">>(
      AUTH_VERIFY_EMAIL,
      { token: a.token }
    );
    hold.release();
    await hold.settled;
    expect(again.data?.authVerifyEmail?.result ?? null).not.toBe(true);
  });
});
