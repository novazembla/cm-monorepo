/**
 * GraphQL documents and small helpers shared by the user, profile and admin-list tests in this
 * directory. Auth documents (login, refresh, password reset) come from `../auth/documents`.
 */
import type { GqlResult } from "../../support/api";

export const USERS_LIST = /* GraphQL */ `
  query users($pageIndex: Int, $pageSize: Int, $orderBy: JSON, $where: JSON) {
    users(pageIndex: $pageIndex, pageSize: $pageSize, orderBy: $orderBy, where: $where) {
      totalCount
      users { id firstName lastName email role userBanned emailVerified }
    }
  }
`;

export const ADMIN_USERS = /* GraphQL */ `
  query adminUsers($roles: [String]!) {
    adminUsers(roles: $roles) { id firstName lastName }
  }
`;

export const USER_READ = /* GraphQL */ `
  query userRead($scope: String!, $id: Int!) {
    userRead(scope: $scope, id: $id) {
      id firstName lastName email emailVerified profileImageId role userBanned
      ownsEventImports ownsContentOnDelete ownsSubmittedSuggestions createdAt updatedAt
    }
  }
`;

export const USER_PROFILE_READ = /* GraphQL */ `
  query userProfileRead($scope: String!, $id: Int!) {
    userProfileRead(scope: $scope, id: $id) {
      id firstName lastName email emailVerified profileImageId
      profileImage { id status meta }
    }
  }
`;

export const USER_PROFILE_UPDATE = /* GraphQL */ `
  mutation userProfileUpdate($scope: String!, $id: Int!, $data: UserProfileUpdateInput!) {
    userProfileUpdate(scope: $scope, id: $id, data: $data) { id firstName lastName email emailVerified }
  }
`;

export const USER_PROFILE_PASSWORD_UPDATE = /* GraphQL */ `
  mutation userProfilePasswordUpdate($scope: String!, $id: Int!, $password: String!) {
    userProfilePasswordUpdate(scope: $scope, id: $id, password: $password) { id }
  }
`;

export const USER_CREATE = /* GraphQL */ `
  mutation userCreate($scope: String!, $data: UserCreateInput!) {
    userCreate(scope: $scope, data: $data) {
      id firstName lastName email emailVerified role userBanned
      ownsEventImports ownsContentOnDelete ownsSubmittedSuggestions
    }
  }
`;

export const USER_UPDATE = /* GraphQL */ `
  mutation userUpdate($scope: String!, $id: Int!, $data: UserUpdateInput!) {
    userUpdate(scope: $scope, id: $id, data: $data) { result }
  }
`;

export const USER_DELETE = /* GraphQL */ `
  mutation userDelete($scope: String!, $id: Int!) {
    userDelete(scope: $scope, id: $id) { result }
  }
`;

export const USER_PROFILE_IMAGE_DELETE = /* GraphQL */ `
  mutation userProfileImageDelete($scope: String!, $id: Int!) {
    userProfileImageDelete(scope: $scope, id: $id) { result }
  }
`;

export const USER_SIGNUP = /* GraphQL */ `
  mutation userSignup($scope: String!, $data: UserSignupInput!) {
    userSignup(scope: $scope, data: $data) {
      user { id }
      tokens { access { token } }
    }
  }
`;

/** A complete `UserCreateInput`; override what the case needs. */
export const createInput = (o: Record<string, unknown> = {}) => ({
  firstName: "Neu",
  lastName: "Nutzer",
  email: "neu.nutzer@example.test",
  password: "a-long-password-1",
  role: "contributor",
  userBanned: false,
  ownsEventImports: false,
  ownsContentOnDelete: false,
  ownsSubmittedSuggestions: false,
  acceptedTerms: true,
  ...o,
});

/** A complete `UserUpdateInput` (no password, no acceptedTerms); override what the case needs. */
export const updateInput = (o: Record<string, unknown> = {}) => ({
  firstName: "Neu",
  lastName: "Nutzer",
  email: "neu.nutzer@example.test",
  role: "contributor",
  userBanned: false,
  ownsEventImports: false,
  ownsContentOnDelete: false,
  ownsSubmittedSuggestions: false,
  ...o,
});

/** The message of the first error, or undefined when there was none. */
export const firstError = (res: GqlResult): string | undefined =>
  res.errors?.[0]?.message;

const fieldOf = (res: GqlResult, field: string): unknown =>
  (res.data as Record<string, unknown> | null | undefined)?.[field];

/** True when the call was refused with "Access Denied" (FORBIDDEN) and gave no data. */
export const isDenied = (res: GqlResult, field: string): boolean =>
  res.errors?.[0]?.message === "Access Denied" &&
  (fieldOf(res, field) ?? null) === null;

/** What an anonymous or role-less caller sees: not authorised (either text) and no data. */
export const isRefused = (res: GqlResult, field: string): boolean =>
  (res.errors?.length ?? 0) > 0 && (fieldOf(res, field) ?? null) === null;

/** A real access token for the user without logging in. */
export async function accessFor(userId: number): Promise<{ token: string }> {
  const { makeToken } = await import("../../support/tokens");
  return { token: await makeToken({ userId, type: "access" }) };
}

/** A refresh cookie ("refreshToken=<jwt>") with its stored row, issued without a login. */
export async function refreshCookieFor(userId: number): Promise<string> {
  const { makeToken } = await import("../../support/tokens");
  return `refreshToken=${await makeToken({ userId, type: "refresh", row: true })}`;
}
