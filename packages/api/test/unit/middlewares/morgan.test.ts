/**
 * Log levels of the request log written by `middlewares/morgan.ts`: answers below 400
 * are info, 429 (rate limit) is a warning, every other 4xx is debug, 5xx is an error.
 * A tiny Express app on loopback with the two morgan handlers; the winston logger is
 * spied on, nothing is written to the log files.
 */
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import express from "express";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

vi.mock("../../../src/server", () => ({ GRAPHQL_PATH: "/graphql" }));

import {
  morganErrorHandler,
  morganSuccessHandler,
} from "../../../src/middlewares/morgan";
import { logger } from "../../../src/services/serviceLogging";

const levels = ["error", "warn", "info", "debug"] as const;
const spies = Object.fromEntries(
  levels.map((level) => [level, vi.spyOn(logger, level)])
) as Record<(typeof levels)[number], ReturnType<typeof vi.spyOn>>;

let server: Server;
let baseUrl: string;

beforeAll(async () => {
  const app = express();
  app.use(morganSuccessHandler);
  app.use(morganErrorHandler);
  app.get("/status/:code", (req, res) => {
    res.status(Number(req.params.code)).send("x");
  });
  await new Promise<void>((resolve) => {
    server = app.listen(0, "127.0.0.1", () => resolve());
  });
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
});

beforeEach(() => {
  levels.forEach((level) => {
    spies[level].mockClear();
  });
});

// the request line ends up at exactly one level, and only there
const expectLoggedAt = async (
  status: number,
  level: (typeof levels)[number]
) => {
  const res = await fetch(`${baseUrl}/status/${status}`);
  expect(res.status).toBe(status);
  await vi.waitFor(() => {
    const all = levels.flatMap((l) => spies[l].mock.calls);
    expect(all.length).toBeGreaterThan(0);
  });
  const lines = (l: (typeof levels)[number]) =>
    spies[l].mock.calls.filter((c: unknown[]) =>
      String(c[0]).includes(`GET /status/${status} ${status}`)
    );
  expect(lines(level)).toHaveLength(1);
  levels
    .filter((l) => l !== level)
    .forEach((l) => {
      expect(lines(l), `also logged as ${l}`).toHaveLength(0);
    });
};

describe("request log levels", () => {
  it("logs a 200 answer as info", async () => {
    await expectLoggedAt(200, "info");
  });

  it("logs a 404 answer as debug, not as an error", async () => {
    await expectLoggedAt(404, "debug");
  });

  it("logs a 400 answer as debug", async () => {
    await expectLoggedAt(400, "debug");
  });

  it("logs a 401 answer as debug", async () => {
    await expectLoggedAt(401, "debug");
  });

  it("logs a 429 answer as a warning", async () => {
    await expectLoggedAt(429, "warn");
  });

  it("logs a 500 answer as an error", async () => {
    await expectLoggedAt(500, "error");
  });

  it("logs a 503 answer as an error", async () => {
    await expectLoggedAt(503, "error");
  });
});
