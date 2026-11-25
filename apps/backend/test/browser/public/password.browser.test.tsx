/**
 * PasswordRequest, PasswordReset and PasswordHasBeenReset pages (the empty PasswordReset form is pinned elsewhere).
 *
 * Targets:
 * - apps/backend/src/pages/ChangePassword/PasswordRequest.tsx › PasswordRequest (onSubmit, thank-you state)
 * - apps/backend/src/pages/ChangePassword/PasswordReset.tsx › PasswordReset (token redirect, onSubmit, success state, form error text)
 * - apps/backend/src/pages/ChangePassword/PasswordHasBeenReset.tsx › PasswordReset (text, login link)
 * - apps/backend/src/hooks/mutations/useAuthPasswordRequestMutation.ts › useAuthPasswordRequestMutation
 * - apps/backend/src/hooks/mutations/useAuthPasswordResetMutation.ts › useAuthPasswordResetMutation
 */
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import i18n from "i18next";
import { PasswordRequest } from "~/pages/ChangePassword/PasswordRequest";
import { PasswordReset } from "~/pages/ChangePassword/PasswordReset";
import { PasswordReset as PasswordHasBeenReset } from "~/pages/ChangePassword/PasswordHasBeenReset";
import { renderWithProviders } from "../../support/render";
import { userHandlers } from "../../support/data";
import { textbox } from "../form-messages-other/helpers";

const byId = (id: string) =>
  page.elementLocator(document.getElementById(id) as HTMLElement);
const PASSWORD = "a-long-enough-password";
const requestButton = () =>
  page.getByRole("button", { name: "Request reset link", exact: true });

const renderRequest = (handlers: Record<string, any> = userHandlers()) =>
  renderWithProviders(<PasswordRequest />, {
    route: "/forgot-password",
    user: null,
    handlers,
  });

describe("PasswordRequest", () => {
  it("an empty form shows the required message and sends nothing (U-UI7)", async () => {
    const r = renderRequest();
    await expect.element(textbox("Email Address")).toBeVisible();

    await requestButton().click();

    await expect.element(textbox("Email Address")).toBeInvalid();
    await expect
      .element(textbox("Email Address"))
      .toHaveAccessibleDescription("Please enter your email address");
    expect(r.apollo.callsOf("authPasswordRequest")).toHaveLength(0);
  });

  it("a malformed e-mail shows the format error and sends nothing (U-UI7)", async () => {
    const r = renderRequest();
    await userEvent.type(textbox("Email Address"), "not-an-email");

    await requestButton().click();

    await expect
      .element(textbox("Email Address"))
      .toHaveAccessibleDescription("This field must be a valid email address");
    expect(r.apollo.callsOf("authPasswordRequest")).toHaveLength(0);
  });

  it("success sends authPasswordRequest with the scope and the e-mail and shows the thank-you state (U-UI7)", async () => {
    const r = renderRequest();
    await userEvent.type(textbox("Email Address"), "editor@test.local");

    await requestButton().click();

    await expect
      .element(page.getByRole("heading", { name: "Thank you!" }))
      .toBeVisible();
    await expect
      .element(
        page.getByText(
          "If this email address is registered, we have sent a link to reset the password",
          { exact: false }
        )
      )
      .toBeVisible();
    expect(r.apollo.callsOf("authPasswordRequest")).toHaveLength(1);
    expect(r.apollo.lastCall("authPasswordRequest")?.variables).toEqual({
      scope: "backend",
      email: "editor@test.local",
    });
  });

  it("the German thank-you text does not say the address is registered", async () => {
    await i18n.changeLanguage("de");
    renderRequest();
    await userEvent.type(textbox("Email-Adresse"), "unbekannt@test.local");

    await page
      .getByRole("button", {
        name: "Link zum Zurücksetzen anfordern",
        exact: true,
      })
      .click();

    await expect
      .element(
        page.getByText(
          "Falls diese E-Mail-Adresse registriert ist, haben wir einen Link zum Zurücksetzen des Passworts an sie gesendet.",
          { exact: false }
        )
      )
      .toBeVisible();
  });

  it("an error answer shows the form error and keeps the form (U-UI7)", async () => {
    const r = renderRequest({
      authPasswordRequest: { errors: [{ message: "Something failed" }] },
    });
    await userEvent.type(textbox("Email Address"), "editor@test.local");

    await requestButton().click();

    await expect
      .element(
        page.getByText("The reset request has failed. Please try again.")
      )
      .toBeVisible();
    await expect.element(requestButton()).toBeVisible();
    expect(r.apollo.callsOf("authPasswordRequest")).toHaveLength(1);
  });
});

