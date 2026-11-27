/**
 * Users journeys: password reset by token, e-mail verification by token, own profile (@users). The stack has no mail server:
 * reset and verify tokens are read from the database.
 *
 * Journeys (targets in the real app):
 * - apps/backend/src/pages/ChangePassword/PasswordRequest.tsx › PasswordRequest, PasswordReset.tsx › PasswordReset
 * - packages/api authPasswordRequest, authPasswordReset (token row, new password, old password refused)
 * - apps/backend/src/components/housekeeping/AlertEmailVerification.tsx › AlertEmailVerification (request another mail)
 * - apps/backend/src/pages/EmailConfirmation/EmailConfirmation.tsx › EmailConfirmation; packages/api authRequestEmailVerificationEmail, authVerifyEmail
 * - apps/backend/src/modules/Profile/{Index,Update,Password}.tsx; hooks/mutations useUserProfileUpdateMutation, useUserProfilePasswordUpdateMutation
 */
import { test, expect } from "../../support/network";
import { resetAndSeed, e2eDb, waitForToken } from "../../support/db";
import { present } from "../../support/narrow";
import { login, loginWithSession } from "../../support/auth";
import { NEW_PASSWORD, expectLoginRefused, openProfile } from "./helpers";

test.describe("Users password reset, verification and profile @users", () => {
  test("password reset: request, token from the database, new password, login with it works and the old one fails (U-P3)", async ({
    page,
    network,
  }) => {
    const { base } = await resetAndSeed();
    const editor = base.users.editor;

    await page.goto("/forgot-password");
    await page.getByLabel("Email Address").fill(editor.email);
    await page.getByRole("button", { name: "Request reset link" }).click();
    await expect(
      page.getByText(
        "If this email address is registered, we have sent a link to reset the password",
        { exact: false }
      )
    ).toBeVisible();

    const token = await waitForToken(editor.id, "resetPassword");
    await page.goto(`/reset-password?token=${encodeURIComponent(token)}`);
    await page.locator("#newPassword").fill(NEW_PASSWORD);
    await page.locator("#confirmPassword").fill(NEW_PASSWORD);
    await page.getByRole("button", { name: "Change password" }).click();
    await expect(page.getByText("Your password has been reset.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Goto login" })).toBeVisible();

    await expectLoginRefused(page, editor.email, editor.password);
    await login(page, editor.email, NEW_PASSWORD);
    await expect(page).toHaveURL(/\/events$/);
    expect(network.blocked).toEqual([]);
  });

  test("e-mail verification: request another mail from the alert, token from the database, confirmation sets emailVerified (U-P4)", async ({
    page,
    network,
  }) => {
    const { base } = await resetAndSeed();
    const editor = base.users.editor;
    await e2eDb().user.update({
      where: { id: editor.id },
      data: { emailVerified: false },
    });
    await loginWithSession(page, "editor");
    // the alert is on the events list, where the login lands
    await expect(
      page.getByText("You have not confirmed your email address, yet.", {
        exact: false,
      })
    ).toBeVisible();
    await page
      .getByRole("button", { name: "Request verification email" })
      .click();
    await expect(
      page.getByText("We've sent you another email. Please check your inbox.")
    ).toBeVisible();

    const token = await waitForToken(editor.id, "verifyEmail");
    expect(
      present(
        await e2eDb().user.findUnique({ where: { id: editor.id } }),
        "the user row"
      ).emailVerified
    ).toBe(false);
    await page.goto(`/email-confirmation?token=${encodeURIComponent(token)}`);
    await expect(
      page.getByText("Your email has been confirmed.")
    ).toBeVisible();
    await expect
      .poll(
        async () =>
          present(
            await e2eDb().user.findUnique({ where: { id: editor.id } }),
            "the user row"
          ).emailVerified
      )
      .toBe(true);
    expect(network.blocked).toEqual([]);
  });

  test("profile: a changed name shows in the Header after a reload (U-P5)", async ({
    page,
    network,
  }) => {
    const { base } = await resetAndSeed();
    await loginWithSession(page, "editor");
    await openProfile(page, "Editor Test");
    await expect(
      page.getByText(base.users.editor.email, { exact: true })
    ).toBeVisible();
    await page.getByRole("link", { name: "Update profile" }).click();
    await expect(page).toHaveURL(/\/profile\/update$/);
    await expect(page.getByLabel("First Name")).toHaveValue("Editor");
    await page.getByLabel("First Name").fill("Erika");
    await page.getByLabel("Last Name").fill("Mustermann");
    await page.getByRole("button", { name: "Update", exact: true }).click();
    await expect(
      page.getByText("The data has been saved", { exact: false }).first()
    ).toBeVisible();
    await expect
      .poll(
        async () =>
          present(
            await e2eDb().user.findUnique({
              where: { id: base.users.editor.id },
            }),
            "the user row"
          ).firstName
      )
      .toBe("Erika");

    await page.reload();
    await expect(
      page.getByRole("button", { name: "Erika Mustermann", exact: true })
    ).toBeVisible();
    expect(network.blocked).toEqual([]);
  });

  test("profile: a password change ends on /password-has-been-reset, the new password works and the old one fails (U-P6)", async ({
    page,
    network,
  }) => {
    const { base } = await resetAndSeed();
    const editor = base.users.editor;
    await loginWithSession(page, "editor");
    await openProfile(page, "Editor Test");
    await page.getByRole("link", { name: "Update password" }).click();
    await expect(page).toHaveURL(/\/profile\/password$/);
    await page.locator("#newPassword").fill(NEW_PASSWORD);
    await page.locator("#confirmPassword").fill(NEW_PASSWORD);
    await page.getByRole("button", { name: "Update", exact: true }).click();
    await expect(page).toHaveURL(/\/password-has-been-reset$/);

    await expectLoginRefused(page, editor.email, editor.password);
    await login(page, editor.email, NEW_PASSWORD);
    await expect(page).toHaveURL(/\/events$/);
    expect(network.blocked).toEqual([]);
  });
});
