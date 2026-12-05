/**
 * Pins the message the error middleware (`middlewares/error.ts › errorProcessErrors`)
 * gives an error without a message, for every status code the API code names through
 * `http-status`. The message is the library's status text and reaches clients in the
 * JSON error body, so a changed text after an upgrade shows here.
 */
import type { Request, Response } from "express";
import { describe, expect, it, vi } from "vitest";
import { errorProcessErrors } from "../../../src/middlewares/error";

const messageFor = (statusCode: number) => {
  const next = vi.fn();
  errorProcessErrors(
    { statusCode },
    {} as Request,
    { locals: {} } as Response,
    next
  );
  return next.mock.calls[0][0].message;
};

describe("error middleware status texts", () => {
  it.each([
    [400, "Bad Request"],
    [401, "Unauthorized"],
    [403, "Forbidden"],
    [404, "Not Found"],
    [409, "Conflict"],
    [413, "Request Entity Too Large"],
    [415, "Unsupported Media Type"],
    [422, "Unprocessable Entity"],
    [429, "Too Many Requests"],
    [500, "Internal Server Error"],
  ])("gives status %i without a message the text %s", (status, text) => {
    expect(messageFor(status)).toBe(text);
  });
});
