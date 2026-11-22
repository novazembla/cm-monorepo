import { GraphQLError } from "graphql";
import type { GraphQLFormattedError } from "graphql";
import httpStatus from "http-status";

import type { NexusResolverContext } from "../nexus-graphql/context";
import { logger } from "../services/serviceLogging";
import { ApiError } from "../utils/ApiError";

/**
 * Error answers of the GraphQL API, kept independent of the GraphQL server
 * library: the codes, the messages the clients see and the one function that
 * turns a raised error into the answer.
 */

export type ErrorCode =
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "BAD_USER_INPUT"
  | "BAD_REQUEST"
  | "UNAUTHORIZED"
  | "INTERNAL_SERVER_ERROR";

export const AUTH_MESSAGES = {
  refresh: "Authentication failed (maybe refresh)",
  rejected: "GQL authorization rejected",
  denied: "Access Denied",
  notAuthorized: "Not authorized",
} as const;

/** The answer code of an ApiError with this HTTP status. */
export const codeForStatus = (status: number | undefined): ErrorCode => {
  switch (status) {
    case httpStatus.BAD_REQUEST:
      return "BAD_REQUEST";
    case httpStatus.UNAUTHORIZED:
      return "UNAUTHORIZED";
    case httpStatus.FORBIDDEN:
      return "FORBIDDEN";
    case httpStatus.NOT_FOUND:
      return "NOT_FOUND";
    case httpStatus.UNPROCESSABLE_ENTITY:
      return "BAD_USER_INPUT";
    default:
      return "INTERNAL_SERVER_ERROR";
  }
};

export const apiGraphQLError = (message: string, code: ErrorCode) =>
  new GraphQLError(
    message,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    {
      code,
    }
  );

/** No usable access token, but the refresh cookie is valid: the client should refresh. */
export const refreshRequired = () =>
  apiGraphQLError(AUTH_MESSAGES.refresh, "UNAUTHENTICATED");

/** The caller is known and authorization says no (clients see "Access Denied"). */
export const authorizationRejected = () =>
  apiGraphQLError(AUTH_MESSAGES.rejected, "FORBIDDEN");

/**
 * Turns every refusal of a field's authorize callback (thrown error, returned
 * error or `false`) into the error the client gets.
 */
export const authorizeRefusal = ({
  error,
  ctx,
}: {
  error: Error;
  ctx: NexusResolverContext;
}): Error => {
  if ((error as GraphQLError).extensions?.code) return error;

  if (error.message === AUTH_MESSAGES.refresh) return refreshRequired();
  if (error.message === AUTH_MESSAGES.rejected) return authorizationRejected();

  if (error.message === AUTH_MESSAGES.notAuthorized) {
    // a refusal by a callback that returns false: a caller with an accepted
    // access token is known, so the answer is "forbidden", not "log in"
    if (ctx?.tokenInfo?.validAccessTokenProvided)
      return authorizationRejected();
    return apiGraphQLError(AUTH_MESSAGES.notAuthorized, "UNAUTHENTICATED");
  }

  return apiGraphQLError(error.message, "UNAUTHENTICATED");
};

// `extensions` and `originalError` are re-typed loosely: Apollo Server 3 puts
// an `exception` object into the extensions that GraphQL 16's typings do not know.
type RaisedError = Omit<GraphQLError, "extensions" | "originalError"> & {
  extensions?: Record<string, any>;
  originalError?: Error & {
    originalError?: Error;
    extensions?: Record<string, any>;
    code?: string;
    statusCode?: number;
  };
};

const codeOf = (err: RaisedError): string | undefined => {
  const own = err.extensions?.code;
  if (own === "UNAUTHENTICATED" || own === "FORBIDDEN") return own;
  const original = err.originalError?.extensions?.code;
  if (original === "UNAUTHENTICATED" || original === "FORBIDDEN")
    return original;
  return undefined;
};

/**
 * The answer for one raised GraphQL error. `development` adds stack traces to
 * the log and to ApiError answers.
 */
