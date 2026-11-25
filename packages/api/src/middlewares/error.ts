import httpStatus from "http-status";
import type { ErrorRequestHandler, RequestHandler } from "express";

import { ApiError } from "../utils/ApiError.js";

// http-status types its export by its known keys only, so a status code held in a
// variable needs a lookup that accepts any number
const statusText = (statusCode: number): string | undefined => {
  const text = (httpStatus as Record<number, unknown>)[statusCode];
  return typeof text === "string" ? text : undefined;
};

export const errorProcessErrors: ErrorRequestHandler = (
  err,
  _req,
  res,
  next
) => {
  if (!err) return next(err);

  if (err && !(err instanceof ApiError)) {
    const statusCode = err.statusCode || httpStatus.INTERNAL_SERVER_ERROR;
    const message = err.message || statusText(statusCode);

    const error = new ApiError(statusCode, message, false, err.stack ?? "");
    res.locals.lastErr = error;
    return next(error);
  }

  if (res?.locals) res.locals.lastErr = err;

  next(err);
};

// Express treats a middleware as an error handler only when it declares four parameters,
// so `_next` must stay even though it is unused.
export const errorDisplayInResponse: ErrorRequestHandler = (
  err,
  _req,
  res,
  _next
) => {
  let { statusCode, message } = err;
  if (process.env.NODE_ENV === "production" && !err.isOperational) {
    statusCode = httpStatus.INTERNAL_SERVER_ERROR;
    message = httpStatus[httpStatus.INTERNAL_SERVER_ERROR];
  }

  if (res?.locals) {
    res.locals.lastErr = err;
  }

  statusCode = statusCode ?? 500;

  const response = {
    code: statusCode,
    message,
    ...(process?.env?.NODE_ENV === "development" && { stack: err.stack }),
  };

  res.status(statusCode).json(response);
};

export const errorConvert404ToApiError: RequestHandler = (_req, _res, next) => {
  next(new ApiError(httpStatus.NOT_FOUND, "Not found"));
};

const d = {
  errorConvert404ToApiError,
  errorProcessErrors,
  errorDisplayInResponse,
};
export default d;
