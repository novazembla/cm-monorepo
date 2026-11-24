import { CombinedGraphQLErrors, type ErrorLike } from "@apollo/client";

/**
 * Gives a mutation result the shape the screens read: the server's GraphQL errors as `errors`
 * (same messages), and any other failure (network, HTTP status, a refused session refresh)
 * thrown, so the screen's catch branch handles it as before.
 */
export const withGraphQLErrors = <
  T extends { data?: unknown; error?: ErrorLike },
>(
  result: T
) => {
  const { error, ...rest } = result;
  if (error && !CombinedGraphQLErrors.is(error)) throw error;
  return { ...rest, errors: error ? error.errors : undefined };
};
