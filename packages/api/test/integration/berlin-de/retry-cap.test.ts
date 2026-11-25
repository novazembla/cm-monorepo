/**
 * The berlin.de calendar fetch waits through the capped retry delay: a feed that answers 429
 * with `Retry-After: 120` on every attempt makes the import compute a 20 s wait before each of
 * its three retries, not 120 s. The delay module is wrapped so it records the real value and
 * returns 0, so the test does not wait.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { DataImportStatus } from "../../support/factories";
import { freezeAt, importOwner, importRows, syncSettled } from "./sync-helpers";

const computed = vi.hoisted(() => ({ delays: [] as number[] }));

vi.mock("../../../src/utils/retryDelay", async (importOriginal) => {
  const real =
    await importOriginal<typeof import("../../../src/utils/retryDelay")>();
  return {
    ...real,
    retryAfterDelay: (...args: Parameters<typeof real.retryAfterDelay>) => {
      computed.delays.push(real.retryAfterDelay(...args));
      return 0;
    },
  };
});

const servers: Server[] = [];

afterEach(async () => {
  computed.delays = [];
  while (servers.length) {
    const server = servers.pop();
    if (server) await new Promise<void>((ok) => server.close(() => ok()));
  }
});

describe("berlin.de sync – retry delay", () => {
  beforeEach(async () => {
    freezeAt("08:00");
    await importOwner();
  });

  it("a feed answering 429 with Retry-After: 120 is retried three times after a 20 s wait each (the cap), then the run ends ERROR", async () => {
    let count = 0;
    const server = createServer((_req, res) => {
      count += 1;
      res.writeHead(429, {
        "retry-after": "120",
        "content-type": "text/plain",
      });
      res.end("slow down");
    });
    servers.push(server);
    await new Promise<void>((ok) => server.listen(0, "127.0.0.1", () => ok()));
    const port = (server.address() as AddressInfo).port;

    await syncSettled({ url: `http://127.0.0.1:${port}/` });

    expect(count).toBe(4);
    expect(computed.delays).toEqual([20_000, 20_000, 20_000]);
    const rows = await importRows();
    expect(rows.map((x) => x.status)).toEqual([DataImportStatus.ERROR]);
  });
});
