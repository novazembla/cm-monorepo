/**
 * The error module: the status → code table and the exact answer shapes of formatClientError,
 * called with hand-built GraphQL errors (no server, no DB).
 *
 * Targets:
 * - packages/api/src/errors/index.ts › codeForStatus, formatClientError, authorizeRefusal
 */
import { describe, expect, it, vi } from "vitest";
import { GraphQLError } from "graphql";
import {
  apiGraphQLError,
  authorizationRejected,
  authorizeRefusal,
  codeForStatus,
  formatClientError,
  refreshRequired,
} from "../../../src/errors";
import { ApiError } from "../../../src/utils/ApiError";

/** An error with the fields the API adds to it (a GraphQL code in `extensions`, a Prisma `code`). */
type RaisedError = Error & {
  extensions?: { code?: string; [key: string]: unknown };
  code?: string;
};

/** The answer of formatClientError as the tests read it. */
interface ClientAnswer {
  message: string;
  path?: unknown[];
  extensions: {
    code: string;
    exception?: { stacktrace?: unknown };
  };
}

const answer = (...args: Parameters<typeof formatClientError>) =>
  formatClientError(...args) as unknown as ClientAnswer;

/** A GraphQLError as graphql-js and Apollo hand it to formatError: the raised error is the original. */
const located = (original: Error, path: (string | number)[] = ["field"]) => {
  const err = new GraphQLError(original.message, {
    path,
    originalError: original,
    extensions: (original as RaisedError).extensions,
  });
  (err as RaisedError).extensions = {
    ...(original as RaisedError).extensions,
    code: (original as RaisedError).extensions?.code ?? "INTERNAL_SERVER_ERROR",
    exception: { ...original },
  };
  return err;
};

describe("codeForStatus", () => {
  it.each([
    [400, "BAD_REQUEST"],
    [401, "UNAUTHORIZED"],
    [403, "FORBIDDEN"],
    [404, "NOT_FOUND"],
    [422, "BAD_USER_INPUT"],
    [500, "INTERNAL_SERVER_ERROR"],
    [418, "INTERNAL_SERVER_ERROR"],
  ])("status %i answers %s", (status, code) => {
    expect(codeForStatus(status)).toBe(code);
  });
});

describe("formatClientError", () => {
  it("answers a refused logged-in caller as Access Denied / FORBIDDEN, with no path or locations", () => {
    expect(
      formatClientError(located(authorizationRejected()), {
        development: false,
      })
    ).toEqual({
      message: "Access Denied",
      extensions: { code: "FORBIDDEN" },
    });
  });

  it("answers the refresh hint as UNAUTHENTICATED with its own message", () => {
    expect(
      formatClientError(located(refreshRequired()), { development: false })
    ).toEqual({
      message: "Authentication failed (maybe refresh)",
      extensions: { code: "UNAUTHENTICATED" },
    });
  });

  it("keeps the message of any other UNAUTHENTICATED error", () => {
    expect(
      formatClientError(
        located(apiGraphQLError("Login Failed", "UNAUTHENTICATED")),
        { development: false }
      )
    ).toEqual({
      message: "Login Failed",
      extensions: { code: "UNAUTHENTICATED" },
    });
  });

  it("answers an ApiError with the code of its status and keeps message and path", () => {
    const out = answer(located(new ApiError(404, "Not found"), ["userRead"]), {
      development: false,
    });
    expect(out.message).toBe("Not found");
    expect(out.path).toEqual(["userRead"]);
    expect(out.extensions.code).toBe("NOT_FOUND");
    expect(out.extensions.exception?.stacktrace).toBeUndefined();
  });

  it("answers an ApiError 422 as BAD_USER_INPUT", () => {
    const out = answer(located(new ApiError(422, "Please accept")), {
      development: false,
    });
    expect(out.extensions.code).toBe("BAD_USER_INPUT");
  });

  it("answers a Prisma record-not-found as NOT_FOUND without Prisma text", () => {
    const prisma: RaisedError = new Error(
      "Invalid `prisma.user.delete()` invocation: record not found"
    );
    prisma.code = "P2025";
    const out = answer(located(prisma, ["userDelete"]), {
      development: false,
    });
    expect(out).toMatchObject({
      message: "Not found",
      path: ["userDelete"],
      extensions: { code: "NOT_FOUND" },
    });
  });

  it("answers any other Prisma error as Bad request", () => {
    const prisma: RaisedError = new Error(
      "Invalid `prisma.user.create()` invocation"
    );
    prisma.code = "P2002";
    const out = answer(located(prisma), { development: false });
    expect(out.message).toBe("Bad request");
    expect(JSON.stringify(out)).not.toContain("prisma");
  });
});