export const formatClientError = (
  error: GraphQLError,
  { development }: { development: boolean }
): GraphQLFormattedError => {
  const err = error as RaisedError;
  let returnedErr: Error = err;

  const msg = `ApolloServer [${err?.path?.join(", ") ?? ""}]`;
  const stackTrace = err?.extensions?.exception?.stacktrace?.join("\n");

  // the error raised by a resolver is wrapped in a GraphQLError: get the
  // original message and pass it on
  const originalMsg =
    (err?.originalError as Error & { originalError?: Error })?.originalError
      ?.message ?? err.message;

  // 1. database errors: never show Prisma text
  const prismaCode = err.originalError?.code;
  const isPrismaError =
    (typeof prismaCode === "string" && /^P\d{4}$/.test(prismaCode)) ||
    /^PrismaClient/.test(String(err.originalError?.name ?? "")) ||
    err.message.indexOf("prisma") > -1;
  if (isPrismaError) {
    logger.warn(`${msg} Prisma DB query rejected`);
    logger.debug(`${msg} ${stackTrace}`);

    if (prismaCode === "P2025")
      return {
        message: "Not found",
        locations: err.locations,
        path: err.path,
        extensions: { code: "NOT_FOUND" },
      };

    return new ApiError(httpStatus.BAD_REQUEST, "Bad request");
  }

  // 2. authentication and authorization
  const authCode = codeOf(err);
  if (authCode) {
    if (development) {
      logger.debug(`${msg} ${stackTrace}`);
    } else {
      logger.warn(`${msg} ${err.name} ${err.message}`);
    }

    const message =
      authCode === "FORBIDDEN" && err.message === AUTH_MESSAGES.rejected
        ? AUTH_MESSAGES.denied
        : err?.extensions?.exception?.message ?? err.message;

    return { message, extensions: { code: authCode } };
  }

  // map the error returned by nexus' fieldAuthorizePlugin() when it did not
  // go through authorizeRefusal
  if (err.name === "GraphQLError" && err.message === "Not authorized") {
    logger.warn(`${msg} AuthenticationError: ${originalMsg}`);

    if (originalMsg === AUTH_MESSAGES.rejected)
      return {
        message: AUTH_MESSAGES.denied,
        extensions: { code: "FORBIDDEN" },
      };

    return { message: originalMsg, extensions: { code: "UNAUTHENTICATED" } };
  }

  // 3. validation
  if (err.name === "ValidationError" || err.name === "UserInputError") {
    if (development) {
      logger.debug(`${msg} ${stackTrace}`);
    }

    return err;
  }

  if (err.name === "GraphQLError") {
    if (err?.extensions?.code === "GRAPHQL_VALIDATION_FAILED") {
      if (development) {
        logger.debug(`${msg} ${stackTrace}`);
      }
      return {
        message: err?.extensions?.exception?.message,
        extensions: { code: "GRAPHQL_VALIDATION_FAILED" },
      };
    }
  }

  // 4. the API raised an error: make sure its message gets through
  if (
    err.name === "GraphQLError" &&
    (err?.extensions?.exception?.name === "ApiError" ||
      err.originalError instanceof ApiError)
  ) {
    returnedErr.message = err?.extensions?.exception?.message ?? err?.message;

    if (err?.extensions?.exception) {
      (returnedErr as any).extensions.exception.stacktrace = development
        ? err?.extensions?.exception?.stacktrace
        : undefined;
    }

    const code = codeForStatus(
      err?.extensions?.exception?.statusCode ?? err.originalError?.statusCode
    );

    (returnedErr as any).extensions.code = code;

    if (
      development &&
      (code === "INTERNAL_SERVER_ERROR" || code === "BAD_REQUEST")
    ) {
      logger.debug(`${msg} ${stackTrace}`);
    }

    return returnedErr;
  }

  // 5. finally make sure to only return api errors
  if (returnedErr.name !== "ApiError") {
    // TODO: remove this one once error handling is stable ..
    // eslint-disable-next-line no-console
    console.error(
      `ERROR ERROR ERROR !!!! Untracked GraphQL Error ${err.name} ${err.message}`,
      err
    );

    let code: number = httpStatus.INTERNAL_SERVER_ERROR;

    if (err?.extensions?.code === "UNAUTHENTICATED")
      code = httpStatus.UNAUTHORIZED;

    returnedErr = new ApiError(
      code,
      `${err.name} ${err.message}`,
      true,
      development ? stackTrace : undefined
    );
  }

  if (development) {
    logger.debug(`${msg} ${stackTrace}`);
  } else {
    logger.warn(`${msg} ${returnedErr.name} ${returnedErr.message}`);
  }
  return returnedErr;
};
