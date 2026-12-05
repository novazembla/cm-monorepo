/**
 * The password-reset mail uses the site's `defaultLanguage`. With "de" the subject and body are
 * German. The mail transport's `sendMail` is replaced by a spy, so nothing leaves the process.
 */
import type Mail from "nodemailer/lib/mailer";
import type { ApiConfigOverwrite } from "../../../src/config";
import { beforeEach, describe, expect, it, vi } from "vitest";

beforeEach(() => {
  vi.resetModules();
});

describe("password-reset mail language", () => {
  it('with defaultLanguage "de" the password-reset mail has the German subject and body with the reset link', async () => {
    const config = await import("../../../src/config");
    config.updateApiConfig({ defaultLanguage: "de" } as ApiConfigOverwrite);
    const email = await import("../../../src/services/serviceEmail");
    const sendMail = vi
      .spyOn(email.default.transport, "sendMail")
      .mockResolvedValue({} as never);

    await email.sendResetPasswordEmail(
      "backend",
      "editor@test.local",
      "tok-123"
    );

    expect(sendMail).toHaveBeenCalledTimes(1);
    const msg = sendMail.mock.calls[0][0] as Mail.Options;
    const { baseUrl, email: mailConfig } = config.getApiConfig();
    expect(msg.to).toBe("editor@test.local");
    expect(msg.subject).toBe(
      `${mailConfig.subjectPrefix} Passwort zurück setzen`
    );
    expect(msg.text).toContain("Liebe NutzerIn");
    expect(msg.text).toContain(
      `${baseUrl.backend}/reset-password/?token=tok-123`
    );
    expect(msg.text).not.toContain("Dear user");
  });
});
