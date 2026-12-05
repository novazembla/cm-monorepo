/**
 * EmailConfirmation page: verification by token, the "request another" button, and the states without a token.
 *
 * Targets:
 * - apps/backend/src/pages/EmailConfirmation/EmailConfirmation.tsx › EmailConfirmation (token effect, requestAnotherEmail, states)
 * - apps/backend/src/hooks/mutations/useAuthVerifyEmailMutation.ts › useAuthVerifyEmailMutation
 * - apps/backend/src/hooks/mutations/useAuthRequestEmailVerificationEmailMutation.ts › useAuthRequestEmailVerificationEmail
 */
import { describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { EmailConfirmation } from "~/pages/EmailConfirmation/EmailConfirmation";
import type { GqlHandlers } from "../../support/apollo";
import { renderWithProviders } from "../../support/render";
import { userHandlers } from "../../support/data";
import { fakeJwt } from "../../support/tokens";
import { BUG_ASSERT } from "../form-messages-other/helpers";

const nowSeconds = () => Math.floor(Date.now() / 1000);
/** A verification token as the API sends it: type, expiry and the user (only the payload is read by the page). */
const verifyToken = (o: { exp?: number; userId?: number | null } = {}) =>
  fakeJwt({
    type: "verifyEmail",
    iat: nowSeconds(),
    exp: o.exp ?? nowSeconds() + 3600,
    ...(o.userId === null ? {} : { user: { id: o.userId ?? 2 } }),
  });

const render = (
  query: string,
  o: { user?: "editor" | null; handlers?: GqlHandlers } = {}
) =>
  renderWithProviders(<EmailConfirmation />, {
    route: `/email-confirmation${query}`,
    path: "/email-confirmation",
    user: o.user === undefined ? null : o.user,
    handlers: o.handlers ?? userHandlers({ role: "editor" }),
  });

const ERROR_TEXT =
  "We could not verify your email address based on the information provided.";
const requestAnother = () =>
  page.getByRole("button", { name: "Request a new verification email." });

describe("EmailConfirmation with a token", () => {
  it("a decodable token sends authVerifyEmail with it and shows the confirmed state (U-UI10)", async () => {
    const token = verifyToken();
    const r = render(`?token=${token}`);

    await expect
      .element(page.getByText("Your email has been confirmed."))
      .toBeVisible();
    expect(r.apollo.callsOf("authVerifyEmail")).toHaveLength(1);
    expect(r.apollo.lastCall("authVerifyEmail")?.variables).toEqual({ token });
    await expect
      .element(page.getByRole("heading", { name: "Thank you!" }))
      .toBeVisible();
  });

  it("a token that is not a JWT shows the error and sends no request (U-UI10)", async () => {
    const r = render("?token=not-a-jwt");

    await expect
      .element(page.getByText(ERROR_TEXT, { exact: false }))
      .toBeVisible();
    expect(r.apollo.callsOf("authVerifyEmail")).toHaveLength(0);
  });

  it("an expired token shows the error and sends no request (U-UI10)", async () => {
    const r = render(`?token=${verifyToken({ exp: nowSeconds() - 60 })}`);

    await expect
      .element(page.getByText(ERROR_TEXT, { exact: false }))
      .toBeVisible();
    expect(r.apollo.callsOf("authVerifyEmail")).toHaveLength(0);
  });

  it("a token without a user id shows the error and sends no request (U-UI10)", async () => {
    const r = render(`?token=${verifyToken({ userId: null })}`);

    await expect
      .element(page.getByText(ERROR_TEXT, { exact: false }))
      .toBeVisible();
    expect(r.apollo.callsOf("authVerifyEmail")).toHaveLength(0);
  });

  it("an authVerifyEmail error answer shows the error state (U-UI10)", async () => {
    const r = render(`?token=${verifyToken()}`, {
      handlers: {
        ...userHandlers({ role: "editor" }),
        authVerifyEmail: { errors: [{ message: "Token not valid" }] },
      },
    });

    await expect
      .element(page.getByText(ERROR_TEXT, { exact: false }))
      .toBeVisible();
    expect(r.apollo.callsOf("authVerifyEmail")).toHaveLength(1);
  });

  it("logged out, the error state asks to login and offers 'Goto login' (U-UI10)", async () => {
    const r = render("?token=not-a-jwt");

    await expect
      .element(
        page.getByText("Please login to request another verification email.", {
          exact: false,
        })
      )
      .toBeVisible();
    expect(requestAnother().elements()).toHaveLength(0);
    await page.getByRole("link", { name: "Goto login" }).click();
    expect(r.history.location.pathname).toBe("/login");
  });

  it("logged in, 'request another' sends authRequestEmailVerificationEmail with the own id and shows the sent state (U-UI10)", async () => {
    const r = render("?token=not-a-jwt", { user: "editor" });
    await expect.element(requestAnother()).toBeVisible();

    await requestAnother().click();

    await expect
      .element(
        page.getByText("We've send you another email. Please check your inbox.")
      )
      .toBeVisible();
    expect(r.apollo.callsOf("authRequestEmailVerificationEmail")).toHaveLength(
      1
    );
    expect(
      r.apollo.lastCall("authRequestEmailVerificationEmail")?.variables
    ).toEqual({ scope: "backend", userId: 2 });
  });

  it("'request another' answered with an error shows the error state, not the sent state (U-UI12)", async () => {
    const r = render("?token=not-a-jwt", {
      user: "editor",
      handlers: {
        ...userHandlers({ role: "editor" }),
        authRequestEmailVerificationEmail: {
          errors: [{ message: "Mail failed" }],
        },
      },
    });
    await expect.element(requestAnother()).toBeVisible();

    await requestAnother().click();

    await expect
      .poll(() => r.apollo.callsOf("authRequestEmailVerificationEmail").length)
      .toBe(1);
    await expect
      .element(page.getByRole("heading", { name: "We are sorry" }))
      .toBeVisible();
    await expect.element(page.getByText(ERROR_TEXT)).toBeVisible();
    expect(
      page
        .getByText("We've send you another email. Please check your inbox.")
        .elements()
    ).toHaveLength(0);
  });
});

describe("EmailConfirmation without a token", () => {
  it("a page opened without a token ends the spinner and shows an error or a 'no token' message (U-UI11)", async () => {
    render("");

    await expect
      .element(page.getByRole("heading", { name: "We are sorry" }), BUG_ASSERT)
      .toBeVisible();
  });
});
