/**
 * The account mails of the API (verification and password reset text, link and language) and what
 * `sendEmail` does when the transport fails. The transport's `sendMail` is a spy: nothing leaves the process.
 *
 * Targets:
 * - packages/api/src/services/serviceEmail.ts › sendEmailConfirmationEmail
 * - packages/api/src/services/serviceEmail.ts › sendResetPasswordEmail
 * - packages/api/src/services/serviceEmail.ts › sendEmail
 */
import type Mail from "nodemailer/lib/mailer";
import type { ApiConfigOverwrite } from "../../../src/config";
import { beforeEach, describe, expect, it, vi } from "vitest";

beforeEach(() => {
  vi.resetModules();
});

const load = async (defaultLanguage: string) => {
  const config = await import("../../../src/config");
  config.updateApiConfig({ defaultLanguage } as ApiConfigOverwrite);
  const email = await import("../../../src/services/serviceEmail");
  const sendMail = vi
    .spyOn(email.default.transport, "sendMail")
    .mockResolvedValue({} as never);
  const { baseUrl, email: mailConfig, appName } = config.getApiConfig();
  return { email, sendMail, baseUrl, mailConfig, appName };
};

describe("verification mail", () => {
  it("in English has the English subject, the link with the token and the app name (U-UN6)", async () => {
    const { email, sendMail, baseUrl, mailConfig, appName } = await load("en");

    await email.sendEmailConfirmationEmail(
      "backend",
      "new@test.local",
      "verify-123"
    );

    expect(sendMail).toHaveBeenCalledTimes(1);
    const msg = sendMail.mock.calls[0][0] as Mail.Options;
    expect(msg.to).toBe("new@test.local");
    expect(msg.from).toBe(mailConfig.from);
    expect(msg.subject).toBe(
      `${mailConfig.subjectPrefix} Please verify your email`
    );
    expect(msg.text).toContain("Dear user");
    expect(msg.text).toContain(
      `${baseUrl.backend}/email-confirmation/?token=verify-123`
    );
    expect(msg.text).toContain(`${appName} team`);
  });

  it("in German has the German subject and the link with the token (U-UN6)", async () => {
    const { email, sendMail, baseUrl, mailConfig, appName } = await load("de");

    await email.sendEmailConfirmationEmail(
      "backend",
      "new@test.local",
      "verify-123"
    );

    const msg = sendMail.mock.calls[0][0] as Mail.Options;
    expect(msg.subject).toBe(
      `${mailConfig.subjectPrefix} Bitte bestätigen Sie Ihre Email Adresse`
    );
    expect(msg.text).toContain("Liebe NutzerIn");
    expect(msg.text).toContain(
      `${baseUrl.backend}/email-confirmation/?token=verify-123`
    );
    expect(msg.text).toContain(`Ihr ${appName} Team`);
    expect(msg.text).not.toContain("Dear user");
  });
});

describe("password reset mail", () => {
  it("in English has the English subject and the reset link with the token (U-UN6)", async () => {
    const { email, sendMail, baseUrl, mailConfig } = await load("en");

    await email.sendResetPasswordEmail(
      "backend",
      "editor@test.local",
      "reset-123"
    );

    const msg = sendMail.mock.calls[0][0] as Mail.Options;
    expect(msg.to).toBe("editor@test.local");
    expect(msg.subject).toBe(
      `${mailConfig.subjectPrefix} Password reset requested`
    );
    expect(msg.text).toContain("Dear user");
    expect(msg.text).toContain(
      `${baseUrl.backend}/reset-password/?token=reset-123`
    );
  });
});

describe("sendEmail", () => {
  it("sends the message from the configured sender (U-UN6)", async () => {
    const { email, sendMail, mailConfig } = await load("en");

    await email.sendEmail("a@test.local", "Subject", "Body");

    expect(sendMail).toHaveBeenCalledWith({
      from: mailConfig.from,
      to: "a@test.local",
      subject: "Subject",
      text: "Body",
    });
  });

  it("resolves when the transport rejects, so the caller does not see the failure (U-UN6)", async () => {
    const { email, sendMail } = await load("en");
    sendMail.mockRejectedValue(new Error("smtp down"));

    await expect(
      email.sendEmail("a@test.local", "Subject", "Body")
    ).resolves.toBeUndefined();
    expect(sendMail).toHaveBeenCalledTimes(1);
  });
});
