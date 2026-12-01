/**
 * Users screenshot baselines for the Chakra upgrade (project "visual", never in the gate; baselines are generated on the
 * owner's machine). Page shots are full-page shots; the delete dialog is an element shot.
 *
 * U-V1 Login untouched, with the e-mail field focused (the one deliberate focus shot), after an empty submit, and after a
 * wrong password; U-V2 PasswordRequest untouched, with an invalid e-mail, and the "Thank you" state; U-V3 PasswordReset after an empty submit, with a short password and a mismatch, and the success state; U-V4
 * EmailConfirmation confirmed, with an error while logged in (button "Request a new verification email"), and with an error
 * while logged out (text "Please login to request another verification email"); U-V5 NotFound (logged in: a logged-out visitor is sent to /login); U-V6 Users list with 69 users
 * (three pages; users have no export); U-V7 Users Create after an empty submit, with invalid values, and with an e-mail that
 * is taken (server error); U-V8 Users Update form and the delete dialog (element shot); U-V9 Profile Index, Profile Update
 * loaded and with field errors, Profile Password with field errors.
 *
 * Not pictured: Signup (the route `/register` is not registered while open registration is off), the profile picture block
 * (`enableProfilePicture` is off), and the rules whose message the form shows only through the generic write error (the
 * server's "Email already taken" appears as the general error text, not as a field message).
 *
 * Stability as in tours.visual.spec.ts: viewport 1280×900, en-GB, Europe/Berlin; browser clock fixed at VISUAL_NOW once the
 * screen is loaded; fonts awaited; mouse parked in a corner; the focused element blurred and the window at the top before each
 * page shot. No map on any of these screens, so nothing is masked.
 * Update baselines after an intended UI change: `npm run test:e2e:visual -- --update-snapshots`.
 */
import type { APIRequestContext, Page } from "@playwright/test";
import { test, expect } from "../../support/network";
import { resetAndSeed, e2eDb, waitForToken } from "../../support/db";
import { loginAs, loginWithSession } from "../../support/auth";
import { usersSeveralPages } from "../../support/scenarios";
import { API_URL } from "../../paths";
import { settle, shootOpen } from "../../support/visual";
import { openProfile, openUsersList, userRow } from "../users/helpers";

const SHOT = {
  animations: "disabled",
  caret: "hide",
  maxDiffPixelRatio: 0.001,
} as const;
const FULL = { ...SHOT, fullPage: true } as const;

/** Wait until the window does not scroll any more (the forms scroll to the first error smoothly). */
async function scrollAtRest(page: Page) {
  await expect
    .poll(async () => {
      const a = await page.evaluate(() => window.scrollY);
      await page.waitForTimeout(250);
      return a === (await page.evaluate(() => window.scrollY));
    })
    .toBe(true);
}

/** Blur the focused element, let any scroll end, back to the top of the page. */
async function blurAtTop(page: Page) {
  await page.evaluate(() =>
    (document.activeElement as HTMLElement | null)?.blur()
  );
  await scrollAtRest(page);
  await page.evaluate(() =>
    window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior })
  );
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
}

async function shoot(page: Page, name: string) {
  await blurAtTop(page);
  await settle(page);
  await expect(page).toHaveScreenshot(name, FULL);
}

const requiredError = (page: Page) =>
  page.getByText("This field is a required field", { exact: true });
const EMAIL_TAKEN =
  "The given email address is already in use. Maybe you did forget your password?";

/** A verification token of the baseline editor, asked for through the API (the stack has no mail server). */
async function verifyTokenOfEditor(
  request: APIRequestContext,
  editor: { id: number; email: string; password: string }
) {
  await e2eDb().user.update({
    where: { id: editor.id },
    data: { emailVerified: false },
  });
  const post = async (query: string, headers: Record<string, string> = {}) =>
    (
      await request.post(`${API_URL}/graphql`, {
        headers,
        data: { query, variables: {} },
      })
    ).json();
  const login = await post(
    `mutation { authLogin(scope: "backend", email: "${editor.email}", password: "${editor.password}") { tokens { access { token } } } }`
  );
  const access = login.data.authLogin.tokens.access.token as string;
  await post(
    `mutation { authRequestEmailVerificationEmail(scope: "backend", userId: ${editor.id}) { result } }`,
    { authorization: `Bearer ${access}` }
  );
  return waitForToken(editor.id, "verifyEmail");
}

