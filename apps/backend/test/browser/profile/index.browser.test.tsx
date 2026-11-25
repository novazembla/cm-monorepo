/**
 * Profile overview (modules/Profile/Index.tsx › Index): name, e-mail and verification state from
 * userProfileRead, the entries to update the profile and the password, and the picture block that
 * the config switch controls (render only; no upload).
 */
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { ProfileIndex } from "~/modules/Profile/Index";
import { renderWithProviders } from "../../support/render";
import { renderAppRoutes } from "../../support/routes";
import { userHandlers, userProfileFixture } from "../../support/data";
import { reserveHeaderSpace } from "../users/helpers";

const renderIndex = (
  profile = userProfileFixture("editor"),
  config: Record<string, unknown> = {}
) =>
  renderWithProviders(<ProfileIndex />, {
    route: "/profile",
    path: "/profile",
    user: "editor",
    config,
    handlers: userHandlers({ role: "editor", profile }),
  });

const PLACEHOLDER = "No profile picture uploaded";

describe("Profile overview", () => {
  it("asks userProfileRead for the own id and shows name, e-mail and the verified state (U-UI48)", async () => {
    const r = renderIndex();

    await expect
      .element(page.getByText("Editor Test", { exact: true }))
      .toBeVisible();
    await expect
      .element(page.getByText("editor@test.local", { exact: true }))
      .toBeVisible();
    await expect
      .element(page.getByText("You've verified your email address"))
      .toBeVisible();
    expect(r.apollo.lastCall("userProfileRead")?.variables).toEqual({
      id: 2,
      scope: "backend",
    });
  });

  it("an unverified e-mail address shows the hint to check the inbox (U-UI48)", async () => {
    renderIndex(userProfileFixture("editor", { emailVerified: false }));

    await expect
      .element(
        page.getByText(
          "You've not verified your email address. Check your inbox!"
        )
      )
      .toBeVisible();
    expect(
      page.getByText("You've verified your email address").elements()
    ).toHaveLength(0);
  });

  it("'Update profile' and 'Update password' link to their pages (U-UI48)", async () => {
    reserveHeaderSpace();
    renderIndex();

    await expect
      .element(page.getByRole("link", { name: "Update profile" }))
      .toHaveAttribute("href", "/profile/update");
    await expect
      .element(page.getByRole("link", { name: "Update password" }))
      .toHaveAttribute("href", "/profile/password");
  });

  it("'Update password' leads to the password page (U-UI48)", async () => {
    reserveHeaderSpace();
    const r = renderAppRoutes({
      route: "/profile",
      user: "editor",
      handlers: userHandlers({ role: "editor" }),
    });
    await expect
      .element(page.getByText("Editor Test", { exact: true }))
      .toBeVisible();

    await userEvent.click(page.getByRole("link", { name: "Update password" }));

    await expect
      .poll(() => r.history.location.pathname)
      .toBe("/profile/password");
    await expect
      .element(page.getByRole("heading", { name: /Update password/ }))
      .toBeVisible();
  });

  it("without the picture setting there is no picture block (U-UI48)", async () => {
    renderIndex();
    await expect
      .element(page.getByText("Editor Test", { exact: true }))
      .toBeVisible();

    expect(page.getByText(PLACEHOLDER).elements()).toHaveLength(0);
  });

  it("with the picture setting the picture block shows its placeholder for a user without a picture (U-UI48)", async () => {
    renderIndex(userProfileFixture("editor"), { enableProfilePicture: true });

    await expect.element(page.getByText(PLACEHOLDER)).toBeVisible();
    await expect
      .element(page.getByText("Editor Test", { exact: true }))
      .toBeVisible();
  });
});
