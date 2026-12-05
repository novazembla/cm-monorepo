/**
 * Local HTTP server for the berlin.de feed (test plan §5/§6). 127.0.0.1, ephemeral port.
 *
 *   const feed = await startFixtureServer({ body: loadBerlinBase() });   // 200 application/json
 *   await runScript("import.berlin.de.calendar", [], { config: { eventDataImportUrl: feed.url } });
 *   feed.requests            // [{ method, path, headers }]  (User-Agent etc.)
 *   feed.respondWith({ status: 503 });                                   // every following request
 *   feed.respondSequence([{ status: 500 }, { status: 500 }, { body: feed2 }]);   // one per request, last repeats
 *   feed.respondWith({ raw: "<html>error</html>", contentType: "text/html" });
 *   feed.respondWith({ raw: "null" });
 *   const deadUrl = await refusedUrl();                                  // connection refused
 *   await feed.close();
 *
 *   loadBerlinBase()  -> deep copy of fixtures/berlin-de/base.json
 *   loadBerlinMeta()  -> base.meta.json ({ recordedAt, counts, missingRoles, … })
 *   loadBerlinIndex() -> index.json (role -> event_id)
 */
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import type { AddressInfo } from "node:net";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { FIXTURES } from "./paths";

export interface FixtureResponse {
  status?: number;
  /** Serialised as JSON. */
  body?: unknown;
  /** Sent as is (takes precedence over body). */
  raw?: string;
  contentType?: string;
  delayMs?: number;
}

export interface FixtureServer {
  url: string;
  requests: {
    method: string;
    path: string;
    headers: IncomingMessage["headers"];
  }[];
  respondWith(r: FixtureResponse): void;
  respondSequence(rs: FixtureResponse[]): void;
  close(): Promise<void>;
}

export async function startFixtureServer(
  initial: FixtureResponse = { body: { events: {} } },
  path = "/land/kalender/json.php?c=5"
): Promise<FixtureServer> {
  let queue: FixtureResponse[] = [initial];
  const requests: FixtureServer["requests"] = [];

  const server = createServer(
    async (req: IncomingMessage, res: ServerResponse) => {
      requests.push({
        method: req.method ?? "GET",
        path: req.url ?? "/",
        headers: req.headers,
      });
      const r = (queue.length > 1 ? queue.shift() : undefined) ?? queue[0];
      if (r.delayMs) await new Promise((ok) => setTimeout(ok, r.delayMs));
      const payload =
        r.raw !== undefined ? r.raw : JSON.stringify(r.body ?? null);
      res.writeHead(r.status ?? 200, {
        "content-type": r.contentType ?? "application/json; charset=utf-8",
      });
      res.end(payload);
    }
  );
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", () => ok()));
  const { port } = server.address() as AddressInfo;

  return {
    url: `http://127.0.0.1:${port}${path}`,
    requests,
    respondWith: (r) => {
      queue = [r];
    },
    respondSequence: (rs) => {
      if (!rs.length) throw new Error("respondSequence: empty");
      queue = [...rs];
    },
    close: () =>
      new Promise<void>((ok) => {
        server.closeAllConnections?.();
        server.close(() => ok());
      }),
  };
}

/** A loopback URL on a port that is closed again: requests get ECONNREFUSED. */
export async function refusedUrl(
  path = "/land/kalender/json.php?c=5"
): Promise<string> {
  const s = createServer();
  await new Promise<void>((ok) => s.listen(0, "127.0.0.1", () => ok()));
  const { port } = s.address() as AddressInfo;
  await new Promise<void>((ok) => s.close(() => ok()));
  return `http://127.0.0.1:${port}${path}`;
}

const BERLIN = resolve(FIXTURES, "berlin-de");
const readJson = (f: string) =>
  JSON.parse(readFileSync(resolve(BERLIN, f), "utf8"));

// biome-ignore lint/suspicious/noExplicitAny: recorded JSON; each test types the part it reads
export const loadBerlinBase = (): any => readJson("base.json");
// biome-ignore lint/suspicious/noExplicitAny: recorded JSON; each test types the part it reads
export const loadBerlinMeta = (): any => readJson("base.meta.json");
export const loadBerlinIndex = (): Record<string, number | number[]> =>
  readJson("index.json");
