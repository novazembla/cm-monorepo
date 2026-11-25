import closeWithGrace from "close-with-grace";

import { logger } from "./services/serviceLogging.js";

/** One step of the shutdown (stop the cron jobs, close a server, …); it logs its own line. */
type ShutdownHandler = () => unknown;

/** How long the shutdown handlers may take before the process is ended anyway (exit code 1). */
const SHUTDOWN_TIMEOUT_MS = 10_000;

/**
 * close-with-grace also listens to these; they keep Node's defaults (SIGUSR2 is used by tools
 * for other purposes, and `beforeExit` is not an end the API asks for). What is left:
 * SIGTERM, SIGINT, SIGHUP, uncaughtException and unhandledRejection.
 */
const SKIPPED_EVENTS: closeWithGrace.AllEvents[] = [
  "SIGQUIT",
  "SIGILL",
  "SIGTRAP",
  "SIGABRT",
  "SIGBUS",
  "SIGFPE",
  "SIGSEGV",
  "SIGUSR2",
  "beforeExit",
];

const textOf = (value: unknown) =>
  value instanceof Error ? (value.stack ?? String(value)) : String(value);

const writeStderr = (text: string) => {
  process.stderr.write(text.endsWith("\n") ? text : `${text}\n`);
};

const runShutdownHandlers = async (handlers: ShutdownHandler[]) => {
  for (const handler of handlers) {
    try {
      await handler();
    } catch (err) {
      writeStderr(`A shutdown step failed: ${textOf(err)}`);
    }
  }
};

/**
 * Installs the end of the API process on the real `process` (close-with-grace):
 * - SIGTERM, SIGINT, SIGHUP: the shutdown handlers run in order, then exit code 0;
 * - an uncaught exception or an unhandled rejection: written to stderr (the stack, or the
 *   rejection's reason; a rejection is also logged), the same handlers run, then exit code 1;
 * - handlers that take longer than `timeoutMs`, or a second signal or error meanwhile: exit code 1.
 * Returns `uninstall()`, which removes every listener it added.
 */
export const installProcessLifetime = (
  shutdownHandlers: ShutdownHandler[],
  timeoutMs: number = SHUTDOWN_TIMEOUT_MS
) => {
  // close-with-grace hands over only the reason of an unhandled rejection; the promise is
  // recorded here, before its own listener runs
  let rejection: { reason: unknown; promise: Promise<unknown> } | undefined;
  const recordRejection = (reason: unknown, promise: Promise<unknown>) => {
    rejection = { reason, promise };
  };
  process.on("unhandledRejection", recordRejection);

  const lifetime = closeWithGrace(
    {
      delay: timeoutMs,
      logger: false,
      skip: SKIPPED_EVENTS,
      onTimeout: (delay) =>
        writeStderr(`The shutdown did not finish within ${delay} ms`),
      onSecondSignal: (signal) =>
        writeStderr(`Received ${signal} again during the shutdown`),
      onSecondError: (err) =>
        writeStderr(`Another error during the shutdown: ${textOf(err)}`),
    },
    async ({ signal, err, manual }) => {
      const failed = !signal && !manual;
      if (signal) {
        logger.info(`Received ${signal}, shutting down`);
      } else if (failed && rejection && rejection.reason === err) {
        const message = `"Unhandled Rejection at: Promise ${String(
          rejection.promise
        )} reason: ${textOf(err)}`;
        writeStderr(message);
        logger.error(message);
      } else if (failed) {
        // winston's own exception handler (`handleExceptions` on its file transports) already
        // logs an uncaught exception with its stack; only stderr is written here
        writeStderr(textOf(err));
      }

      await runShutdownHandlers(shutdownHandlers);

      // close-with-grace exits with 1 only for a truthy error; `throw undefined` or a rejection
      // without a reason must end with 1 too
      if (failed && !err)
        throw new Error("The process ended after an error without a value");
    }
  );

  return {
    uninstall: () => {
      lifetime.uninstall();
      process.removeListener("unhandledRejection", recordRejection);
    },
  };
};
