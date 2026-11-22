import rateLimit from "express-rate-limit";
import type { RequestHandler } from "express";
import httpStatus from "http-status";

import { getApiConfig } from "../config";
import { ApiError } from "../utils/ApiError";

export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  skipSuccessfulRequests: true,
});

/**
 * A limiter for one upload route, keyed by the client address and counting
 * every request, refused ones included. It has its own store: create one per
 * route and per app. The limit is read from the config on every request.
 */
export const createUploadLimiter = (
  bucket: "public" | "session"
): RequestHandler =>
  rateLimit({
    windowMs: getApiConfig().uploadRateLimit.windowSeconds * 1000,
    limit: () => getApiConfig().uploadRateLimit[bucket],
    standardHeaders: "draft-7",
    legacyHeaders: false,
    handler: (_req, _res, next) => {
      // no "Connection: close" here: closing while the client still sends a
      // large body makes it see a reset instead of this answer
      next(new ApiError(httpStatus.TOO_MANY_REQUESTS, "Too many uploads"));
    },
  });

const d = {
  authLimiter,
};
export default d;
