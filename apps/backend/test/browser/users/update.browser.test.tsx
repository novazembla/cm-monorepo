/**
 * Users Update screen (modules/Users/Update.tsx › Update, hooks/useUserUpdateMutation.ts ›
 * useUserUpdateMutation, forms/UserForm.tsx › UserForm): the loaded user, the role select, the ban
 * switch with its danger-zone text, the submitted whitelist, the store update when the own user is
 * edited, and the own-user cases of the ban switch, the role and the e-mail.
 *
 * Field messages of this form are pinned in form-messages-other/users-profile.browser.test.tsx.
 */
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { UsersUpdate } from "~/modules/Users/Update";
import { present } from "../../support/narrow";
import { renderWithProviders } from "../../support/render";
import { renderAppRoutes } from "../../support/routes";
import type { GqlHandler } from "../../support/apollo";
import {
  userHandlers,
  userReadFixture,
  userUpdateRoute,
} from "../../support/data";
import {
  BUG_ASSERT,
  byId,
  shown,
  reserveHeaderSpace,
  savedToasts,
  savedToastsAddedSince,
  submit,
  WRITE_ERROR,
} from "./helpers";

const OTHER = userReadFixture({
  id: 7,
  firstName: "Edda",
  lastName: "Editor",
  email: "edda@test.local",
  role: "editor",
});

const renderUpdate = (
  user: Record<string, unknown>,
  userUpdate?: GqlHandler
) => {
  const handlers = userHandlers({ user });
  return renderWithProviders(<UsersUpdate />, {
    ...userUpdateRoute(user.id as number),
    user: "administrator",
    handlers: userUpdate ? { ...handlers, userUpdate } : handlers,
  });
};

