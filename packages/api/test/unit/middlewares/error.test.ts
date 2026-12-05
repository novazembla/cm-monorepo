/**
 * The three terminating Express handlers of `middlewares/error.ts` (wired by
 * `addTerminatingErrorHandlingToApp`): error normalisation, the JSON error response
 * (a non-operational error is masked in every environment, stack only in development) and the 404 converter.
 * Plain unit tests with fake req/res/next, no app and no DB.
 */
import type { Request, Response } from "express";
import { afterEach, describe, expect, it, type Mock, vi } from "vitest";
import {
  errorConvert404ToApiError,
  errorDisplayInResponse,
  errorProcessErrors,
} from "../../../src/middlewares/error";
import { ApiError } from "../../../src/utils/ApiError";

interface FakeRes {
  locals: Record<string, unknown>;
  status: Mock;
  json: Mock;
  headersSent?: boolean;
}

const noReq = {} as Request;
const asResponse = (res: object) => res as Response;

const fakeRes = (): FakeRes => {
  const res: FakeRes = {
    locals: {},
    status: vi.fn(() => res),
    json: vi.fn(() => res),
  };
  return res;
};

const process_ = (err: unknown, res: FakeRes = fakeRes()) => {
  const next = vi.fn();
  errorProcessErrors(err, noReq, asResponse(res), next);
  return { res, next };
};

const display = (err: unknown, res: FakeRes = fakeRes()) => {
  errorDisplayInResponse(err, noReq, asResponse(res), vi.fn());
  return res;
};

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("errorProcessErrors", () => {
  it("calls next() without an error and leaves res.locals alone", () => {
    const { res, next } = process_(undefined);
    expect(next).toHaveBeenCalledOnce();
    expect(next.mock.calls[0]).toEqual([undefined]);
    expect(res.locals.lastErr).toBeUndefined();
  });

  it("converts a plain Error to a non-operational 500 ApiError, keeps message and stack, sets lastErr", () => {
    const err = new Error("boom");
    const { res, next } = process_(err);
    const out = next.mock.calls[0][0];
    expect(out).toBeInstanceOf(ApiError);
    expect(out).toMatchObject({
      statusCode: 500,
      message: "boom",
      isOperational: false,
      stack: err.stack,
    });
    expect(res.locals.lastErr).toBe(out);
  });

  it("keeps the statusCode of a non-ApiError and falls back to the status text without a message", () => {
    const { next } = process_({ statusCode: 418 });
    expect(next.mock.calls[0][0]).toMatchObject({
      statusCode: 418,
      message: "I'm a teapot",
      isOperational: false,
    });
  });

  it("falls back to 500 and 'Internal Server Error' for a bare object, with an empty stack", () => {
    const { next } = process_({});
    const out = next.mock.calls[0][0];
    expect(out).toMatchObject({
      statusCode: 500,
      message: "Internal Server Error",
    });
    expect(out.stack).toBeTruthy();
  });

  it("passes an ApiError through unchanged and records it as lastErr", () => {
    const err = new ApiError(403, "nope");
    const { res, next } = process_(err);
    expect(next.mock.calls[0][0]).toBe(err);
    expect(res.locals.lastErr).toBe(err);
  });

  it("passes an ApiError through when res has no locals", () => {
    const err = new ApiError(400, "bad");
    const next = vi.fn();
    errorProcessErrors(err, noReq, asResponse({}), next);
    expect(next).toHaveBeenCalledWith(err);
  });
});

describe("errorDisplayInResponse", () => {
  it("answers with the status, code and message of the error and sets lastErr", () => {
    vi.stubEnv("NODE_ENV", "test");
    const err = new ApiError(404, "gone");
    const res = display(err);
    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.json).toHaveBeenCalledWith({ code: 404, message: "gone" });
    expect(res.locals.lastErr).toBe(err);
  });

  it("defaults the status to 500 when the error has none", () => {
    vi.stubEnv("NODE_ENV", "test");
    const res = display({ message: "x", isOperational: true });
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({ code: 500, message: "x" });
  });

  it("works when res has no locals", () => {
    vi.stubEnv("NODE_ENV", "test");
    const res: Pick<FakeRes, "status" | "json"> = {
      status: vi.fn(() => res),
      json: vi.fn(),
    };
    errorDisplayInResponse(
      new ApiError(400, "bad"),
      noReq,
      asResponse(res),
      vi.fn()
    );
    expect(res.json).toHaveBeenCalledWith({ code: 400, message: "bad" });
  });

  it("in production masks a non-operational error as a generic 500 and hides the stack", () => {
    vi.stubEnv("NODE_ENV", "production");
    const res = display(new ApiError(400, "secret detail", false));
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({
      code: 500,
      message: "Internal Server Error",
    });
  });

  it("in production masks an error without isOperational", () => {
    vi.stubEnv("NODE_ENV", "production");
    const res = display({ statusCode: 400, message: "secret detail" });
    expect(res.json).toHaveBeenCalledWith({
      code: 500,
      message: "Internal Server Error",
    });
  });

  it.each(["test", "development", "production"])(
    "in %s answers a non-operational error with the generic text and never its message",
    (env) => {
      vi.stubEnv("NODE_ENV", env);
      const raw = new Error("ENOENT: /srv/app/secret/path");
      const { next } = process_(raw);
      const res = display(next.mock.calls[0][0]);
      expect(res.status).toHaveBeenCalledWith(500);
      const answer = res.json.mock.calls[0][0];
      expect(answer).toMatchObject({
        code: 500,
        message: "Internal Server Error",
      });
      expect(answer.message).not.toContain("secret");
    }
  );

  it("keeps the original of a masked error for the log in lastErr", () => {
    vi.stubEnv("NODE_ENV", "test");
    const { res, next } = process_(new Error("disk full"));
    display(next.mock.calls[0][0], res);
    expect(res.locals.lastErr).toMatchObject({
      message: "disk full",
      isOperational: false,
    });
  });

  it("hands the error on when the answer has begun", () => {
    const err = new ApiError(400, "bad");
    const res = { ...fakeRes(), headersSent: true };
    const next = vi.fn();
    errorDisplayInResponse(err, noReq, asResponse(res), next);
    expect(next).toHaveBeenCalledWith(err);
    expect(res.json).not.toHaveBeenCalled();
  });

  it("in production keeps an operational error", () => {
    vi.stubEnv("NODE_ENV", "production");
    const res = display(new ApiError(422, "invalid input"));
    expect(res.status).toHaveBeenCalledWith(422);
    expect(res.json).toHaveBeenCalledWith({
      code: 422,
      message: "invalid input",
    });
  });

  it("includes the stack only in development", () => {
    const err = new ApiError(400, "bad");
    vi.stubEnv("NODE_ENV", "development");
    expect(display(err).json).toHaveBeenCalledWith({
      code: 400,
      message: "bad",
      stack: err.stack,
    });
    vi.stubEnv("NODE_ENV", "test");
    expect(display(err).json.mock.calls[0][0]).not.toHaveProperty("stack");
  });
});

describe("errorConvert404ToApiError", () => {
  it("hands an operational 404 ApiError to next()", () => {
    const next = vi.fn();
    errorConvert404ToApiError(noReq, asResponse({}), next);
    expect(next).toHaveBeenCalledOnce();
    const err = next.mock.calls[0][0];
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({
      statusCode: 404,
      message: "Not found",
      isOperational: true,
    });
  });
});