test.describe("Users screenshots @users @visual", () => {
  test("login, untouched form (U-V1)", async ({ page }) => {
    await resetAndSeed();
    await page.goto("/login");
    await expect(page.getByRole("button", { name: "Login" })).toBeVisible();
    await shoot(page, "uv1-login-initial.png");
  });

  test("login, e-mail field focused (U-V1)", async ({ page }) => {
    await resetAndSeed();
    await page.goto("/login");
    await expect(page.getByRole("button", { name: "Login" })).toBeVisible();
    await page.getByLabel("Email Address").focus();
    await expect(page.getByLabel("Email Address")).toBeFocused();
    // no blur: the focus ring is what this shot pictures
    await shootOpen(page, "uv1-login-focus.png");
  });

  test("password request, untouched form (U-V2)", async ({ page }) => {
    await resetAndSeed();
    await page.goto("/forgot-password");
    await expect(
      page.getByRole("button", { name: "Request reset link" })
    ).toBeVisible();
    await shoot(page, "uv2-password-request-initial.png");
  });

  test("login after an empty submit (U-V1)", async ({ page }) => {
    await resetAndSeed();
    await page.goto("/login");
    await page.getByRole("button", { name: "Login" }).click();
    await expect(
      page.getByText("Please enter your email address", { exact: true })
    ).toBeVisible();
    await expect(
      page.getByText("Please enter your password", { exact: true })
    ).toBeVisible();
    await shoot(page, "uv1-login-empty.png");
  });

  test("login after a wrong password (U-V1)", async ({ page }) => {
    const { base } = await resetAndSeed();
    await page.goto("/login");
    await page.getByLabel("Email Address").fill(base.users.editor.email);
    await page.getByLabel("Your password").fill("not-the-password");
    await page.getByRole("button", { name: "Login" }).click();
    await expect(
      page.getByText("The login failed. Please try again.", { exact: true })
    ).toBeVisible();
    await shoot(page, "uv1-login-wrong-password.png");
  });

  test("password request with an invalid e-mail address (U-V2)", async ({
    page,
  }) => {
    await resetAndSeed();
    await page.goto("/forgot-password");
    await page.getByLabel("Email Address").fill("kein-email");
    await page.getByRole("button", { name: "Request reset link" }).click();
    await expect(
      page.getByText("This field must be a valid email address", {
        exact: true,
      })
    ).toBeVisible();
    await shoot(page, "uv2-password-request-invalid.png");
  });

  test("password request, the thank-you state (U-V2)", async ({ page }) => {
    const { base } = await resetAndSeed();
    await page.goto("/forgot-password");
    await page.getByLabel("Email Address").fill(base.users.editor.email);
    await page.getByRole("button", { name: "Request reset link" }).click();
    await expect(
      page.getByText(
        "If this email address is registered, we have sent a link to reset the password",
        { exact: false }
      )
    ).toBeVisible();
    await shoot(page, "uv2-password-request-thanks.png");
  });

  test("password reset after an empty submit (U-V3)", async ({ page }) => {
    await resetAndSeed();
    await page.goto("/reset-password?token=sichtprobe");
    await page.getByRole("button", { name: "Change password" }).click();
    await expect(
      page.getByText("Please enter your new password", { exact: true })
    ).toBeVisible();
    await expect(
      page.getByText("Please confirm your new password", { exact: true })
    ).toBeVisible();
    await shoot(page, "uv3-password-reset-empty.png");
  });

  test("password reset with a short password and a mismatch (U-V3)", async ({
    page,
  }) => {
    await resetAndSeed();
    await page.goto("/reset-password?token=sichtprobe");
    await page.locator("#newPassword").fill("kurz");
    await page.locator("#confirmPassword").fill("anders");
    await page.getByRole("button", { name: "Change password" }).click();
    await expect(
      page.getByText("The passwords do not match", { exact: true })
    ).toBeVisible();
    await expect(
      page.getByText(/must be at least .*characters long/)
    ).toBeVisible();
    await shoot(page, "uv3-password-reset-invalid.png");
  });

  test("password reset, the success state (U-V3)", async ({ page }) => {
    const { base } = await resetAndSeed();
    await page.goto("/forgot-password");
    await page.getByLabel("Email Address").fill(base.users.editor.email);
    await page.getByRole("button", { name: "Request reset link" }).click();
    const token = await waitForToken(base.users.editor.id, "resetPassword");
    await page.goto(`/reset-password?token=${encodeURIComponent(token)}`);
    await page.locator("#newPassword").fill("neues-passwort-2026");
    await page.locator("#confirmPassword").fill("neues-passwort-2026");
    await page.getByRole("button", { name: "Change password" }).click();
    await expect(page.getByText("Your password has been reset.")).toBeVisible();
    await shoot(page, "uv3-password-reset-done.png");
  });

  test("e-mail confirmation, confirmed (U-V4)", async ({ page, request }) => {
    const { base } = await resetAndSeed();
    const token = await verifyTokenOfEditor(request, base.users.editor);
    await page.goto(`/email-confirmation?token=${encodeURIComponent(token)}`);
    await expect(
      page.getByText("Your email has been confirmed.")
    ).toBeVisible();
    await shoot(page, "uv4-email-confirmed.png");
  });

  test("e-mail confirmation, error while logged in (U-V4)", async ({
    page,
  }) => {
    await resetAndSeed();
    await loginWithSession(page, "editor");
    await page.goto("/email-confirmation?token=kaputt");
    await expect(
      page.getByRole("button", { name: "Request a new verification email." })
    ).toBeVisible();
    await shoot(page, "uv4-email-error-logged-in.png");
  });

  test("e-mail confirmation, error while logged out (U-V4)", async ({
    page,
  }) => {
    await resetAndSeed();
    await page.goto("/email-confirmation?token=kaputt");
    await expect(
      page.getByText("Please login to request another verification email.", {
        exact: false,
      })
    ).toBeVisible();
    await shoot(page, "uv4-email-error-logged-out.png");
  });

  test("not found page (U-V5)", async ({ page }) => {
    await resetAndSeed();
    // a logged-out visitor on an unknown path is sent to /login, so the page is pictured for a logged-in user
    await loginWithSession(page, "editor");
    await page.goto("/no-such-page");
    await expect(
      page.getByRole("heading", { name: "Not found" })
    ).toBeVisible();
    await shoot(page, "uv5-not-found.png");
  });

  test("users list with several pages, full page (U-V6)", async ({ page }) => {
    const { f } = await resetAndSeed();
    await usersSeveralPages(f);
    await loginAs(page, "administrator");
    await openUsersList(page);
    await expect(
      page.getByText("Total count: 69", { exact: true })
    ).toBeVisible();
    // the list opens by last name ascending: the first seeded user is on page 1
    await expect(userRow(page, "nutzer-01@example.test")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "goto page number 3" })
    ).toBeVisible();
    await shoot(page, "uv6-users-list.png");
  });

  async function chooseRole(page: Page, role: string) {
    await page.locator("#role").click();
    await page.getByRole("option", { name: role, exact: true }).click();
  }

  async function openUserCreate(page: Page) {
    await loginAs(page, "administrator");
    await openUsersList(page);
    await page.getByRole("link", { name: "Add user" }).click();
    await expect(page).toHaveURL(/\/users\/create\/?$/);
    await expect(page.locator("#confirmPassword")).toBeVisible();
  }

  test("users create form after an empty submit, full page (U-V7)", async ({
    page,
  }) => {
    await resetAndSeed();
    await openUserCreate(page);
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(requiredError(page).first()).toBeVisible();
    await shoot(page, "uv7-user-create-empty.png");
  });

  test("users create form with invalid values, full page (U-V7)", async ({
    page,
  }) => {
    await resetAndSeed();
    await openUserCreate(page);
    await page.getByLabel("First Name").fill("Erika");
    await page.getByLabel("Last Name").fill("Muster");
    await page.getByLabel("Email Address").fill("kein-email");
    await chooseRole(page, "Editor");
    await page.locator("#password").fill("kurz");
    await page.locator("#confirmPassword").fill("anders");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(
      page.getByText("This field must be a valid email address", {
        exact: true,
      })
    ).toBeVisible();
    await expect(
      page.getByText("The passwords do not match", { exact: true })
    ).toBeVisible();
    await expect(
      page.getByText(/must be at least .*characters long/)
    ).toBeVisible();
    await shoot(page, "uv7-user-create-invalid.png");
  });

  test("users create form with an e-mail address that is taken, full page (U-V7)", async ({
    page,
  }) => {
    const { base } = await resetAndSeed();
    await openUserCreate(page);
    await page.getByLabel("First Name").fill("Erika");
    await page.getByLabel("Last Name").fill("Muster");
    await page.getByLabel("Email Address").fill(base.users.editor.email);
    await chooseRole(page, "Editor");
    await page.locator("#password").fill("neues-passwort-2026");
    await page.locator("#confirmPassword").fill("neues-passwort-2026");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText(EMAIL_TAKEN, { exact: true })).toBeVisible();
    await shoot(page, "uv7-user-create-email-taken.png");
  });

  test("users update form, full page (U-V8)", async ({ page }) => {
    const { f } = await resetAndSeed();
    const user = await f.user({
      role: "contributor",
      email: "erika.muster@example.test",
      firstName: "Erika",
      lastName: "Muster",
    });
    await loginAs(page, "administrator");
    await openUsersList(page);
    await userRow(page, "erika.muster@example.test")
      .getByRole("link", { name: "Edit user" })
      .click();
    await expect(page).toHaveURL(new RegExp(`/users/update/${user.id}/?$`));
    await expect(page.getByLabel("First Name")).toHaveValue("Erika");
    await shoot(page, "uv8-user-update.png");
  });

  test("users delete dialog (U-V8)", async ({ page }) => {
    const { f } = await resetAndSeed();
    await f.user({
      role: "contributor",
      email: "erika.muster@example.test",
      firstName: "Erika",
      lastName: "Muster",
    });
    await loginAs(page, "administrator");
    await openUsersList(page);
    await userRow(page, "erika.muster@example.test")
      .getByRole("button", { name: "Delete user" })
      .click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toBeVisible();
    await expect(
      dialog.getByRole("button", { name: "Delete", exact: true })
    ).toBeDisabled();
    await settle(page);
    await expect(dialog).toHaveScreenshot("uv8-user-delete-dialog.png", SHOT);
  });

  test("profile page, full page (U-V9)", async ({ page }) => {
    await resetAndSeed();
    await loginAs(page, "editor");
    await openProfile(page, "Editor Test");
    await expect(
      page.getByRole("link", { name: "Update password" })
    ).toBeVisible();
    await expect(
      page.getByText("editor@test.local", { exact: true })
    ).toBeVisible();
    await shoot(page, "uv9-profile.png");
  });

  test("profile update form, loaded (U-V9)", async ({ page }) => {
    await resetAndSeed();
    await loginAs(page, "editor");
    await openProfile(page, "Editor Test");
    await page.getByRole("link", { name: "Update profile" }).click();
    await expect(page.getByLabel("First Name")).toHaveValue("Editor");
    await shoot(page, "uv9-profile-update.png");
  });

  test("profile update form with field errors (U-V9)", async ({ page }) => {
    await resetAndSeed();
    await loginAs(page, "editor");
    await openProfile(page, "Editor Test");
    await page.getByRole("link", { name: "Update profile" }).click();
    await expect(page.getByLabel("First Name")).toHaveValue("Editor");
    await page.getByLabel("First Name").fill("");
    await page.getByLabel("Email Address").fill("kein-email");
    await page.getByRole("button", { name: "Update", exact: true }).click();
    await expect(
      page.getByText("Please enter your first name", { exact: true })
    ).toBeVisible();
    await expect(
      page.getByText("This field must be a valid email address", {
        exact: true,
      })
    ).toBeVisible();
    await shoot(page, "uv9-profile-update-errors.png");
  });

  test("profile password form with field errors (U-V9)", async ({ page }) => {
    await resetAndSeed();
    await loginAs(page, "editor");
    await openProfile(page, "Editor Test");
    await page.getByRole("link", { name: "Update password" }).click();
    await expect(page).toHaveURL(/\/profile\/password$/);
    await page.locator("#newPassword").fill("kurz");
    await page.locator("#confirmPassword").fill("anders");
    await page.getByRole("button", { name: "Update", exact: true }).click();
    await expect(
      page.getByText("The passwords do not match", { exact: true })
    ).toBeVisible();
    await shoot(page, "uv9-profile-password-errors.png");
  });
});
