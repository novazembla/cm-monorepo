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
import { Signup } from "~/pages/Signup/Signup";
import { PasswordReset } from "~/pages/ChangePassword/PasswordReset";
import { renderWithProviders } from "../../support/render";
import { BUG_ASSERT, button, hasStar, textbox } from "./helpers";

const never = () => new Promise<never>(() => undefined);
const byId = (id: string) =>
  page.elementLocator(document.getElementById(id) as HTMLElement);
const PASSWORD = "a-long-enough-password";

const renderSignup = (language: "en" | "de" = "en", userSignup: any = never) =>
  renderWithProviders(<Signup />, {
    route: "/signup",
    path: "/signup",
    user: null,
    language,
    handlers: { userSignup },
  });

const renderReset = (language: "en" | "de" = "en") =>
  renderWithProviders(<PasswordReset />, {
    route: "/reset-password?token=reset-token",
    path: "/reset-password",
    user: null,
    language,
    handlers: { authPasswordReset: never },
  });

/** Waits until the form is rendered and returns its submit button (labels differ per language). */
const submitOf = async () => {
  await expect.element(byId("confirmPassword")).toBeVisible();
  return page.elementLocator(
    document.querySelector('form button[type="submit"]') as HTMLElement
  );
};

const fillSignup = async (skip: string[] = []) => {
  const values: [string, string][] = [
    ["firstName", "Erika"],
    ["lastName", "Muster"],
    ["email", "erika@test.local"],
    ["password", PASSWORD],
    ["confirmPassword", PASSWORD],
  ];
  for (const [id, text] of values)
    if (!skip.includes(id)) await userEvent.type(byId(id), text);
};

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
  it("[BUG] KB-10446 an empty password confirmation after a typed password asks to confirm the password", async () => {
    const r = renderSignup();
    await fillSignup(["confirmPassword"]);
    await page.getByText("I do accept the terms and conditions").click();

    await (await submitOf()).click();

    await expect.element(byId("confirmPassword")).toBeInvalid();
    await expect
      .element(byId("confirmPassword"), BUG_ASSERT)
      .toHaveAccessibleDescription("Please confirm your password");
    expect(r.apollo.callsOf("userSignup")).toHaveLength(0);
  });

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

  it("[BUG] KB-10444 the terms switch, without which the form cannot be sent, carries the required star", async () => {
    renderSignup();
    await expect
      .element(page.getByText("I do accept the terms and conditions"))
      .toBeVisible();
    const terms = page.getByRole("checkbox", {
      name: "I do accept the terms and conditions",
    });

    await expect.element(terms, BUG_ASSERT).toBeRequired();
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

  it("[BUG] KB-10447 German UI: two different passwords show a message at the confirmation field", async () => {
    renderSignup("de");
    await fillSignup(["confirmPassword"]);
    await userEvent.type(byId("confirmPassword"), "another-long-password");

    await (await submitOf()).click();

    await expect.element(byId("confirmPassword")).toBeInvalid();
    await expect
      .element(byId("confirmPassword"), BUG_ASSERT)
      .toHaveAccessibleDescription(/\S/);
  });

  it("[BUG] KB-10448 German UI: a short password names the minimum length of 10 characters", async () => {
    renderSignup("de");
    await fillSignup(["password", "confirmPassword"]);
    await userEvent.type(byId("password"), "kurz");

    await (await submitOf()).click();

    await expect
      .element(byId("password"))
      .toHaveAccessibleDescription(/zu kurz|10/);
    await expect
      .element(byId("password"), BUG_ASSERT)
      .toHaveAccessibleDescription(/10/);
  });
});

describe("Password reset", () => {
  it("[BUG] KB-10446 an empty password confirmation after a typed new password asks to confirm the new password", async () => {
    const r = renderReset();
    const submit = await submitOf();
    await userEvent.type(byId("newPassword"), PASSWORD);

    await submit.click();

    await expect.element(byId("confirmPassword")).toBeInvalid();
    await expect
      .element(byId("confirmPassword"), BUG_ASSERT)
      .toHaveAccessibleDescription("Please confirm your new password");
    expect(r.apollo.callsOf("authPasswordReset")).toHaveLength(0);
  });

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

  it("[BUG] KB-10447 German UI: two different new passwords show a message at the confirmation field", async () => {
    renderReset("de");
    const submit = await submitOf();
    await userEvent.type(byId("newPassword"), PASSWORD);
    await userEvent.type(byId("confirmPassword"), "another-long-password");

    await submit.click();

    await expect.element(byId("confirmPassword")).toBeInvalid();
    await expect
      .element(byId("confirmPassword"), BUG_ASSERT)
      .toHaveAccessibleDescription(/\S/);
  });

  it("[BUG] KB-10448 German UI: a short new password names the minimum length of 10 characters", async () => {
    renderReset("de");
    const submit = await submitOf();
    await userEvent.type(byId("newPassword"), "kurz");
    await userEvent.type(byId("confirmPassword"), "kurz");

    await submit.click();

    await expect
      .element(byId("newPassword"))
      .toHaveAccessibleDescription(/zu kurz|10/);
    await expect
      .element(byId("newPassword"), BUG_ASSERT)
      .toHaveAccessibleDescription(/10/);
  });
});
