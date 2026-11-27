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

// Express treats a middleware as an error handler only when it declares four parameters.
export const errorDisplayInResponse: ErrorRequestHandler = (
  err,
  _req,
  res,
  next
) => {
  // the answer has begun: Express closes the connection
  if (res?.headersSent) return next(err);

  let { statusCode, message } = err;

  // an error that is not the API's own tells the client nothing but the status
  // text, in every environment; its text goes to the log through `lastErr`
  if (!err.isOperational) {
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
    // the stack carries the text, so a masked error never shows it
    ...(process?.env?.NODE_ENV === "development" &&
      err.isOperational && { stack: err.stack }),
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
