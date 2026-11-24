import morgan from "morgan";
import type { Response, Request } from "express";
import { GRAPHQL_PATH } from "../server.js";
import { logger } from "../services/serviceLogging.js";

morgan.token("message", (_req: Request, res: Response) => {
  return res?.locals?.lastErr && res?.locals?.lastErr?.name
    ? `- message: ${res?.locals?.lastErr?.name}: ${res?.locals?.lastErr?.message}`
    : "";
});

morgan.token("stack", (_req: Request, res: Response) => {
  if (process?.env?.NODE_ENV !== "development") return "";

  if (
    !res?.locals?.lastErr ||
    (["Error", "ApiError"].includes(res?.locals?.lastErr?.name) &&
      res?.locals?.lastErr?.message === "Not found")
  )
    return "";

  return `${"\n"}STACK: ${res?.locals?.lastErr?.stack}`;
});

const getIpFormat = () =>
  process.env.NODE_ENV === "production" ? ":remote-addr - " : "";

export const morganSuccessHandler = morgan(
  `${getIpFormat()}:method :url :status - :response-time ms`,
  {
    skip: (req: Request, res: Response) => {
      return res.statusCode >= 400 || req.originalUrl === GRAPHQL_PATH;
    },
    stream: { write: (message) => logger.info(message.trim()) },
  }
);

// Only 5xx answers are application errors. A 429 (rate limit hit) is a warning;
// every other 4xx is the client's problem and is logged as debug only.
const errorLogLevel = (statusCode: number) => {
  if (statusCode >= 500) return "error";
  if (statusCode === 429) return "warn";
  return "debug";
};

const errorLogLine = morgan.compile<Request, Response>(
  `${getIpFormat()}:method :url :status - :response-time ms :message :stack`
);

// the format function writes the line itself (the stream cannot see the status);
// returning null tells morgan that there is nothing left to write
export const morganErrorHandler = morgan<Request, Response>(
  (tokens, req, res) => {
    const line = errorLogLine(tokens, req, res);
    if (line) logger[errorLogLevel(res.statusCode)](line.trim());
    return null;
  },
  {
    skip: (_req, res) => res.statusCode < 400,
  }
);

const defaults = {
  logger,
  morganSuccessHandler,
  morganErrorHandler,
};

export default defaults;
