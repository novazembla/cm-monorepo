/**
 * What a successful login leaves behind (the effect of the login mutation's completion handler): the three tokens
 * stored, the user logged in, the landing URL, and the access token sent with the next request.
 *
 * Targets:
 * - apps/backend/src/hooks/mutations/useAuthLoginMutation.ts › useAuthLoginMutation (onCompleted)
 * - apps/backend/src/services/authentication.ts › setAuthToken, setPreviewToken, setRefreshCookie
 */
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { authentication } from "~/services";
import { useSessionMode } from "../../support/session";
import { fakeAuthTokens } from "../../support/tokens";
import { userHandlers } from "../../support/data";
import { eventListHandlers } from "../events/fixtures";

describe("Tokens after a login (AD-T)", () => {
  const session = useSessionMode();

  it("the access, preview and refresh tokens of the authLogin answer are stored, and the next request carries the access token (AD-T1)", async () => {
    const answered = fakeAuthTokens("editor");
    session.setHandlers({
      ...eventListHandlers(),
      ...userHandlers({ role: "editor" }),
      authLogin: { data: { authLogin: { tokens: answered } } },
    });
    const r = session.render({ route: "/login" });

    await userEvent.type(
      page.getByRole("textbox", { name: "Email Address" }),
      "editor@test.local"
    );
    await userEvent.type(
      page.elementLocator(document.getElementById("password") as HTMLElement),
      "a-password"
    );
    await page.getByRole("button", { name: "Login", exact: true }).click();

    await expect.poll(() => r.history.location.pathname).toBe("/events");
    expect(authentication.getAuthToken()).toEqual(answered.access);
    expect(authentication.getPreviewToken()).toEqual(answered.preview);
    expect(authentication.getRefreshCookie()).toBe(answered.refresh.expires);
    expect(session.store.getState().user).toMatchObject({
      authenticated: true,
      appUserData: { id: 2, role: "editor" },
    });
    await expect
      .poll(() => session.callsOf("events").length)
      .toBeGreaterThan(0);
    expect(session.lastCall("events")?.authorization).toBe(
      `Bearer ${answered.access.token}`
    );
  });
});
