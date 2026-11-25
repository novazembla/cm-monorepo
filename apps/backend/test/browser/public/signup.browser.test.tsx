/**
 * Signup page (rendered directly: the /register route exists only with open registration): the request it sends,
 * and the guard against a second registration while logged in.
 *
 * Targets:
 * - apps/backend/src/pages/Signup/Signup.tsx › Signup (onSubmit)
 * - apps/backend/src/hooks/mutations/useUserSignupMutation.ts › useUserSignupMutation (execute)
 */
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { Signup } from "~/pages/Signup/Signup";
import { renderWithProviders } from "../../support/render";
import { userHandlers } from "../../support/data";

const byId = (id: string) =>
  page.elementLocator(document.getElementById(id) as HTMLElement);
const PASSWORD = "a-long-enough-password";

const fill = async () => {
  await expect.element(byId("confirmPassword")).toBeVisible();
  await userEvent.type(byId("firstName"), "Erika");
  await userEvent.type(byId("lastName"), "Muster");
  await userEvent.type(byId("email"), "erika@test.local");
  await userEvent.type(byId("password"), PASSWORD);
  await userEvent.type(byId("confirmPassword"), PASSWORD);
  await page.getByText("I do accept the terms and conditions").click();
};

const submit = () =>
  page
    .elementLocator(
      document.querySelector('form button[type="submit"]') as HTMLElement
    )
    .click();

describe("Signup page", () => {
  it("a valid form sends userSignup with the scope and the typed fields, then goes to the start route (U-UI4)", async () => {
    const r = renderWithProviders(<Signup />, {
      route: "/register",
      user: null,
      handlers: userHandlers({ role: "user" }),
    });
    await fill();

    await submit();

    await expect.poll(() => r.apollo.callsOf("userSignup").length).toBe(1);
    expect(r.apollo.lastCall("userSignup")?.variables).toMatchObject({
      scope: "backend",
      firstName: "Erika",
      lastName: "Muster",
      email: "erika@test.local",
      password: PASSWORD,
    });
    await expect.poll(() => r.history.location.pathname).toBe("/");
  });

  it("a signup while logged in is refused by the hook: no request, and the page shows its form error (U-UI6)", async () => {
    const r = renderWithProviders(<Signup />, {
      route: "/register",
      user: "editor",
      handlers: userHandlers({ role: "user" }),
    });
    await fill();

    await submit();

    await expect
      .element(
        page.getByText(
          "We're sorry something went wrong. Please check your data and try again."
        )
      )
      .toBeVisible();
    expect(r.apollo.callsOf("userSignup")).toHaveLength(0);
    expect(r.history.location.pathname).toBe("/register");
  });
});
