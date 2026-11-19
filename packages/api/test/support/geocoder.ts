/**
 * Geocoder stub servers on loopback, wired in through seam N4
 * (`apiConfig.geoCodingBaseUrls`). One stub per provider; each records every request.
 *
 *   const nominatim = await startGeocoderStub("nominatim");          // default: one Berlin feature
 *   const here = await startGeocoderStub("here", { body: { items: [] } });
 *   const config = { ...geocoderConfig(nominatim, here),             // { geoCodingBaseUrls: { nominatim: "http://127.0.0.1:…/", here: … } }
 *                    geoCodingProvider: { autocomplete: "here", import: "nominatim" } };
 *   (do not spread several `stub.apiConfig` objects: each has its own geoCodingBaseUrls key)
 *   await runScript("processLocationDataImportFile", [`--importId=${id}`], { config });   // or updateApiConfig(config)
 *   nominatim.requests          // [{ method, path: "/search?street=…&format=geojson&limit=10", query: URLSearchParams, headers }]
 *   nominatim.respondWith({ status: 500 });                         // every following request
 *   nominatim.respondSequence([{ status: 503 }, { body: featureCollection([...]) }]);   // one per request, last repeats
 *   nominatim.respondWith({ destroy: true });                       // socket destroyed (ECONNRESET)
 *   nominatim.respondWith({ delayMs: 2000 });                       // slow answer ("timeout" mode)
 *   await nominatim.close();                                        // also closed in the file's afterAll
 *
 * Notes: the provider clients use axios-retry (3 retries) – a 5xx or a destroyed socket
 * shows up as 4 requests. The clients set no timeout, so a stub that never answered would
 * hang the test: "timeout" mode is a delay, never an endless hang; close() ends open
 * sockets. HERE needs HERE_API_KEY (TEST_ENV sets it empty; pass env to runScript).
 */
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo, Socket } from "node:net";
import { onFileTeardown } from "./db";

export type GeocoderProvider = "here" | "nominatim" | "komoot";

export interface StubResponse {
  status?: number;
  body?: unknown;
  raw?: string;
  delayMs?: number;
  /** Destroy the socket without an HTTP answer. */
  destroy?: boolean;
}

export interface GeocoderStub {
  provider: GeocoderProvider;
  url: string;
  /** For updateApiConfig / runScript({ config }) / startTestApi({ config }). */
  apiConfig: { geoCodingBaseUrls: Partial<Record<GeocoderProvider, string>> };
  requests: { method: string; path: string; query: URLSearchParams; headers: IncomingMessage["headers"] }[];
  respondWith(r: StubResponse): void;
  respondSequence(rs: StubResponse[]): void;
  close(): Promise<void>;
}

/** GeoJSON FeatureCollection (Nominatim `format=geojson`, Photon). */
export const featureCollection = (points: { lat: number; lng: number; title?: string }[]) => ({
  type: "FeatureCollection",
  features: points.map((p) => ({
    type: "Feature",
    geometry: { type: "Point", coordinates: [p.lng, p.lat] },
    properties: { display_name: p.title ?? "Stub", name: p.title ?? "Stub" },
  })),
});

/** HERE geocode response shape. */
export const hereItems = (points: { lat: number; lng: number; title?: string }[]) => ({
  items: points.map((p) => ({ title: p.title ?? "Stub", position: { lat: p.lat, lng: p.lng }, address: { label: p.title ?? "Stub" } })),
});

const BERLIN = [{ lat: 52.52, lng: 13.405, title: "Stub Berlin" }];

export const defaultGeocoderBody = (provider: GeocoderProvider) => (provider === "here" ? hereItems(BERLIN) : featureCollection(BERLIN));

export async function startGeocoderStub(provider: GeocoderProvider, initial: StubResponse = {}): Promise<GeocoderStub> {
  let queue: StubResponse[] = [];
  let fallback: StubResponse = { body: defaultGeocoderBody(provider), ...initial };
  const requests: GeocoderStub["requests"] = [];
  const sockets = new Set<Socket>();

  const server = createServer((req: IncomingMessage, res: ServerResponse) => {
    const u = new URL(req.url ?? "/", "http://stub");
    requests.push({ method: req.method ?? "GET", path: req.url ?? "/", query: u.searchParams, headers: req.headers });
    const r = queue.length > 1 ? queue.shift()! : queue[0] ?? fallback;
    const answer = () => {
      if (r.destroy) {
        req.socket.destroy();
        return;
      }
      const body = r.raw ?? JSON.stringify(r.body ?? defaultGeocoderBody(provider));
      res.writeHead(r.status ?? 200, { "content-type": "application/json" });
      res.end(body);
    };
    if (r.delayMs) setTimeout(answer, r.delayMs);
    else answer();
  });
  server.on("connection", (s) => {
    sockets.add(s);
    s.on("close", () => sockets.delete(s));
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", () => ok()));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;

  let closed = false;
  const close = async () => {
    if (closed) return;
    closed = true;
    for (const s of sockets) s.destroy();
    await new Promise<void>((ok) => server.close(() => ok()));
  };
  try {
    onFileTeardown(close); // integration project: closed in the file's afterAll
  } catch {
    // unit project (no test DB): close() yourself
  }

  return {
    provider,
    url,
    apiConfig: { geoCodingBaseUrls: { [provider]: url } },
    requests,
    respondWith: (r) => {
      queue = [];
      fallback = r;
    },
    respondSequence: (rs) => {
      queue = [...rs];
    },
    close,
  };
}

/** One config overwrite pointing every given provider at its stub. */
export const geocoderConfig = (...stubs: GeocoderStub[]) => ({
  geoCodingBaseUrls: Object.assign({}, ...stubs.map((s) => s.apiConfig.geoCodingBaseUrls)) as Partial<Record<GeocoderProvider, string>>,
});