/** The error of a refused field as graphql-js wraps it: a located error around the error the check raised. */
const wrappedRefusal = (cause: Error) =>
  new GraphQLError("Not authorized", {
    path: ["events"],
    originalError: new GraphQLError("Not authorized", { originalError: cause }),
  });

describe("formatClientError: errors that are not the API's own", () => {
  it.each([
    ["a plain error raised by a resolver", new Error("db-host-17 lost")],
    ["a type error raised by a resolver", new TypeError("db-host-17 lost")],
  ])("%s is answered generically, without its text", (_name, original) => {
    const console_ = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    const out = formatClientError(located(original, ["events"]), {
      development: false,
    });
    expect(JSON.stringify(out)).not.toContain("db-host-17");
    expect(out.extensions?.code).toBe("INTERNAL_SERVER_ERROR");
    console_.mockRestore();
  });

  it.each([
    [
      "a plain error that only starts like a scalar refusal",
      new Error("Value is not reachable: db-host-17"),
    ],
    [
      "a type error with the text of a scalar refusal",
      new TypeError("Value is not a valid JWT: db-host-17"),
    ],
  ])("%s is answered generically, without its text", (_name, original) => {
    const console_ = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    const out = formatClientError(located(original, ["events"]), {
      development: false,
    });
    expect(JSON.stringify(out)).not.toContain("db-host-17");
    expect(out.extensions?.code).toBe("INTERNAL_SERVER_ERROR");
    console_.mockRestore();
  });

  it('answers the plain "Not authorized" error without the text of the error that caused it', () => {
    const out = formatClientError(
      wrappedRefusal(new Error("db-host-17 lost")),
      { development: false }
    );
    expect(JSON.stringify(out)).not.toContain("db-host-17");
    expect(out.extensions?.code).toBe("INTERNAL_SERVER_ERROR");
  });

  it('keeps the two known texts of the plain "Not authorized" error', () => {
    const rejected = wrappedRefusal(new Error("GQL authorization rejected"));
    expect(formatClientError(rejected, { development: false })).toEqual({
      message: "Access Denied",
      extensions: { code: "FORBIDDEN" },
    });
    const refused = wrappedRefusal(new Error("Not authorized"));
    expect(formatClientError(refused, { development: false })).toEqual({
      message: "Not authorized",
      extensions: { code: "UNAUTHENTICATED" },
    });
  });
});

