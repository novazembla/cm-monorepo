import type { RequestHandler } from "express";

/**
 * Lets a POST through only when its body is JSON. A form post (urlencoded,
 * multipart, plain text) is a request a browser sends across sites without a
 * preflight, so it must never reach the GraphQL server. The global body parsers
 * have already read such a body when this runs.
 */
export const requireJsonPost: RequestHandler = (req, res, next) => {
  if (req.is("application/json")) {
    next();
    return;
  }

  res.status(415).json({
    errors: [
      {
        message: "Only application/json is accepted for POST requests",
        extensions: { code: "BAD_REQUEST" },
      },
    ],
  });
};

export default requireJsonPost;
