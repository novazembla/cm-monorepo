/**
 * A Bearer token that is not accepted is refused before anything runs: the answer is the refresh hint
 * (`UNAUTHENTICATED`, data null) also on operations anonymous callers may run, and nothing is written.
 * Exceptions: `authRefresh` (reads only the refresh cookie, the admin app sends its stored token along) and
 * on the preview reads, a preview token that is not accepted or a token that cannot be read (runs as an
 * anonymous caller; `preview-reads.test.ts`).
 *
 * Targets (file › function):
 * - packages/api/src/auth/bearerRefusal.ts › shouldRefuseBearer
 * - packages/api/src/yoga/plugins.ts › authBeforeExecutionPlugin
 */
import { describe, expect, it } from "vitest";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { PublishStatus } from "../../support/factories";
import { startTestApi } from "../../support/api";
import { setPublicRegistration } from "../../support/public-registration";
import { makeToken } from "../../support/tokens";
import { AUTH_LOGOUT, AUTH_PASSWORD_REQUEST, AUTH_REFRESH } from "./documents";
import { expectFound } from "../../support/graphql-result";

const REFRESH_HINT = [
  {
    message: "Authentication failed (maybe refresh)",
    extensions: { code: "UNAUTHENTICATED" },
  },
];

const USER_SIGNUP = /* GraphQL */ `
  mutation userSignup($scope: String!, $data: UserSignupInput!) {
    userSignup(scope: $scope, data: $data) { user { id } }
  }
`;

const EVENTS = "query { events { totalCount } }";

type TokenCase = [string, () => Promise<string>];

/** Every Bearer token the API does not accept on an operation that is not a preview read. */
const refusedTokens = (): TokenCase[] => {
  const editor = () => getBaseline().users.editor;
  return [
    [
      "an expired access token",
      () => makeToken({ userId: editor().id, type: "access", expired: true }),
    ],
    ["a string that is no token", async () => "not-a-token"],
    [
      "an access token signed with another secret",
      () =>
        makeToken({
          userId: editor().id,
          type: "access",
          secret: "another secret",
        }),
    ],
    [
      "a refresh token",
      () => makeToken({ userId: editor().id, type: "refresh", row: true }),
    ],
    [
      "a valid preview token",
      () => makeToken({ userId: editor().id, type: "preview" }),
    ],
    [
      "an expired preview token",
      () => makeToken({ userId: editor().id, type: "preview", expired: true }),
    ],
  ];
};

describe("a Bearer token that is not accepted is refused before execution", () => {
  it.each(refusedTokens().map(([name]) => name))(
    "%s on a query anonymous callers may run gets the refresh hint",
    async (name) => {
      const api = await startTestApi();
      const token = await expectFound(
        refusedTokens().find(([n]) => n === name),
        "refused token"
      )[1]();

      const res = await api.gql(EVENTS, {}, { token });

      expect(res.status).toBe(200);
      expect(res.errors).toEqual(REFRESH_HINT);
      expect(res.data).toBeNull();
    }
  );

  it("a revoked access token (its session was logged out) on a public query gets the refresh hint", async () => {
    const api = await startTestApi();
    const s = await api.loginAs("editor");
    expect(
      (
        await api.gql<{ authLogout?: { result?: boolean } | null }>(
          AUTH_LOGOUT,
          { userId: s.user.id },
          { as: s }
        )
      ).data?.authLogout?.result
    ).toBe(true);

    const res = await api.gql(EVENTS, {}, { token: s.accessToken });

    expect(res.errors).toEqual(REFRESH_HINT);
    expect(res.data).toBeNull();
  });

  it.each(refusedTokens().map(([name]) => name))(
    "%s on an anonymous mutation writes nothing (password request)",
    async (name) => {
      const api = await startTestApi();
      const editor = getBaseline().users.editor;
      const token = await expectFound(
        refusedTokens().find(([n]) => n === name),
        "refused token"
      )[1]();
      const before = await testDb().token.count({
        where: { userId: editor.id },
      });

      const res = await api.gql(
        AUTH_PASSWORD_REQUEST,
        { scope: "backend", email: editor.email },
        { token }
      );

      expect(res.errors).toEqual(REFRESH_HINT);
      expect(res.data).toBeNull();
      expect(await testDb().token.count({ where: { userId: editor.id } })).toBe(
        before
      );
    }
  );

  it("an expired access token on a signup creates no user", async () => {
    const api = await startTestApi();
    await setPublicRegistration(true);
    const token = await makeToken({
      userId: getBaseline().users.editor.id,
      type: "access",
      expired: true,
    });

    const res = await api.gql(
      USER_SIGNUP,
      {
        scope: "backend",
        data: {
          firstName: "Neu",
          lastName: "Nutzer",
          email: "before-execution@test.local",
          password: "long-enough-pw-1",
          acceptedTerms: true,
        },
      },
      { token }
    );

    expect(res.errors).toEqual(REFRESH_HINT);
    expect(res.data).toBeNull();
    expect(
      await testDb().user.count({
        where: { email: "before-execution@test.local" },
      })
    ).toBe(0);
  });
});

describe("authRefresh ignores the Bearer token", () => {
  it.each([
    [
      "an expired access token",
      async () =>
        makeToken({
          userId: getBaseline().users.editor.id,
          type: "access",
          expired: true,
        }),
    ],
    ["a string that is no token", async () => "not-a-token"],
  ] as TokenCase[])(
    "%s plus a valid refresh cookie still refreshes the session",
    async (_name, make) => {
      const api = await startTestApi();
      const editor = getBaseline().users.editor;
      const cookie = `refreshToken=${await makeToken({ userId: editor.id, type: "refresh", row: true })}`;

      const res = await api.gql<{
        authRefresh?: {
          tokens?: { access?: { token?: string | null } | null } | null;
        } | null;
      }>(AUTH_REFRESH, { scope: "backend" }, { token: await make(), cookie });

      expect(res.errors).toBeUndefined();
      expect(res.data?.authRefresh?.tokens?.access?.token).toBeTruthy();
      expect(res.setCookie.some((c) => c.startsWith("refreshToken="))).toBe(
        true
      );
    }
  );
});

describe("an expired preview token on the preview reads", () => {
  it("reads published data only on the event query and gets no error (owner decision)", async () => {
    const api = await startTestApi();
    const editor = getBaseline().users.editor;
    const draft = await getFactories().event({
      ownerId: editor.id,
      status: PublishStatus.DRAFT,
    });
    const published = await getFactories().event({
      ownerId: editor.id,
      status: PublishStatus.PUBLISHED,
    });
    const token = await makeToken({
      userId: editor.id,
      type: "preview",
      expired: true,
    });
    const query = "query ($id: Int!) { event(id: $id) { id } }";

    const pub = await api.gql<{ event?: { id: number } | null }>(
      query,
      { id: published.id },
      { token }
    );
    const hidden = await api.gql<{ event?: { id: number } | null }>(
      query,
      { id: draft.id },
      { token }
    );

    expect(pub.errors).toBeUndefined();
    expect(pub.data?.event?.id).toBe(published.id);
    expect(hidden.data?.event ?? null).toBeNull();
  });

  it("is refused on any other operation", async () => {
    const api = await startTestApi();
    const token = await makeToken({
      userId: getBaseline().users.editor.id,
      type: "preview",
      expired: true,
    });

    const res = await api.gql(EVENTS, {}, { token });

    expect(res.errors).toEqual(REFRESH_HINT);
    expect(res.data).toBeNull();
  });
});
