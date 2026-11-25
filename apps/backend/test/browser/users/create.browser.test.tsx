/**
 * Users Create screen (modules/Users/Create.tsx › Create, hooks/useUserCreateMutation.ts ›
 * useUserCreateMutation, forms/UserForm.tsx › UserForm).
 *
 * Field messages of this form are pinned in form-messages-other/users-profile.browser.test.tsx.
 */
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { UsersCreate } from "~/modules/Users/Create";
import { present } from "../../support/narrow";
import { renderWithProviders } from "../../support/render";
import type { GqlHandler } from "../../support/apollo";
import { USER_CREATE_ROUTE, userHandlers } from "../../support/data";
import {
  byId,
  shown,
  savedToasts,
  savedToastsAddedSince,
  submit,
  WRITE_ERROR,
} from "./helpers";

const PASSWORD = "a-long-enough-password";

const renderCreate = (userCreate?: GqlHandler) => {
  const handlers = userHandlers();
  return renderWithProviders(<UsersCreate />, {
    ...USER_CREATE_ROUTE,
    user: "administrator",
    handlers: userCreate ? { ...handlers, userCreate } : handlers,
  });
};

const fill = async () => {
  await expect.element(await shown("confirmPassword")).toBeVisible();
  await userEvent.type(byId("firstName"), "Erika");
  await userEvent.type(byId("lastName"), "Muster");
  await userEvent.type(byId("email"), "erika@test.local");
  await userEvent.type(byId("password"), PASSWORD);
  await userEvent.type(byId("confirmPassword"), PASSWORD);
  await byId("role").click();
  await page.getByRole("option", { name: "Editor", exact: true }).click();
};

describe("Users Create", () => {
  it("a filled form sends userCreate with the data, userBanned false, acceptedTerms true and no confirmPassword, then shows a toast and the list (U-UI43)", async () => {
    const r = renderCreate();
    await fill();
    const toastsBefore = savedToasts();

    await submit().click();

    await expect.poll(() => r.apollo.callsOf("userCreate").length).toBe(1);
    const call = present(
      r.apollo.lastCall("userCreate"),
      "the userCreate call"
    );
    expect(call.variables.scope).toBe("backend");
    expect(call.variables.data).toEqual({
      firstName: "Erika",
      lastName: "Muster",
      email: "erika@test.local",
      role: "editor",
      password: PASSWORD,
      userBanned: false,
      acceptedTerms: true,
      ownsEventImports: false,
      ownsContentOnDelete: false,
      ownsSubmittedSuggestions: false,
    });
    expect(
      "confirmPassword" in JSON.parse(JSON.stringify(call.variables.data))
    ).toBe(false);
    await expect.poll(() => r.history.location.pathname).toBe("/users");
    await expect.poll(savedToastsAddedSince(toastsBefore)).toBeGreaterThan(0);
  });

  it("an error answer shows the general write error, stays on the form and shows no toast (U-UI43)", async () => {
    const r = renderCreate(() => ({
      errors: [{ message: "Something broke" }],
    }));
    await fill();
    const toastsBefore = savedToasts();

    await submit().click();

    await expect
      .element(page.getByText(WRITE_ERROR, { exact: false }))
      .toBeVisible();
    expect(r.apollo.callsOf("userCreate")).toHaveLength(1);
    expect(r.history.location.pathname).toBe("/users/create");
    expect(savedToastsAddedSince(toastsBefore)()).toBe(0);
  });

  it("the create form has no ban switch and its password fields autocomplete as new-password (U-UI43)", async () => {
    renderCreate();
    await expect.element(await shown("confirmPassword")).toBeVisible();

    expect(
      page
        .getByRole("checkbox", { name: "Ban user on the platform" })
        .elements()
    ).toHaveLength(0);
    expect(byId("password").element().getAttribute("autocomplete")).toBe(
      "new-password"
    );
    expect(byId("confirmPassword").element().getAttribute("autocomplete")).toBe(
      "new-password"
    );
  });
});
