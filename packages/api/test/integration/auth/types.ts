/**
 * The answers of the documents in `documents.ts`, as far as the tests read them. Each type names
 * only the fields the tests look at; none of it is checked against the schema.
 */

/** `{ <field>: { result } }`: the answer of a mutation that returns a result flag. */
export type ResultData<K extends string> = {
  [P in K]: { result: boolean };
};

export interface AuthPayload {
  tokens?: {
    access?: { token?: string | null; expires?: string | null } | null;
    refresh?: { expires?: string | null } | null;
    preview?: { token?: string | null; expires?: string | null } | null;
  } | null;
}

/** `authLogin` and `authRefresh`. */
export interface AuthTokensData {
  authLogin?: AuthPayload | null;
  authRefresh?: AuthPayload | null;
}

/** `USERS_EMAILS`. */
export interface UsersEmailsData {
  users?: {
    totalCount?: number;
    users?: { id: number; email: string }[];
  } | null;
}

/** `PROFILE_READ`. */
export interface ProfileReadData {
  userProfileRead?: { id: number; email?: string } | null;
}

/** `userSignup`. */
export interface SignupData {
  userSignup?: (AuthPayload & { user?: { id: number } | null }) | null;
}

/** The tokens of a login, when the test reads them without checking for null first. */
export interface TokenPair {
  access: { token: string; expires: string };
  refresh: { expires: string };
  preview: { token: string; expires: string };
}

/** `authLogin` of a login that succeeded. */
export interface LoginData {
  authLogin: { tokens: TokenPair };
}

/** `authRefresh` of a refresh that succeeded. */
export interface RefreshData {
  authRefresh: { tokens: Pick<TokenPair, "access" | "refresh"> };
}

/** `userSignup` of a signup that succeeded. */
export interface SignedUpData {
  userSignup: { user: { id: number }; tokens: TokenPair };
}
