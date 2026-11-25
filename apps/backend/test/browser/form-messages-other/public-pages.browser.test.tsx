/**
 * Field error messages of the public pages: Login, Signup and password reset
 * (pages/Login/Login.tsx, pages/Signup/Signup.tsx, pages/ChangePassword/PasswordReset.tsx and the
 * schemas in validation/). The signup route exists only with `enableOpenRegistration`, so the
 * Signup page component is rendered directly. German tests switch the UI language with
 * `language: "de"`; the fields are then found by their id.
 */
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { Login } from "~/pages/Login/Login";
import { renderWithProviders } from "../../support/render";
import {
  byId,
  fillSignup,
  renderReset,
  renderSignup,
  submitOf,
} from "./screens";
import { button, hasStar, textbox } from "./helpers";

describe("Login", () => {
  it("an empty login form shows the specific required messages at email and password", async () => {
    renderWithProviders(<Login />, {
      route: "/login",
      path: "/login",
      user: null,
      handlers: {},
    });
    await expect.element(textbox("Email Address")).toBeVisible();

    await button("Login").click();

    await expect
      .element(textbox("Email Address"))
      .toHaveAccessibleDescription("Please enter your email address");
    await expect
      .element(byId("password"))
      .toHaveAccessibleDescription("Please enter your password");
  });
});

describe("Signup", () => {
  it("two different passwords show 'The passwords do not match'", async () => {
    renderSignup();
    await fillSignup(["confirmPassword"]);
    await userEvent.type(byId("confirmPassword"), "another-long-password");

    await (await submitOf()).click();

    await expect
      .element(byId("confirmPassword"))
      .toHaveAccessibleDescription("The passwords do not match");
  });

  it("a short password shows the minimum length", async () => {
    renderSignup();
    await fillSignup(["password", "confirmPassword"]);
    await userEvent.type(byId("password"), "short");

    await (await submitOf()).click();

    await expect
      .element(byId("password"))
      .toHaveAccessibleDescription(
        "This field must be at least 10 characters long"
      );
  });

  it("the form cannot be sent without accepting the terms and shows a message at the switch", async () => {
    const r = renderSignup();
    await fillSignup();

    await (await submitOf()).click();

    await expect.element(page.getByText(/^Please accept/)).toBeVisible();
    expect(r.apollo.callsOf("userSignup")).toHaveLength(0);
  });

  it("first name, email and password carry the required star", async () => {
    renderSignup();
    await expect.element(byId("firstName")).toBeVisible();

    expect(hasStar("firstName")).toBe(true);
    expect(hasStar("email")).toBe(true);
    expect(hasStar("password")).toBe(true);
  });

  it("an email that is already registered shows the 'already in use' message above the form", async () => {
    const r = renderSignup("en", () => ({
      errors: [{ message: "Email already taken" }],
    }));
    await fillSignup();
    await page.getByText("I do accept the terms and conditions").click();

    await (await submitOf()).click();

    await expect.poll(() => r.apollo.callsOf("userSignup").length).toBe(1);
    await expect
      .element(page.getByText(/The given email address is already in use/))
      .toBeVisible();
  });
});

describe("Password reset", () => {
  it("an empty form asks for the new password and its confirmation", async () => {
    renderReset();
    const submit = await submitOf();

    await submit.click();

    await expect
      .element(byId("newPassword"))
      .toHaveAccessibleDescription("Please enter your new password");
    await expect
      .element(byId("confirmPassword"))
      .toHaveAccessibleDescription("Please confirm your new password");
  });
});
