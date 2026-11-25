/**
 * Login and Signup through the app's real session code (session mode: real store, real Apollo client, stubbed fetch).
 *
 * Targets:
 * - apps/backend/src/hooks/mutations/useAuthLoginMutation.ts › useAuthLoginMutation (logout first, scope, onCompleted)
 * - apps/backend/src/pages/Login/Login.tsx › Login (onSubmit)
 * - apps/backend/src/hooks/mutations/useUserSignupMutation.ts › useUserSignupMutation (onCompleted)
 * - apps/backend/src/pages/Signup/Signup.tsx › Signup (onSubmit)
 * - apps/backend/src/services/user.ts › login
 */
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { Signup } from "~/pages/Signup/Signup";
import { authentication } from "~/services";
import { httpAnswer, useSessionMode } from "../../support/session";
import { fakeAuthTokens } from "../../support/tokens";
import { locationHandlers, userHandlers } from "../../support/data";
import { BUG_ASSERT } from "../form-messages-other/helpers";

const byId = (id: string) =>
  page.elementLocator(document.getElementById(id) as HTMLElement);

describe("Login with session mode", () => {
  const session = useSessionMode();

  it("a login logs out first, sends authLogin with the scope, and lands on /locations (U-UI3)", async () => {
    session.setHandlers({
      ...locationHandlers(),
      ...userHandlers({ role: "editor" }),
    });
    // a token left over in memory: the login must clear it before the request goes out
    authentication.setAuthToken(fakeAuthTokens("editor").access);
    const r = session.render({ route: "/login" });

    await userEvent.type(
      page.getByRole("textbox", { name: "Email Address" }),
      "editor@test.local"
    );
    await userEvent.type(byId("password"), "a-password");
    await page.getByRole("button", { name: "Login", exact: true }).click();

    await expect.poll(() => r.history.location.pathname).toBe("/locations");
    expect(session.callsOf("authLogin")).toHaveLength(1);
    expect(session.lastCall("authLogin")?.variables).toEqual({
      scope: "backend",
      email: "editor@test.local",
      password: "a-password",
    });
    expect(session.lastCall("authLogin")?.authorization).toBeUndefined();
    expect(session.store.getState().user).toMatchObject({
      authenticated: true,
      appUserData: { id: 2, role: "editor" },
    });
    expect(authentication.getAuthToken()).not.toBeNull();
  });

  it("a failed login keeps the visitor on /login, logged out, with the form error (U-UI3)", async () => {
    session.setHandlers({
      authLogin: { errors: [{ message: "Invalid email or password" }] },
    });
    const r = session.render({ route: "/login" });

    await userEvent.type(
      page.getByRole("textbox", { name: "Email Address" }),
      "editor@test.local"
    );
    await userEvent.type(byId("password"), "wrong");
    await page.getByRole("button", { name: "Login", exact: true }).click();

    await expect
      .element(page.getByText("The login failed. Please try again."))
      .toBeVisible();
    expect(r.history.location.pathname).toBe("/login");
    expect(session.store.getState().user.authenticated).toBe(false);
    expect(authentication.getAuthToken()).toBeNull();
  });
});

describe("Login refused by the rate limit", () => {
  const session = useSessionMode();

  it("a login answered with HTTP 429 shows the same form error and keeps the visitor on /login (U-UI3)", async () => {
    session.setHandlers({
      authLogin: httpAnswer(429, {
        errors: [
          {
            message: "Too many requests, please try again later",
            extensions: { code: "TOO_MANY_REQUESTS" },
          },
        ],
      }),
    });
    const r = session.render({ route: "/login" });

    await userEvent.type(
      page.getByRole("textbox", { name: "Email Address" }),
      "editor@test.local"
    );
    await userEvent.type(byId("password"), "a-password");
    await page.getByRole("button", { name: "Login", exact: true }).click();

    // the link chain does not retry a 429 of a mutation: the form error shows after the first answer
    await expect
      .element(page.getByText("The login failed. Please try again."), {
        timeout: 15000,
      })
      .toBeVisible();
    expect(r.history.location.pathname).toBe("/login");
    expect(session.store.getState().user.authenticated).toBe(false);
    expect(authentication.getAuthToken()).toBeNull();
  });
});

describe("Signup with session mode", () => {
  const session = useSessionMode();

  it("after a successful signup the new user is logged in (U-UI5)", async () => {
    session.setHandlers(userHandlers({ role: "user" }));
    const r = session.render({ route: "/register", ui: <Signup /> });
    await expect.element(byId("confirmPassword")).toBeVisible();
    await userEvent.type(byId("firstName"), "Erika");
    await userEvent.type(byId("lastName"), "Muster");
    await userEvent.type(byId("email"), "erika@test.local");
    await userEvent.type(byId("password"), "a-long-enough-password");
    await userEvent.type(byId("confirmPassword"), "a-long-enough-password");
    await page.getByText("I do accept the terms and conditions").click();

    await page
      .elementLocator(
        document.querySelector('form button[type="submit"]') as HTMLElement
      )
      .click();

    await expect.poll(() => r.history.location.pathname).toBe("/");
    expect(session.callsOf("userSignup")).toHaveLength(1);
    await expect
      .poll(() => session.store.getState().user.authenticated, BUG_ASSERT)
      .toBe(true);
    expect(authentication.getAuthToken()).not.toBeNull();
  });
});
