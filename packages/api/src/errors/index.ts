import { GraphQLError } from "graphql";
import httpStatus from "http-status";

import type { ResolverContext } from "../schema/context.js";
import { isConnectionPoolTimeout } from "../db/pool.js";
import { logger } from "../services/serviceLogging.js";
import { ApiError } from "../utils/ApiError.js";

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

// The texts are a contract with the admin app (apps/backend/src/services/apollo.ts):
// "refresh" with UNAUTHENTICATED makes it refresh its token. Change both sides together.
export const AUTH_MESSAGES = {
  refresh: "Authentication failed (maybe refresh)",
  rejected: "GQL authorization rejected",
  denied: "Access Denied",
  notAuthorized: "Not authorized",
} as const;

/** What a client reads about a failure it must not learn the details of. */
export const INTERNAL_ERROR_MESSAGE = "Internal server error";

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
  new GraphQLError(message, {
    extensions: {
      code,
    },
  });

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
  ctx: ResolverContext;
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

  // any other error is a fault of the server (a failing lookup, a bug), not a
  // refusal: the text goes to the log, the client gets the generic answer
  logger.error(`authorization check failed: ${error.name} ${error.message}`);
  return apiGraphQLError(INTERNAL_ERROR_MESSAGE, "INTERNAL_SERVER_ERROR");
};

// `extensions` and `originalError` are re-typed loosely: the raised error may
// carry fields (such as an `exception` object of an older server library) that
// GraphQL's typings do not know.
type RaisedExtensions = {
  code?: string;
  http?: unknown;
  exception?: {
    name?: string;
    message?: string;
    statusCode?: number;
    stacktrace?: string[];
  };
};

type RaisedError = Omit<GraphQLError, "extensions" | "originalError"> & {
  extensions?: RaisedExtensions;
  originalError?: Error & {
    originalError?: Error;
    extensions?: RaisedExtensions;
    code?: string;
    statusCode?: number;
  };
};

/**
 * What a client is told about one raised error. `locations: true` asks the
 * caller to keep the error's source locations (graphql computes them from the
 * error's nodes), an array is passed on as it is.
 */
export interface ClientError {
  message: string;
  locations?: true | ReadonlyArray<{ line: number; column: number }>;
  path?: ReadonlyArray<string | number>;
  extensions?: Record<string, unknown>;
}

