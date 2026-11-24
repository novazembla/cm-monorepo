/**
 * A tab that got tokens from another tab (over the BroadcastChannel) before the session gate checks the page load
 * already holds a valid session: the gate must not send an `authRefresh` of its own. The test plays "another tab"
 * with its own channel object and delivers the handover before the gate mounts.
 *
 * Targets:
 * - apps/backend/src/components/app/AuthenticationSessionActiveGate.tsx › AuthenticationSessionActiveGate
 * - apps/backend/src/services/apollo.ts › refreshSession (the count of handovers is read when the refresh starts)
 * - apps/backend/src/services/sessionShare.ts (the receiver)
 */
import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { authentication } from "~/services";
import { useSessionMode } from "../../support/session";
import { userHandlers } from "../../support/data";
import { fakeAuthTokens } from "../../support/tokens";

const CHANNEL = "cm-admin-session";
/** Tokens that expire after the ones `loginAs` stores (30 minutes), so that they count as newer. */
const NEWER = 40 * 60_000;

describe("AuthenticationSessionActiveGate after a handover from another tab", () => {
  const session = useSessionMode({
    fallback: userHandlers({ role: "administrator" }),
  });
  let tab: BroadcastChannel | null = null;
  afterEach(() => {
    tab?.close();
    tab = null;
  });

  /**
   * The state of a page load: the refresh cookie and the stored user are there, the tokens in memory are not (a reload
   * loses them).
   */
  const pageLoadState = async () => {
    await session.loginAs("administrator");
    authentication.removeAuthToken();
    authentication.removePreviewToken();
    expect(authentication.getAuthToken()).toBeNull();
  };

  const waitForPageLoadCheckOver = async () => {
    await expect.element(page.getByText("editor@test.local")).toBeVisible();
    // the page load check is over: no refresh is running any more
    await expect
      .poll(() => session.store.getState().user.refreshing)
      .toBe(false);
  };

  it("without a handover the gate of a page load sends exactly one authRefresh", async () => {
    await pageLoadState();

    session.render({ route: "/users", gate: true });

    await waitForPageLoadCheckOver();
    expect(session.callsOf("authRefresh")).toHaveLength(1);
  });

  it("[BUG] KB-18701 a tab that already holds a valid access token received from another tab sends no authRefresh on page load", async () => {
    await pageLoadState();
    const handed = fakeAuthTokens("administrator", {
      accessExpiresInMs: NEWER,
    });
    tab = new BroadcastChannel(CHANNEL);
    tab.postMessage({
      kind: "cm-session",
      v: 1,
      reason: "refresh",
      access: handed.access,
      preview: handed.preview,
    });
    // the handover has arrived before the gate mounts
    await expect
      .poll(() => authentication.getAuthToken()?.token)
      .toBe(handed.access.token);

    session.render({ route: "/users", gate: true });

    await waitForPageLoadCheckOver();
    expect(session.callsOf("authRefresh")).toHaveLength(0);
    expect(authentication.getAuthToken()?.token).toBe(handed.access.token);
  });
});