describe("formatClientError: errors of the request itself", () => {
  const request = (message: string, extensions: Record<string, unknown>) =>
    new GraphQLError(message, { extensions });

  it("names a parse error as SyntaxError, as the fallback always did", () => {
    const console_ = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    const parse = request("Syntax Error: Expected Name, found <EOF>.", {
      code: "GRAPHQL_PARSE_FAILED",
      http: { status: 400 },
    });
    expect(formatClientError(parse, { development: false })).toEqual({
      message: "SyntaxError Syntax Error: Expected Name, found <EOF>.",
    });
    console_.mockRestore();
  });

  it("answers a variable that does not fit its type as BAD_USER_INPUT and keeps the locations", () => {
    const err = request(
      'Variable "$e" got invalid value "x"; Value is not a valid email address: x',
      { http: { status: 400 } }
    );
    expect(formatClientError(err, { development: false })).toEqual({
      message: err.message,
      locations: true,
      extensions: { code: "BAD_USER_INPUT" },
    });
  });

  it("passes a refusal of the server (batching, GET mutation, rate limit) on with its code and HTTP details", () => {
    const http = { status: 429, headers: { "Retry-After": "60" } };
    expect(
      formatClientError(
        request("Too many requests, please try again later", {
          code: "TOO_MANY_REQUESTS",
          http,
        }),
        { development: false }
      )
    ).toEqual({
      message: "Too many requests, please try again later",
      extensions: { code: "TOO_MANY_REQUESTS", http },
    });
    expect(
      formatClientError(
        request("Batching is not supported.", {
          code: "BAD_REQUEST",
          http: { status: 400 },
        }),
        { development: false }
      )
    ).toMatchObject({ extensions: { code: "BAD_REQUEST" } });
  });

  it("answers a validation error with its message and GRAPHQL_VALIDATION_FAILED", () => {
    const err = request('Cannot query field "x" on type "Query".', {
      code: "GRAPHQL_VALIDATION_FAILED",
    });
    expect(formatClientError(err, { development: false })).toMatchObject({
      message: 'Cannot query field "x" on type "Query".',
      extensions: { code: "GRAPHQL_VALIDATION_FAILED" },
    });
  });

  it("gives an ApiError raised by a resolver (no enrichment of the error) its code, and a stack trace only in development", () => {
    const raised = new GraphQLError("Not found", {
      path: ["userRead"],
      originalError: new ApiError(404, "Not found"),
    });
    expect(formatClientError(raised, { development: false })).toEqual({
      message: "Not found",
      locations: true,
      path: ["userRead"],
      extensions: { code: "NOT_FOUND" },
    });
    const dev = answer(raised, { development: true });
    expect(Array.isArray(dev.extensions.exception?.stacktrace)).toBe(true);
  });
});

describe("authorizeRefusal", () => {
  const ctx = (access: boolean) =>
    ({
      tokenInfo: { validAccessTokenProvided: access },
    }) as unknown as Parameters<typeof authorizeRefusal>[0]["ctx"];

  it("turns a false of a logged-in caller into Access Denied", () => {
    const err = authorizeRefusal({
      error: new Error("Not authorized"),
      ctx: ctx(true),
    });
    expect(err.message).toBe("GQL authorization rejected");
    expect((err as RaisedError).extensions?.code).toBe("FORBIDDEN");
  });

  it("keeps a false of a caller without an access token as UNAUTHENTICATED Not authorized", () => {
    const err = authorizeRefusal({
      error: new Error("Not authorized"),
      ctx: ctx(false),
    });
    expect(err.message).toBe("Not authorized");
    expect((err as RaisedError).extensions?.code).toBe("UNAUTHENTICATED");
  });

  it("maps a thrown helper error to its code", () => {
    expect(
      (
        authorizeRefusal({
          error: new Error("GQL authorization rejected"),
          ctx: ctx(false),
        }) as RaisedError
      ).extensions?.code
    ).toBe("FORBIDDEN");
    expect(
      (
        authorizeRefusal({
          error: new Error("Authentication failed (maybe refresh)"),
          ctx: ctx(false),
        }) as RaisedError
      ).extensions?.code
    ).toBe("UNAUTHENTICATED");
  });

  it("answers any other thrown error as a generic internal error without its text", () => {
    const other = authorizeRefusal({
      error: new Error("something with db-host-17"),
      ctx: ctx(true),
    });
    expect(other.message).not.toContain("db-host-17");
    expect((other as RaisedError).extensions?.code).toBe(
      "INTERNAL_SERVER_ERROR"
    );
  });
});

describe("formatClientError, database driver pool timeouts", () => {
  it.each([
    "timeout exceeded when trying to connect",
    "Connection terminated due to connection timeout",
  ])(
    "a connection-pool timeout of the database driver answers Bad request like other database errors (%s)",
    (text) => {
      const err = new GraphQLError(text, {
        originalError: new Error(text),
        path: ["events"],
      });
      expect(formatClientError(err, { development: false })).toEqual({
        message: "Bad request",
      });
    }
  );
});