const internalAnswer = (): ClientError => ({
  message: INTERNAL_ERROR_MESSAGE,
  extensions: { code: "INTERNAL_SERVER_ERROR" },
});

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
): ClientError => {
  const err = error as RaisedError;

  const msg = `GraphQL [${err?.path?.join(", ") ?? ""}]`;
  const stackTrace = (err?.extensions?.exception?.stacktrace?.join("\n") ??
    err.originalError?.stack) as string | undefined;

  // the error raised by a resolver is wrapped in a GraphQLError: get the
  // original message and pass it on
  const originalMsg =
    (err?.originalError as Error & { originalError?: Error })?.originalError
      ?.message ?? err.message;

  // 0. a variable value that does not fit its type (no field is involved yet)
  if (!err.path && /^Variable "\$/.test(err.message))
    return {
      message: err.message,
      locations: true,
      extensions: { code: "BAD_USER_INPUT" },
    };

  // 0b. the server refused the request itself (batching, unknown parameter,
  // a mutation sent with GET, too many requests, ...): the code and the HTTP
  // details it carries are kept
  if (
    !err.path &&
    err.extensions?.http &&
    err.extensions?.code &&
    err.extensions.code !== "GRAPHQL_PARSE_FAILED"
  )
    return {
      message: err.message,
      extensions: { code: err.extensions.code, http: err.extensions.http },
    };

  // 1. database errors: never show Prisma text
  const prismaCode = err.originalError?.code;
  const isPrismaError =
    (typeof prismaCode === "string" && /^P\d{4}$/.test(prismaCode)) ||
    /^PrismaClient/.test(String(err.originalError?.name ?? "")) ||
    err.message.indexOf("prisma") > -1 ||
    isConnectionPoolTimeout(err.originalError);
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

    return { message: "Bad request" };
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
        : (err?.extensions?.exception?.message ?? err.message);

    return { message, extensions: { code: authCode } };
  }

  // map the plain "Not authorized" error the field authorization returns when
  // it did not go through authorizeRefusal
  if (err.name === "GraphQLError" && err.message === "Not authorized") {
    logger.warn(`${msg} AuthenticationError: ${originalMsg}`);

    if (originalMsg === AUTH_MESSAGES.rejected)
      return {
        message: AUTH_MESSAGES.denied,
        extensions: { code: "FORBIDDEN" },
      };

    if (
      originalMsg === AUTH_MESSAGES.refresh ||
      originalMsg === AUTH_MESSAGES.notAuthorized
    )
      return { message: originalMsg, extensions: { code: "UNAUTHENTICATED" } };

    return internalAnswer();
  }

  // 3. validation
  if (err.name === "ValidationError" || err.name === "UserInputError") {
    if (development) {
      logger.debug(`${msg} ${stackTrace}`);
    }

    return {
      message: err.message,
      locations: true,
      path: err.path,
      extensions: err.extensions?.code ? { code: err.extensions.code } : {},
    };
  }

  if (err.name === "GraphQLError") {
    if (err?.extensions?.code === "GRAPHQL_VALIDATION_FAILED") {
      if (development) {
        logger.debug(`${msg} ${stackTrace}`);
      }
      return {
        message: err?.extensions?.exception?.message ?? err.message,
        locations: true,
        extensions: { code: "GRAPHQL_VALIDATION_FAILED" },
      };
    }
  }

  // 4. the API raised an error: make sure its message gets through
  const apiError =
    err.originalError instanceof ApiError ? err.originalError : undefined;
  if (
    err.name === "GraphQLError" &&
    (err?.extensions?.exception?.name === "ApiError" || apiError)
  ) {
    const code = codeForStatus(
      err?.extensions?.exception?.statusCode ?? err.originalError?.statusCode
    );

    if (
      development &&
      (code === "INTERNAL_SERVER_ERROR" || code === "BAD_REQUEST")
    ) {
      logger.debug(`${msg} ${stackTrace}`);
    }

    return {
      message:
        err?.extensions?.exception?.message ??
        err.originalError?.message ??
        err.message,
      locations: true,
      path: err.path,
      extensions: {
        code,
        ...(development && stackTrace
          ? { exception: { stacktrace: stackTrace.split("\n") } }
          : {}),
      },
    };
  }

  // 5. finally make sure to only return api errors
  const parseFailed = err.extensions?.code === "GRAPHQL_PARSE_FAILED";
  const name = parseFailed ? "SyntaxError" : err.name;

  // TODO: remove this one once error handling is stable ..
  console.error(
    `ERROR ERROR ERROR !!!! Untracked GraphQL Error ${name} ${err.message}`,
    err
  );

  // only errors of GraphQL itself keep their text (a query that does not
  // parse, a value a scalar refuses); an error raised by the server's own code
  // is answered generically, the text stays in the log
  const raised = err.originalError;
  const alreadyGeneric =
    err.message === INTERNAL_ERROR_MESSAGE ||
    raised?.message === INTERNAL_ERROR_MESSAGE;
  // the server's executor hands a refusal of a scalar (a value that the
  // scalars of the schema do not accept) on as a plain `Error` with the
  // scalar's text; only that exact class and those texts keep their message
  const scalarRefusal =
    raised?.constructor === Error &&
    /^Value is not (string|a valid (JWT|DateTime|email address))\b/.test(
      raised.message
    );
  const raisedByServerCode =
    !parseFailed &&
    !scalarRefusal &&
    !!raised &&
    raised.name !== "GraphQLError";
  const answer: ClientError =
    alreadyGeneric || raisedByServerCode
      ? internalAnswer()
      : { message: `${name} ${err.message}` };

  if (development) {
    logger.debug(`${msg} ${stackTrace}`);
  } else {
    logger.warn(`${msg} ApiError ${raised?.message ?? err.message}`);
  }
  return answer;
};
