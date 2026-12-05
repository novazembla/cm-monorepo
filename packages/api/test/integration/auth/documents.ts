/**
 * GraphQL documents and small request helpers shared by the auth, session, CORS and
 * public-output tests in this directory.
 *
 * `api.login()` only returns the access token and the refresh cookie and throws on a failed
 * login, so tests that need the preview token or a refused login send `AUTH_LOGIN` themselves.
 */
import type { GqlResult, TestApi } from "../../support/api";

import type { AuthTokensData } from "./types";

export const AUTH_LOGIN = /* GraphQL */ `
  mutation authLogin($scope: String!, $email: EmailAddress!, $password: String!) {
    authLogin(scope: $scope, email: $email, password: $password) {
      tokens {
        access { token expires }
        refresh { expires }
        preview { token expires }
      }
    }
  }
`;

export const AUTH_REFRESH = /* GraphQL */ `
  mutation authRefresh($scope: String!) {
    authRefresh(scope: $scope) {
      tokens { access { token expires } refresh { expires } }
    }
  }
`;

export const AUTH_LOGOUT = /* GraphQL */ `
  mutation authLogout($userId: Int!) {
    authLogout(userId: $userId) { result }
  }
`;

export const AUTH_PASSWORD_REQUEST = /* GraphQL */ `
  mutation authPasswordRequest($scope: String!, $email: EmailAddress!) {
    authPasswordRequest(scope: $scope, email: $email) { result }
  }
`;

export const AUTH_PASSWORD_RESET = /* GraphQL */ `
  mutation authPasswordReset($password: String!, $token: String!) {
    authPasswordReset(password: $password, token: $token) { result }
  }
`;

export const AUTH_REQUEST_VERIFICATION = /* GraphQL */ `
  mutation authRequestEmailVerificationEmail($scope: String!, $userId: Int!) {
    authRequestEmailVerificationEmail(scope: $scope, userId: $userId) { result }
  }
`;

export const AUTH_VERIFY_EMAIL = /* GraphQL */ `
  mutation authVerifyEmail($token: String!) {
    authVerifyEmail(token: $token) { result }
  }
`;

/** Needs `userRead` (administrator only). */
export const USERS_EMAILS = /* GraphQL */ `
  query users {
    users { totalCount users { id email } }
  }
`;

export const PROFILE_READ = /* GraphQL */ `
  query userProfileRead($scope: String!, $id: Int!) {
    userProfileRead(scope: $scope, id: $id) { id email }
  }
`;

/** The access token of an authLogin result, or undefined when none was issued. */
export const accessTokenOf = (
  res: Pick<GqlResult, "data">
): string | undefined =>
  (res.data as AuthTokensData | null | undefined)?.authLogin?.tokens?.access
    ?.token ?? undefined;

/** "refreshToken=<jwt>" → "<jwt>" */
export const jwtOfCookie = (cookie: string): string =>
  cookie.replace(/^refreshToken=/, "");

/** Runs authRefresh with only the refresh cookie (no Authorization header) and returns the new access token, if any. */
export async function refreshWithCookie(
  api: TestApi,
  refreshCookie: string
): Promise<string | undefined> {
  const res = await api.gql<AuthTokensData>(
    AUTH_REFRESH,
    { scope: "backend" },
    { cookie: refreshCookie }
  );
  return res.data?.authRefresh?.tokens?.access?.token ?? undefined;
}

/**
 * Waits for `p` or `ms`, whichever comes first, and tells which one won.
 * Used only as a fallback for code that should block on a held call: today the call is not
 * awaited and `p` wins at once; after a fix `p` waits for the hold and the fallback lets the
 * test release it instead of timing out.
 */
export async function settlesWithin(
  p: Promise<unknown>,
  ms: number
): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const fallback = new Promise<boolean>((ok) => {
    timer = setTimeout(() => ok(false), ms);
  });
  try {
    return await Promise.race([
      p.then(
        () => true,
        () => true
      ),
      fallback,
    ]);
  } finally {
    clearTimeout(timer);
  }
}
