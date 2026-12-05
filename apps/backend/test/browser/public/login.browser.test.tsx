/**
 * Login page: a malformed e-mail, a failed login, and the links of the page.
 *
 * Targets:
 * - apps/backend/src/pages/Login/Login.tsx › Login (onSubmit, form error, links)
 * - apps/backend/src/validation/UserLoginValidationSchema.ts › UserLoginValidationSchema (email format)
 * - apps/backend/src/hooks/mutations/useAuthLoginMutation.ts › useAuthLoginMutation (execute: variables)
 */
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { Login } from "~/pages/Login/Login";
import type { GqlHandlers } from "../../support/apollo";
import { renderWithProviders } from "../../support/render";
import { textbox } from "../form-messages-other/helpers";

const byId = (id: string) =>
  page.elementLocator(document.getElementById(id) as HTMLElement);

const renderLogin = (
  handlers: GqlHandlers = {},
  config: Record<string, unknown> = {}
) =>
  renderWithProviders(<Login />, {
    route: "/login",
    path: "/login",
    user: null,
    handlers,
    config,
  });

describe("Login page", () => {
  it("a malformed e-mail shows the e-mail format error and sends no authLogin (U-UI1)", async () => {
    const r = renderLogin({ authLogin: { data: { authLogin: null } } });
    await expect.element(textbox("Email Address")).toBeVisible();

    await userEvent.type(textbox("Email Address"), "not-an-email");
    await userEvent.type(byId("password"), "a-password");
    await page.getByRole("button", { name: "Login", exact: true }).click();

    await expect.element(textbox("Email Address")).toBeInvalid();
    await expect
      .element(textbox("Email Address"))
      .toHaveAccessibleDescription("This field must be a valid email address");
    expect(r.apollo.callsOf("authLogin")).toHaveLength(0);
  });

  it("an authLogin error answer shows 'The login failed. Please try again.' (U-UI2)", async () => {
    const r = renderLogin({
      authLogin: { errors: [{ message: "Invalid email or password" }] },
    });
    await expect.element(textbox("Email Address")).toBeVisible();

    await userEvent.type(textbox("Email Address"), "editor@test.local");
    await userEvent.type(byId("password"), "wrong-password");
    await page.getByRole("button", { name: "Login", exact: true }).click();

    await expect
      .element(page.getByText("The login failed. Please try again."))
      .toBeVisible();
    expect(r.apollo.callsOf("authLogin")).toHaveLength(1);
    expect(r.apollo.lastCall("authLogin")?.variables).toMatchObject({
      email: "editor@test.local",
      password: "wrong-password",
    });
    expect(r.history.location.pathname).toBe("/login");
  });

  it("the 'Forgot your password?' link goes to /forgot-password (U-UI2)", async () => {
    const r = renderLogin();

    await page.getByRole("link", { name: "Forgot your password?" }).click();

    expect(r.history.location.pathname).toBe("/forgot-password");
  });

  it("the register link is hidden by default and shown with open registration (U-UI2)", async () => {
    const hidden = renderLogin({}, { enableOpenRegistration: false });
    await expect
      .element(page.getByRole("heading", { name: "Login" }))
      .toBeVisible();
    expect(
      page.getByRole("link", { name: "Register as new user" }).elements()
    ).toHaveLength(0);
    hidden.unmount();

    const shown = renderLogin({}, { enableOpenRegistration: true });
    await expect
      .element(page.getByRole("link", { name: "Register as new user" }))
      .toBeVisible();
    await page.getByRole("link", { name: "Register as new user" }).click();
    expect(shown.history.location.pathname).toBe("/register");
  });
});
