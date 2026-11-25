/**
 * Characterisation of one mail as Mailpit stores it today: the password-reset mail of
 * `authPasswordRequest` (scope backend, baseline editor, German default text). Pins from,
 * to, subject, the plain-text body (the reset token replaced by `<token>`) and the
 * content headers, so a mail-library upgrade that changes them shows here. Mail capture
 * as `smoke/mail.test.ts`: `startMailCapture()` before the file's first `startTestApi`.
 * The headers are read through Mailpit's read-only message API.
 */
import { describe, expect, it } from "vitest";
import { getBaseline } from "../../support/db";
import { startTestApi } from "../../support/api";
import { startMailCapture } from "../../support/mail";

const PASSWORD_REQUEST =
  'mutation ($email: EmailAddress!) { authPasswordRequest(email: $email, scope: "backend") { result } }';

describe("mail as read from Mailpit", () => {
  it("the password-reset mail has today's sender, recipient, subject, text and content type", async () => {
    const mail = await startMailCapture();
    const api = await startTestApi({ config: mail.apiConfig }); // first startTestApi of the file
    const editor = getBaseline().users.editor;

    const res = await api.gql(PASSWORD_REQUEST, { email: editor.email });
    expect(res.errors).toBeUndefined();
    const [msg] = await mail.waitFor(editor.email);
    const headers: Record<string, string[]> = await (
      await fetch(`${mail.httpUrl}/api/v1/message/${msg.id}/headers`)
    ).json();

    expect({
      from: msg.from,
      to: msg.to,
      subject: msg.subject,
      text: msg.text.replace(/token=[\w.-]+/, "token=<token>"),
    }).toEqual({
      from: "noreply@test.local",
      to: ["editor@test.local"],
      subject: "[test] Passwort zurück setzen",
      text:
        "Liebe NutzerIn,\r\n\r\n" +
        "Folgen Sie bitte diesem Link um Ihr Passwort zu durch ein neues zu ersetzen: " +
        "http://127.0.0.1:9/reset-password/?token=<token>\r\n\r\n" +
        "Vielen Dank, \r\nIhr CultureMap Test Team\r\n",
    });
    expect({
      contentType: headers["Content-Type"],
      transferEncoding: headers["Content-Transfer-Encoding"],
      mimeVersion: headers["Mime-Version"],
    }).toEqual({
      contentType: ["text/plain; charset=utf-8"],
      transferEncoding: ["quoted-printable"],
      mimeVersion: ["1.0"],
    });
  }, 60_000);
});
