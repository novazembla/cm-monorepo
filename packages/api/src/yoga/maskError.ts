import { GraphQLError } from "graphql";

import { formatClientError } from "../errors/index.js";

/**
 * Yoga's hook for every error that is about to leave the server: it turns the
 * raised error into the answer of `formatClientError` (the one place that
 * decides what a client may see). `isDev` is the server's development switch,
 * fixed when the server is built; the stack traces of development also need the
 * environment to say so when the error is raised.
 */
export const maskError = (
  error: unknown,
  _message: string,
  isDev?: boolean
): Error => {
  // an error that is not a GraphQL error was raised outside the execution of
  // a field: the request context could not be built. Yoga gives no marker for
  // that case, so any other error counts. The check goes by name, not by class,
  // because a second copy of graphql would fail an instanceof test.
  const contextFailure = (error as Error | undefined)?.name !== "GraphQLError";
  const raised = contextFailure
    ? new GraphQLError(
        `Context creation failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
        { originalError: error instanceof Error ? error : undefined }
      )
    : (error as GraphQLError);

  const answer = formatClientError(raised, {
    development: Boolean(isDev) && process.env.NODE_ENV === "development",
  });

  const keepLocations = Boolean(answer.locations);
  return new GraphQLError(answer.message, {
    nodes: keepLocations ? raised.nodes : undefined,
    source: keepLocations ? raised.source : undefined,
    positions: keepLocations ? raised.positions : undefined,
    path: answer.path,
    extensions: {
      ...answer.extensions,
      // a failure to build the context is a server error, as it always was
      ...(contextFailure ? { http: { status: 500 } } : {}),
    },
  });
};

export default maskError;
