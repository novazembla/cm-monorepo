/**
 * Round-two WP0 smoke: Mailpit capture wired into the in-process API (password-reset and verification tests need it).
 * Only shows that a mail sent by the API arrives and can be read per recipient.
 */
import { describe, expect, it } from "vitest";
import { getBaseline } from "../../support/db";
import { startTestApi } from "../../support/api";
import { startMailCapture, type MailCapture } from "../../support/mail";

let mail: MailCapture;

describe("R2 WP0 smoke: mail capture", () => {
  it("a password reset mail sent by the API arrives in Mailpit, readable per recipient", async () => {
    mail = await startMailCapture();
    const api = await startTestApi({ config: mail.apiConfig }); // first startTestApi of the file
    const editor = getBaseline().users.editor;
    const res = await api.gql(
      'mutation ($email: EmailAddress!) { authPasswordRequest(email: $email, scope: "backend") { result } }',
      {
        email: editor.email,
      }
    );
    expect(res.errors).toBeUndefined();
    const [msg] = await mail.waitFor(editor.email);
    expect(msg.to).toEqual([editor.email]);
    expect(msg.subject).toContain("[test]");
    expect(msg.text).toMatch(/reset-password\/\?token=/);
    expect(await mail.messages("nobody@test.local")).toEqual([]);
    await mail.clear();
    expect(await mail.messages()).toEqual([]);
  }, 60_000);
});
