/**
 * The "email not confirmed" alert of the app shell.
 *
 * Targets:
 * - apps/backend/src/components/housekeeping/AlertEmailVerification.tsx › AlertEmailVerification
 *   (status query, store state, requestAnotherEmail, error and success texts, loading state)
 * - apps/backend/src/hooks/mutations/useAuthRequestEmailVerificationEmailMutation.ts › useAuthRequestEmailVerificationEmail
 */
import { describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { AlertEmailVerification } from "~/components/housekeeping/AlertEmailVerification";
import type { GqlHandlers } from "../../support/apollo";
import { renderWithProviders } from "../../support/render";
import { userHandlers } from "../../support/data";
import { BUG_ASSERT } from "../form-messages-other/helpers";

const status = (emailVerified: boolean) => ({
  data: { userProfileRead: { emailVerified } },
});
const ALERT_TITLE = "You have not confirmed your email address, yet.";
const requestButton = () =>
  page.getByRole("button", { name: "Request verification email" });

const render = (
  o: {
    emailVerified?: "yes" | "no" | "unknown";
    handlers?: GqlHandlers;
    user?: "editor" | null;
  } = {}
) =>
  renderWithProviders(<AlertEmailVerification />, {
    route: "/locations",
    user: o.user === undefined ? "editor" : o.user,
    emailVerified: o.emailVerified ?? "unknown",
    handlers: { ...userHandlers({ role: "editor" }), ...(o.handlers ?? {}) },
  });

describe("AlertEmailVerification", () => {
  it("an unknown state asks userProfileRead with the scope and the own id; false shows the alert and the store follows (U-UI26)", async () => {
    const r = render({ handlers: { userProfileRead: status(false) } });

    await expect
      .element(page.getByText(ALERT_TITLE, { exact: false }))
      .toBeVisible();
    expect(r.apollo.callsOf("userProfileRead")).toHaveLength(1);
    expect(r.apollo.lastCall("userProfileRead")?.variables).toEqual({
      scope: "backend",
      id: 2,
    });
    await expect.poll(() => r.store.getState().user.emailVerified).toBe("no");
  });

  it("an unknown state answered true shows no alert and the store becomes 'yes' (U-UI26)", async () => {
    const r = render({ handlers: { userProfileRead: status(true) } });

    await expect.poll(() => r.store.getState().user.emailVerified).toBe("yes");
    expect(
      page.getByText(ALERT_TITLE, { exact: false }).elements()
    ).toHaveLength(0);
    expect(requestButton().elements()).toHaveLength(0);
  });

  it("a verified state asks nothing and shows no alert (U-UI26)", async () => {
    const r = render({ emailVerified: "yes" });

    await expect.poll(() => r.store.getState().user.emailVerified).toBe("yes");
    expect(r.apollo.callsOf("userProfileRead")).toHaveLength(0);
    expect(
      page.getByText(ALERT_TITLE, { exact: false }).elements()
    ).toHaveLength(0);
  });

  it("a logged-out visitor asks nothing and sees no alert (U-UI26)", async () => {
    const r = render({ user: null });

    expect(r.apollo.callsOf("userProfileRead")).toHaveLength(0);
    expect(
      page.getByText(ALERT_TITLE, { exact: false }).elements()
    ).toHaveLength(0);
  });

  it("a failing status query shows no alert (U-UI26)", async () => {
    const r = render({
      handlers: {
        userProfileRead: { errors: [{ message: "Something failed" }] },
      },
    });

    await expect.poll(() => r.apollo.callsOf("userProfileRead").length).toBe(1);
    expect(
      page.getByText(ALERT_TITLE, { exact: false }).elements()
    ).toHaveLength(0);
  });

  it("'Request verification email' sends authRequestEmailVerificationEmail and then shows the success text without the button (U-UI26)", async () => {
    const r = render({ handlers: { userProfileRead: status(false) } });
    await expect.element(requestButton()).toBeVisible();

    await requestButton().click();

    await expect
      .element(
        page.getByText("We've sent you another email. Please check your inbox.")
      )
      .toBeVisible();
    expect(r.apollo.callsOf("authRequestEmailVerificationEmail")).toHaveLength(
      1
    );
    expect(
      r.apollo.lastCall("authRequestEmailVerificationEmail")?.variables
    ).toEqual({ scope: "backend", userId: 2 });
    expect(requestButton().elements()).toHaveLength(0);
  });

  it("after an error answer the alert says something went wrong and the button is gone (U-UI26)", async () => {
    render({
      handlers: {
        userProfileRead: status(false),
        authRequestEmailVerificationEmail: {
          errors: [{ message: "Mail failed" }],
        },
      },
    });
    await expect.element(requestButton()).toBeVisible();

    await requestButton().click();

    await expect
      .element(
        page.getByText(
          "Something went wrong. Please try again in a little bit."
        )
      )
      .toBeVisible();
    await expect.element(page.getByText("We are sorry")).toBeVisible();
    expect(requestButton().elements()).toHaveLength(0);
  });

  it("while the request is loading the button shows its spinner (U-UI27)", async () => {
    let release: (v: unknown) => void = () => undefined;
    const held = new Promise((resolve) => {
      release = resolve;
    });
    render({
      handlers: {
        userProfileRead: status(false),
        authRequestEmailVerificationEmail: async () => {
          await held;
          return {
            data: { authRequestEmailVerificationEmail: { result: true } },
          };
        },
      },
    });
    await expect.element(requestButton()).toBeVisible();

    await requestButton().click();

    try {
      await expect
        .poll(
          () => document.querySelector("button[data-loading]") !== null,
          BUG_ASSERT
        )
        .toBe(true);
    } finally {
      release(null);
    }
  });
});