describe("Users Update", () => {
  it("loads userRead with the id and scope and fills the form with the user (U-UI44)", async () => {
    const r = renderUpdate(OTHER);

    await expect.element(await shown("firstName")).toHaveValue("Edda");
    await expect.element(await shown("lastName")).toHaveValue("Editor");
    await expect.element(await shown("email")).toHaveValue("edda@test.local");
    expect(r.apollo.lastCall("userRead")?.variables).toEqual({
      id: 7,
      scope: "backend",
    });
    // the password fields exist on Create only
    expect(document.getElementById("password")).toBeNull();
  });

  it("the role select offers the four roles (U-UI44)", async () => {
    renderUpdate(OTHER);
    await expect.element(await shown("firstName")).toHaveValue("Edda");

    await byId("role").click();

    for (const name of ["User", "Contributor", "Editor", "Administrator"]) {
      await expect
        .element(page.getByRole("option", { name, exact: true }))
        .toBeVisible();
    }
  });

  it("switching the ban on shows the danger-zone text and off hides it (U-UI44)", async () => {
    renderUpdate(OTHER);
    await expect.element(await shown("firstName")).toHaveValue("Edda");
    const ban = page.getByRole("checkbox", {
      name: "Ban user on the platform",
    });
    expect(
      page.getByText("The user is/will be banned on the platform").elements()
    ).toHaveLength(0);

    await page.getByText("Ban user on the platform", { exact: true }).click();
    await expect.element(ban).toBeChecked();
    await expect
      .element(page.getByText("The user is/will be banned on the platform"))
      .toBeVisible();

    await page.getByText("Ban user on the platform", { exact: true }).click();
    await expect.element(ban).not.toBeChecked();
    expect(
      page.getByText("The user is/will be banned on the platform").elements()
    ).toHaveLength(0);
  });

  it("submit sends userUpdate(id, data) with the whitelisted fields only and shows a toast (U-UI44)", async () => {
    const r = renderUpdate({
      ...OTHER,
      emailVerified: true,
      createdAt: "2030-01-01T00:00:00.000Z",
    });
    await expect.element(await shown("firstName")).toHaveValue("Edda");
    const toastsBefore = savedToasts();

    await userEvent.fill(byId("firstName"), "Edith");
    await page.getByText("Ban user on the platform", { exact: true }).click();
    await submit().click();

    await expect.poll(() => r.apollo.callsOf("userUpdate").length).toBe(1);
    const { variables } = present(
      r.apollo.lastCall("userUpdate"),
      "the userUpdate call"
    );
    expect(variables.id).toBe(7);
    expect(variables.scope).toBe("backend");
    expect(variables.data).toEqual({
      firstName: "Edith",
      lastName: "Editor",
      email: "edda@test.local",
      role: "editor",
      userBanned: true,
      ownsEventImports: false,
      ownsContentOnDelete: false,
      ownsSubmittedSuggestions: false,
    });
    await expect.poll(savedToastsAddedSince(toastsBefore)).toBeGreaterThan(0);
  });

  it("an error answer shows the general write error and no toast (U-UI44)", async () => {
    const r = renderUpdate(OTHER, () => ({
      errors: [{ message: "Something broke" }],
    }));
    await expect.element(await shown("firstName")).toHaveValue("Edda");
    const toastsBefore = savedToasts();

    await userEvent.fill(byId("firstName"), "Edith");
    await submit().click();

    await expect
      .element(page.getByText(WRITE_ERROR, { exact: false }))
      .toBeVisible();
    expect(r.apollo.callsOf("userUpdate")).toHaveLength(1);
    expect(savedToastsAddedSince(toastsBefore)()).toBe(0);
  });

  it("editing a user other than the logged-in one leaves the own name in the store (U-UI45)", async () => {
    const r = renderUpdate(OTHER);
    await expect.element(await shown("firstName")).toHaveValue("Edda");

    await userEvent.fill(byId("firstName"), "Edith");
    await submit().click();
    await expect.poll(() => r.apollo.callsOf("userUpdate").length).toBe(1);

    expect(r.store.getState().user.appUserData?.firstName).toBe(
      "Administrator"
    );
  });

  it("editing the own user changes the name in the store and in the header (U-UI45)", async () => {
    reserveHeaderSpace();
    const own = userReadFixture({
      id: 1,
      firstName: "Administrator",
      lastName: "Test",
      email: "administrator@test.local",
      role: "administrator",
    });
    const r = renderAppRoutes({
      route: "/users/update/1",
      user: "administrator",
      emailVerified: "yes",
      handlers: userHandlers({ user: own }),
    });
    await expect.element(await shown("firstName")).toHaveValue("Administrator");

    await userEvent.fill(byId("firstName"), "Ada");
    await userEvent.fill(byId("lastName"), "Admin");
    await submit().click();

    await expect
      .poll(() => r.store.getState().user.appUserData?.firstName)
      .toBe("Ada");
    expect(r.store.getState().user.appUserData?.lastName).toBe("Admin");
    await expect
      .element(page.getByRole("button", { name: "Ada Admin" }))
      .toBeVisible();
    expect(r.store.getState().user.emailVerified).toBe("yes");
  });

  it("the Update screen of the own user offers no ban switch and no role change (U-UI46)", async () => {
    renderUpdate(
      userReadFixture({
        id: 1,
        firstName: "Administrator",
        lastName: "Test",
        email: "administrator@test.local",
        role: "administrator",
      })
    );
    await expect.element(await shown("firstName")).toHaveValue("Administrator");
    await expect
      .element(await shown("email"))
      .toHaveValue("administrator@test.local");

    await expect
      .element(
        page.getByRole("checkbox", { name: "Ban user on the platform" }),
        BUG_ASSERT
      )
      .not.toBeInTheDocument();
    // the role field is either gone or cannot be changed
    await expect
      .poll(
        () =>
          (document.getElementById("role") as HTMLInputElement | null)
            ?.disabled ?? true,
        BUG_ASSERT
      )
      .toBe(true);
  });

  it("changing the own e-mail to a different address marks it unverified in the store (U-UI47)", async () => {
    const own = userReadFixture({
      id: 1,
      firstName: "Administrator",
      lastName: "Test",
      email: "administrator@test.local",
      role: "administrator",
    });
    const r = renderWithProviders(<UsersUpdate />, {
      ...userUpdateRoute(1),
      user: "administrator",
      emailVerified: "yes",
      handlers: userHandlers({ user: own }),
    });
    await expect
      .element(await shown("email"))
      .toHaveValue("administrator@test.local");

    await userEvent.fill(byId("email"), "new-admin@test.local");
    await submit().click();

    await expect.poll(() => r.store.getState().user.emailVerified).toBe("no");
  });

  it("[BUG] KB-11102 a case-only change of the own e-mail keeps the verified state (U-UI47)", async () => {
    const own = userReadFixture({
      id: 1,
      firstName: "Administrator",
      lastName: "Test",
      email: "administrator@test.local",
      role: "administrator",
    });
    const r = renderWithProviders(<UsersUpdate />, {
      ...userUpdateRoute(1),
      user: "administrator",
      emailVerified: "yes",
      handlers: userHandlers({ user: own }),
    });
    await expect
      .element(await shown("email"))
      .toHaveValue("administrator@test.local");

    await userEvent.fill(byId("email"), "Administrator@Test.local");
    await submit().click();

    await expect.poll(() => r.apollo.callsOf("userUpdate").length).toBe(1);
    expect(
      present(r.apollo.lastCall("userUpdate"), "the userUpdate call").variables
        .data.email
    ).toBe("Administrator@Test.local");
    await expect
      .poll(() => r.store.getState().user.emailVerified, BUG_ASSERT)
      .toBe("yes");
  });
});
