/**
 * Profile password page (modules/Profile/Password.tsx › Update, forms/PasswordUpdateForm.tsx ›
 * PasswordUpdateForm, hooks/useUserProfilePasswordUpdateMutation.ts) in session mode: the success
 * path ends the session through the real `services/user.ts › logout` (via useAuthentication ›
 * logoutAndRedirect), so the file uses the real store and client.
 *
 * Field messages of this form are pinned in form-messages-other/users-profile.browser.test.tsx.
 */
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { authentication } from "~/services";
import { useSessionMode } from "../../support/session";
import { userHandlers } from "../../support/data";
import { BUG_ASSERT, shown, submit, WRITE_ERROR } from "../users/helpers";

const NEW_PASSWORD = "a-long-enough-password";

describe("Profile password page", () => {
  const session = useSessionMode({
    fallback: userHandlers({ role: "editor" }),
  });

  const fillAndSubmit = async () => {
    await userEvent.type(await shown("newPassword"), NEW_PASSWORD);
    await userEvent.type(await shown("confirmPassword"), NEW_PASSWORD);
    await submit().click();
  };

  it("a new password sends userProfilePasswordUpdate with the own id, ends the session and lands on the 'password has been reset' page (U-UI50)", async () => {
    await session.loginAs("editor");
    const r = session.render({ route: "/profile/password" });

    await fillAndSubmit();

    await expect
      .poll(() => session.callsOf("userProfilePasswordUpdate").length)
      .toBe(1);
    expect(session.lastCall("userProfilePasswordUpdate")?.variables).toEqual({
      scope: "backend",
      id: 2,
      password: NEW_PASSWORD,
    });
    await expect
      .poll(() => r.history.location.pathname)
      .toBe("/password-has-been-reset");
    expect(session.store.getState().user.authenticated).toBe(false);
    expect(authentication.getAuthToken()).toBeNull();
    expect(authentication.getRefreshCookie()).toBeUndefined();
    expect(localStorage.getItem("loginStatus")).toBe("logged-out");
  });

  it("[BUG] KB-11101 a userProfilePasswordUpdate error answer keeps the user on the page with an error and does not log out (U-UI51)", async () => {
    session.setHandlers({
      userProfilePasswordUpdate: {
        errors: [{ message: "Something broke" }],
        data: null,
      },
    });
    await session.loginAs("editor");
    const r = session.render({ route: "/profile/password" });

    await fillAndSubmit();

    await expect
      .poll(() => session.callsOf("userProfilePasswordUpdate").length)
      .toBe(1);
    // the screen has settled once the (today wrong) redirect has happened or the error shows
    await expect
      .poll(
        () =>
          r.history.location.pathname !== "/profile/password" ||
          page.getByText(WRITE_ERROR, { exact: false }).elements().length > 0
      )
      .toBe(true);
    expect(r.history.location.pathname).toBe("/profile/password");
    await expect
      .element(page.getByText(WRITE_ERROR, { exact: false }), BUG_ASSERT)
      .toBeVisible();
    expect(session.store.getState().user.authenticated).toBe(true);
  });
});