describe("PasswordReset", () => {
  const renderReset = (
    route: string,
    handlers: Record<string, any> = userHandlers()
  ) =>
    renderWithProviders(<PasswordReset />, {
      route,
      path: "/reset-password",
      user: null,
      handlers,
    });
  const fill = async () => {
    await expect.element(byId("confirmPassword")).toBeVisible();
    await userEvent.type(byId("newPassword"), PASSWORD);
    await userEvent.type(byId("confirmPassword"), PASSWORD);
  };
  const submit = () =>
    page
      .elementLocator(
        document.querySelector('form button[type="submit"]') as HTMLElement
      )
      .click();

  it("without a token in the URL the page goes to /login (U-UI8)", async () => {
    const r = renderReset("/reset-password");

    await expect.poll(() => r.history.location.pathname).toBe("/login");
  });

  it("success sends authPasswordReset with the new password and the token and shows 'Goto login' (U-UI8)", async () => {
    const r = renderReset("/reset-password?token=the-reset-token");
    await fill();

    await submit();

    await expect
      .element(page.getByText("Your password has been reset."))
      .toBeVisible();
    expect(r.apollo.callsOf("authPasswordReset")).toHaveLength(1);
    expect(r.apollo.lastCall("authPasswordReset")?.variables).toEqual({
      password: PASSWORD,
      token: "the-reset-token",
    });
    await page.getByRole("link", { name: "Goto login" }).click();
    expect(r.history.location.pathname).toBe("/login");
  });

  it("an error answer keeps the form, shows a form error and no success state (U-UI8)", async () => {
    const r = renderReset("/reset-password?token=the-reset-token", {
      authPasswordReset: { errors: [{ message: "Token expired" }] },
    });
    await fill();

    await submit();

    await expect
      .poll(() => document.querySelector("p.form-error"))
      .not.toBeNull();
    await expect
      .element(
        page.getByRole("button", { name: "Change password", exact: true })
      )
      .toBeVisible();
    expect(
      page.getByText("Your password has been reset.").elements()
    ).toHaveLength(0);
    expect(r.apollo.callsOf("authPasswordReset")).toHaveLength(1);
  });

  it("[BUG] KB-11010 the form error of a failed reset reads 'The request has failed. Please try again.', not a translation key (U-UI8)", async () => {
    renderReset("/reset-password?token=the-reset-token", {
      authPasswordReset: { errors: [{ message: "Token expired" }] },
    });
    await fill();

    await submit();

    await expect
      .poll(() => document.querySelector("p.form-error"))
      .not.toBeNull();
    expect(document.querySelector("p.form-error")?.textContent).toBe(
      "The request has failed. Please try again."
    );
  });
});

describe("PasswordHasBeenReset", () => {
  it("shows the text and a 'Goto login' link to /login (U-UI9)", async () => {
    const r = renderWithProviders(<PasswordHasBeenReset />, {
      route: "/password-has-been-reset",
      user: null,
    });

    await expect
      .element(page.getByRole("heading", { name: "Thank you!" }))
      .toBeVisible();
    await expect
      .element(
        page.getByText("Your password has been changed. Please login again.")
      )
      .toBeVisible();
    await page.getByRole("link", { name: "Goto login" }).click();
    expect(r.history.location.pathname).toBe("/login");
  });
});
