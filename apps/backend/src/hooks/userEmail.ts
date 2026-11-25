/** The message the API answers with when another user has the e-mail address. */
const EMAIL_TAKEN_ERROR = "Email already taken";

/** Whether the GraphQL errors of a mutation say that the e-mail address is in use. */
export const hasEmailTakenError = (
  errors: ReadonlyArray<{ message?: string }> | undefined
) => !!errors?.some((error) => error.message === EMAIL_TAKEN_ERROR);

/**
 * Whether saving `typed` over the `stored` address changes the address. Like the API, letter case alone
 * is no change, so a case-only edit keeps the address verified.
 */
export const isEmailAddressChanged = (
  stored: string | null | undefined,
  typed: string | null | undefined
) => !!stored && !!typed && stored.toLowerCase() !== typed.toLowerCase();
