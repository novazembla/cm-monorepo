/**
 * The error module: the status → code table and the exact answer shapes of formatClientError,
 * called with hand-built GraphQL errors (no server, no DB).
 *
 * Targets:
 * - packages/api/src/errors/index.ts › codeForStatus, formatClientError, authorizeRefusal
 */
import { describe, expect, it } from "vitest";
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

/** A GraphQLError as graphql-js and Apollo hand it to formatError: the raised error is the original. */
const located = (original: Error, path: (string | number)[] = ["field"]) => {
  const err = new GraphQLError(
    original.message,
    undefined,
    undefined,
    undefined,
    path,
    original,
    (original as any).extensions
  );
  (err as any).extensions = {
    ...(original as any).extensions,
    code: (original as any).extensions?.code ?? "INTERNAL_SERVER_ERROR",
    exception: { ...(original as any) },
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
    const out: any = formatClientError(
      located(new ApiError(404, "Not found"), ["userRead"]),
      { development: false }
    );
    expect(out.message).toBe("Not found");
    expect(out.path).toEqual(["userRead"]);
    expect(out.extensions.code).toBe("NOT_FOUND");
    expect(out.extensions.exception?.stacktrace).toBeUndefined();
  });

  it("answers an ApiError 422 as BAD_USER_INPUT", () => {
    const out: any = formatClientError(
      located(new ApiError(422, "Please accept")),
      { development: false }
    );
    expect(out.extensions.code).toBe("BAD_USER_INPUT");
  });

  it("answers a Prisma record-not-found as NOT_FOUND without Prisma text", () => {
    const prisma: any = new Error(
      "Invalid `prisma.user.delete()` invocation: record not found"
    );
    prisma.code = "P2025";
    const out: any = formatClientError(located(prisma, ["userDelete"]), {
      development: false,
    });
    expect(out).toMatchObject({
      message: "Not found",
      path: ["userDelete"],
      extensions: { code: "NOT_FOUND" },
    });
  });

  it("answers any other Prisma error as Bad request", () => {
    const prisma: any = new Error("Invalid `prisma.user.create()` invocation");
    prisma.code = "P2002";
    const out: any = formatClientError(located(prisma), { development: false });
    expect(out.message).toBe("Bad request");
    expect(JSON.stringify(out)).not.toContain("prisma");
  });
});

describe("authorizeRefusal", () => {
  const ctx = (access: boolean) =>
    ({ tokenInfo: { validAccessTokenProvided: access } } as any);

  it("turns a false of a logged-in caller into Access Denied", () => {
    const err = authorizeRefusal({
      error: new Error("Not authorized"),
      ctx: ctx(true),
    });
    expect(err.message).toBe("GQL authorization rejected");
    expect((err as any).extensions.code).toBe("FORBIDDEN");
  });

  it("keeps a false of a caller without an access token as UNAUTHENTICATED Not authorized", () => {
    const err = authorizeRefusal({
      error: new Error("Not authorized"),
      ctx: ctx(false),
    });
    expect(err.message).toBe("Not authorized");
    expect((err as any).extensions.code).toBe("UNAUTHENTICATED");
  });

  it("maps a thrown helper error to its code and any other thrown error to UNAUTHENTICATED", () => {
    expect(
      (
        authorizeRefusal({
          error: new Error("GQL authorization rejected"),
          ctx: ctx(false),
        }) as any
      ).extensions.code
    ).toBe("FORBIDDEN");
    expect(
      (
        authorizeRefusal({
          error: new Error("Authentication failed (maybe refresh)"),
          ctx: ctx(false),
        }) as any
      ).extensions.code
    ).toBe("UNAUTHENTICATED");
    const other = authorizeRefusal({
      error: new Error("something"),
      ctx: ctx(true),
    });
    expect(other.message).toBe("something");
    expect((other as any).extensions.code).toBe("UNAUTHENTICATED");
  });
});
