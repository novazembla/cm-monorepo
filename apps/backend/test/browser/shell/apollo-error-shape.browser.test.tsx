/**
 * What the user sees when a request fails, once per Apollo hook the app uses: `useQuery` (the users list),
 * `useMutation` (the forgot-password form) and `useLazyQuery` (the autocomplete's search), each with a GraphQL
 * error inside an HTTP 200 answer and with an HTTP 500 answer (retried by the link chain, then given up).
 * Run through the real client with a stubbed fetch (session mode), because only that sends an HTTP status.
 *
 * Targets:
 * - apps/backend/src/services/apollo.ts › createApolloClient (errorPolicy "all", RetryLink)
 * - apps/backend/src/modules/Users/Index.tsx (useQuery error state)
 * - apps/backend/src/pages/ForgotPassword (useMutation error state)
 * - apps/backend/src/components/forms/FieldAutocomplete.tsx (useLazyQuery error state)
 */
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { gql } from "@apollo/client";
import { FieldAutocomplete } from "~/components/forms/FieldAutocomplete";
import { httpAnswer, useSessionMode } from "../../support/session";

const SEARCH = gql`
  query probeSearch($q: String!) {
    probeSearch(q: $q) {
      title
    }
  }
`;

const LIST_ERROR =
  "Something went wrong and the needed information could not be loaded.";
const FORM_ERROR = "The reset request has failed. Please try again.";
const GRAPHQL_ERROR = {
  errors: [{ message: "Something broke on the server" }],
  data: null,
};

const Search = () => (
  <FieldAutocomplete
    id="probe-search"
    label="Probe search"
    name="probe-search"
    settings={{ debounceInterval: 10 }}
    onItemSelect={() => undefined}
    createSearchVariables={(q) => ({ q })}
    processSearchResult={(data: { probeSearch?: { title: string }[] }) =>
      (data.probeSearch ?? []).map((i) => ({
        ...i,
        lat: 0,
        lng: 0,
        distance: 0,
      }))
    }
    resultItemToString={(item) => item.title}
    searchQueryGQL={SEARCH}
  />
);

const typeEmail = () =>
  userEvent.type(
    page.getByRole("textbox", { name: "Email Address" }),
    "editor@test.local"
  );
const sendResetRequest = () =>
  page.getByRole("button", { name: "Request reset link", exact: true }).click();

describe("Error shape per Apollo hook (AD-E)", () => {
  const session = useSessionMode();

  it("useQuery, GraphQL error: the users list shows its read error, keeps the session and the screen (AD-E1)", async () => {
    session.setHandlers({
      users: {
        errors: [{ message: "Something broke on the server" }],
        data: { users: null },
      },
    });
    await session.loginAs("administrator");
    const r = session.render({ route: "/users" });

    await expect
      .element(page.getByText(LIST_ERROR, { exact: false }))
      .toBeVisible();
    expect(r.history.location.pathname).toBe("/users");
    expect(session.store.getState().user.authenticated).toBe(true);
    expect(session.callsOf("users")).toHaveLength(1);
  });

  it("useQuery, HTTP 500: the users list shows the same read error after the chain gave up (AD-E2)", async () => {
    session.setHandlers({ users: httpAnswer(500) });
    await session.loginAs("administrator");
    const r = session.render({ route: "/users" });

    await expect
      .element(page.getByText(LIST_ERROR, { exact: false }), { timeout: 15000 })
      .toBeVisible();
    expect(r.history.location.pathname).toBe("/users");
    expect(session.store.getState().user.authenticated).toBe(true);
  });

  it("useMutation, GraphQL error: the forgot-password form shows its form error and stays usable (AD-E3)", async () => {
    session.setHandlers({ authPasswordRequest: GRAPHQL_ERROR });
    const r = session.render({ route: "/forgot-password" });
    await typeEmail();

    await sendResetRequest();

    await expect.element(page.getByText(FORM_ERROR)).toBeVisible();
    expect(session.callsOf("authPasswordRequest")).toHaveLength(1);
    expect(r.history.location.pathname).toBe("/forgot-password");
    await expect
      .element(
        page.getByRole("button", { name: "Request reset link", exact: true })
      )
      .toBeEnabled();
  });

  it("useMutation, HTTP 500: the forgot-password form shows the same form error and stays usable (AD-E4)", async () => {
    session.setHandlers({ authPasswordRequest: httpAnswer(500) });
    const r = session.render({ route: "/forgot-password" });
    await typeEmail();

    await sendResetRequest();

    await expect
      .element(page.getByText(FORM_ERROR), { timeout: 15000 })
      .toBeVisible();
    expect(r.history.location.pathname).toBe("/forgot-password");
    await expect
      .element(
        page.getByRole("button", { name: "Request reset link", exact: true })
      )
      .toBeEnabled();
  });

  it("useLazyQuery, GraphQL error: the autocomplete says 'Nothing found' and keeps the input (AD-E5)", async () => {
    session.setHandlers({ probeSearch: GRAPHQL_ERROR });
    session.render({ ui: <Search /> });

    await userEvent.type(
      page.getByRole("combobox", { name: "Probe search" }),
      "Berlin"
    );

    await expect.element(page.getByText("Nothing found")).toBeVisible();
    await expect
      .element(page.getByRole("combobox", { name: "Probe search" }))
      .toHaveValue("Berlin");
  });

  it("useLazyQuery, HTTP 500: the autocomplete says 'Nothing found' after the chain gave up, and keeps the input (AD-E6)", async () => {
    session.setHandlers({ probeSearch: httpAnswer(500) });
    session.render({ ui: <Search /> });

    await userEvent.type(
      page.getByRole("combobox", { name: "Probe search" }),
      "Berlin"
    );

    await expect
      .element(page.getByText("Nothing found"), { timeout: 15000 })
      .toBeVisible();
    await expect
      .element(page.getByRole("combobox", { name: "Probe search" }))
      .toHaveValue("Berlin");
  });
});
