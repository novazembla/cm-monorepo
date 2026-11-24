/**
 * The Accept header of every GraphQL request. The API answers `*\/*` with `application/json` (HTTP errors stay
 * network errors, so the RetryLink sees their status); a different Accept makes it answer in a content type the
 * client reads as a GraphQL result, which would change which failed requests are retried.
 *
 * Targets: apps/backend/src/services/apollo.ts › createApolloClient (HttpLink headers)
 */
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { userHandlers, userListItem } from "../../support/data";
import { useSessionMode } from "../../support/session";

describe("GraphQL request headers", () => {
  const session = useSessionMode({
    fallback: userHandlers({
      list: [userListItem({ id: 7, email: "seven@test.local" })],
    }),
  });

  it("every GraphQL request carries accept: */* (a query)", async () => {
    await session.loginAs("administrator");
    session.render({ route: "/users" });
    await expect.element(page.getByText("seven@test.local")).toBeVisible();

    expect(session.callsOf("users").length).toBeGreaterThan(0);
    for (const call of session.calls)
      expect(call.accept, call.operationName).toBe("*/*");
  });

  it("every GraphQL request carries accept: */* (a mutation)", async () => {
    session.setHandlers({
      authPasswordRequest: { data: { authPasswordRequest: true } },
    });
    session.render({ route: "/forgot-password" });
    await userEvent.type(
      page.getByRole("textbox", { name: "Email Address" }),
      "editor@test.local"
    );
    await page
      .getByRole("button", { name: "Request reset link", exact: true })
      .click();
    await expect
      .element(page.getByRole("heading", { name: "Thank you!" }))
      .toBeVisible();

    expect(session.callsOf("authPasswordRequest")).toHaveLength(1);
    expect(session.calls.length).toBeGreaterThan(0);
    for (const call of session.calls)
      expect(call.accept, call.operationName).toBe("*/*");
  });
});
