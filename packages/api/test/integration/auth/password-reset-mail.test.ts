/**
 * Password reset request: the answer must not reveal whether an email address has an account,
 * and the reset mail goes only to the registered address (checked in Mailpit).
 *
 * Own file: the mail transport is built when the API is imported, so the first startTestApi of
 * the file passes the Mailpit config.
 */
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getBaseline, testDb } from "../../support/db";
import { startTestApi, type GqlResult } from "../../support/api";
import { startMailCapture, type MailCapture } from "../../support/mail";
import { AUTH_PASSWORD_REQUEST } from "./documents";

let mail: MailCapture;
const UNREGISTERED = "nobody-registered@test.local";

/** What the caller can see: HTTP status, data, and whether errors came back. */
const visible = (res: GqlResult) => ({
  status: res.status,
  data: res.data ?? null,
  errors: Boolean(res.errors?.length),
});

beforeAll(async () => {
  mail = await startMailCapture();
  await startTestApi({ config: mail.apiConfig }); // first startTestApi of the file
}, 120_000);

beforeEach(async () => {
  await mail.clear();
});

describe("password reset request", () => {
  it("a reset request gets the identical response for a registered and an unregistered email", async () => {
    const api = await startTestApi();
    const registered = await api.gql(AUTH_PASSWORD_REQUEST, {
      scope: "backend",
      email: getBaseline().users.editor.email,
    });
    const unregistered = await api.gql(AUTH_PASSWORD_REQUEST, {
      scope: "backend",
      email: UNREGISTERED,
    });
    expect(visible(unregistered)).toEqual(visible(registered));
  });

  it("the reset mail goes to the registered address only", async () => {
    const api = await startTestApi();
    const editor = getBaseline().users.editor;
    await api.gql(AUTH_PASSWORD_REQUEST, {
      scope: "backend",
      email: UNREGISTERED,
    });
    await api.gql(AUTH_PASSWORD_REQUEST, {
      scope: "backend",
      email: editor.email,
    });
    const [msg] = await mail.waitFor(editor.email);
    expect(msg.text).toMatch(/reset-password\/\?token=/);
    expect(await mail.messages(UNREGISTERED)).toEqual([]);
    // the previous test's mail may arrive late; only recipients other than the editor matter
    expect(
      (await mail.messages())
        .flatMap((m) => m.to)
        .filter((to) => to !== editor.email)
    ).toEqual([]);
  });

  it("a request for an address with % in it sends no mail and creates no token", async () => {
    const api = await startTestApi();
    await api.gql(AUTH_PASSWORD_REQUEST, {
      scope: "backend",
      email: "%@test.local",
    });
    await api.gql(AUTH_PASSWORD_REQUEST, {
      scope: "backend",
      email: getBaseline().users.editor.email,
    }); // its mail marks that the first request was handled
    await mail.waitFor(getBaseline().users.editor.email);
    expect(
      (await mail.messages())
        .flatMap((m) => m.to)
        .filter((to) => to !== getBaseline().users.editor.email)
    ).toEqual([]);
    expect(
      await testDb().token.count({ where: { type: "resetPassword" } })
    ).toBe(1);
  });
});
