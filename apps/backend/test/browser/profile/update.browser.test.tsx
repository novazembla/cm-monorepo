/**
 * Profile Update screen (modules/Profile/Update.tsx › Update, hooks/useUserProfileUpdateMutation.ts ›
 * useUserProfileUpdateMutation, forms/UpdateForm.tsx › UpdateForm): the loaded profile, the sent
 * fields, the store update, the e-mail verification state after an e-mail change and the error answer.
 *
 * Field messages of this form are pinned in form-messages-other/users-profile.browser.test.tsx.
 */
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { ProfileUpdate } from "~/modules/Profile/Update";
import { present } from "../../support/narrow";
import { renderWithProviders } from "../../support/render";
import { renderAppRoutes } from "../../support/routes";
import type {
  GqlHandler,
  GqlVariables,
  GqlHandlerResult,
} from "../../support/apollo";
import { userHandlers, userProfileFixture } from "../../support/data";
import { eventListHandlers } from "../events/fixtures";
import {
  BUG_ASSERT,
  reserveHeaderSpace,
  savedToasts,
  savedToastsAddedSince,
  shown,
  submit,
  WRITE_ERROR,
} from "../users/helpers";

const renderUpdate = (userProfileUpdate?: GqlHandler) => {
  const handlers = userHandlers({ role: "editor" });
  return renderWithProviders(<ProfileUpdate />, {
    route: "/profile/update",
    path: "/profile/update",
    user: "editor",
    emailVerified: "yes",
    handlers: userProfileUpdate ? { ...handlers, userProfileUpdate } : handlers,
  });
};

const ALERT = "You have not confirmed your email address, yet.";

describe("Profile Update", () => {
  it("loads the own profile into the form (U-UI49)", async () => {
    const r = renderUpdate();

    await expect.element(await shown("firstName")).toHaveValue("Editor");
    await expect.element(await shown("lastName")).toHaveValue("Test");
    await expect.element(await shown("email")).toHaveValue("editor@test.local");
    expect(r.apollo.lastCall("userProfileRead")?.variables).toEqual({
      id: 2,
      scope: "backend",
    });
  });

  it("submit sends userProfileUpdate with the own id and only first name, last name and e-mail, then a toast (U-UI49)", async () => {
    const r = renderUpdate();
    await expect.element(await shown("firstName")).toHaveValue("Editor");
    const toastsBefore = savedToasts();

    await userEvent.fill(await shown("firstName"), "Edith");
    await userEvent.fill(await shown("lastName"), "Newname");
    await submit().click();

    await expect
      .poll(() => r.apollo.callsOf("userProfileUpdate").length)
      .toBe(1);
    expect(
      present(
        r.apollo.lastCall("userProfileUpdate"),
        "the userProfileUpdate call"
      ).variables
    ).toEqual({
      id: 2,
      scope: "backend",
      data: {
        firstName: "Edith",
        lastName: "Newname",
        email: "editor@test.local",
      },
    });
    await expect.poll(savedToastsAddedSince(toastsBefore)).toBeGreaterThan(0);
    // the name in the store follows; an unchanged e-mail keeps the verified state
    expect(r.store.getState().user.appUserData?.firstName).toBe("Edith");
    expect(r.store.getState().user.appUserData?.lastName).toBe("Newname");
    expect(r.store.getState().user.emailVerified).toBe("yes");
  });

  it("changing the e-mail address sets the state to 'no' and the verification alert appears (U-UI49)", async () => {
    reserveHeaderSpace();
    // like the API: once the e-mail has changed, userProfileRead reports it unverified
    let changed = false;
    const base = userHandlers({ role: "editor" });
    const handlers = {
      ...eventListHandlers(),
      ...base,
      userProfileUpdate: (v: GqlVariables) => {
        changed = true;
        return (
          base.userProfileUpdate as (v: GqlVariables) => GqlHandlerResult
        )(v);
      },
      userProfileRead: () => ({
        data: {
          userProfileRead: {
            ...userProfileFixture("editor"),
            emailVerified: !changed,
          },
        },
      }),
    };
    const r = renderAppRoutes({
      route: "/profile/update",
      user: "editor",
      emailVerified: "yes",
      handlers,
    });
    await expect.element(await shown("email")).toHaveValue("editor@test.local");

    await userEvent.fill(await shown("email"), "other@test.local");
    await submit().click();

    await expect.poll(() => r.store.getState().user.emailVerified).toBe("no");
    expect(
      present(
        r.apollo.lastCall("userProfileUpdate"),
        "the userProfileUpdate call"
      ).variables.data.email
    ).toBe("other@test.local");
    // the alert sits on the Events list, the start page
    await userEvent.click(page.getByRole("link", { name: "Events" }));
    await expect.element(page.getByText(ALERT, { exact: false })).toBeVisible();
  });

  it("a case-only change of the e-mail address keeps the verified state (U-UI49)", async () => {
    const r = renderUpdate();
    await expect.element(await shown("email")).toHaveValue("editor@test.local");

    await userEvent.fill(await shown("email"), "Editor@Test.local");
    await submit().click();

    await expect
      .poll(() => r.apollo.callsOf("userProfileUpdate").length)
      .toBe(1);
    expect(
      present(
        r.apollo.lastCall("userProfileUpdate"),
        "the userProfileUpdate call"
      ).variables.data.email
    ).toBe("Editor@Test.local");
    await expect
      .poll(() => r.store.getState().user.emailVerified, BUG_ASSERT)
      .toBe("yes");
  });

  it("an error answer shows the general write error, no toast and keeps the state (U-UI49)", async () => {
    const r = renderUpdate(() => ({
      errors: [{ message: "Something broke" }],
    }));
    await expect.element(await shown("firstName")).toHaveValue("Editor");
    const toastsBefore = savedToasts();

    await userEvent.fill(await shown("email"), "other@test.local");
    await submit().click();

    await expect
      .element(page.getByText(WRITE_ERROR, { exact: false }))
      .toBeVisible();
    expect(r.apollo.callsOf("userProfileUpdate")).toHaveLength(1);
    expect(savedToastsAddedSince(toastsBefore)()).toBe(0);
    expect(r.store.getState().user.emailVerified).toBe("yes");
    expect(r.store.getState().user.appUserData?.firstName).toBe("Editor");
  });

  it("the form has no picture upload while the picture setting is off (U-UI49)", async () => {
    renderUpdate();
    await expect.element(await shown("firstName")).toHaveValue("Editor");

    expect(page.getByText("Profile Image").elements()).toHaveLength(0);
  });
});
