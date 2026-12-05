/**
 * Geocoder stubs for e2e (Nominatim + HERE on loopback). stack.ts starts them before the API,
 * points `geoCodingBaseUrls` and both `geoCodingProvider` keys at them (komoot at the refused
 * black-hole URL) and writes their URLs into e2e/.state.json (`geocoder`). The location job
 * scripts (support/jobs.ts) get the same wiring. No geocoding request ever leaves loopback.
 *
 * In a spec (Playwright process) script the answers and read the requests over loopback:
 *
 *   import { e2eGeocoder, resetGeocoderStubs, featureCollection, hereItems } from "../../support/geocoder";
 *   test.beforeEach(async () => { await resetGeocoderStubs(); });   // default answers, empty request logs
 *   await e2eGeocoder("nominatim").respondWith({ body: featureCollection([{ lat: 52.5163, lng: 13.3777, title: "Pariser Platz 1" }]) });
 *   await e2eGeocoder("here").respondSequence([{ status: 503 }, { body: hereItems([...]) }]);
 *   const reqs = await e2eGeocoder("nominatim").requests();          // [{ method, path, query: { q: "…" } }]
 *
 * Which client uses which stub: the admin address search (`geocode` query) uses Nominatim
 * (`autocomplete: "nominatim"`); the location suggestion and the location import use HERE
 * (`import: "here"`), as packages/api/test/fixtures/site-config/culturemap.js sets them. Default answers: one Berlin point.
 * Stubs live as long as the e2e API (one per `test:e2e` run); there is no hold() in e2e.
 */
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import type { AddressInfo } from "node:net";
import { readFileSync } from "node:fs";
import {
  defaultGeocoderBody,
  featureCollection,
  hereItems,
  startGeocoderStub,
  type GeocoderStub,
  type StubResponse,
} from "../../packages/api/test/support/geocoder";
import { BLACKHOLE } from "../../packages/api/test/support/env";
import { STATE_FILE } from "../paths";

export { featureCollection, hereItems, type StubResponse };

export type E2eGeocoderProvider = "nominatim" | "here";

/** Written into e2e/.state.json by stack.ts (key `geocoder`). */
export interface E2eGeocoderState {
  nominatim: string;
  here: string;
  control: string;
}

/** HERE needs a key; the stub does not check it. */
export const E2E_HERE_API_KEY = "e2e-stub-key";

/** Config overwrite pointing the API (or a job) at the stubs; both provider keys are set (as in the test site config). */
export const e2eGeocoderApiConfig = (s: E2eGeocoderState) => ({
  geoCodingBaseUrls: {
    nominatim: s.nominatim,
    here: s.here,
    komoot: `${BLACKHOLE}/`,
  },
  geoCodingProvider: { autocomplete: "nominatim", import: "here" },
});

/** stack.ts only: start both stubs and the control server (loopback, ephemeral ports). */
export async function startE2eGeocoderStubs(): Promise<E2eGeocoderState> {
  const stubs: Record<E2eGeocoderProvider, GeocoderStub> = {
    nominatim: await startGeocoderStub("nominatim"),
    here: await startGeocoderStub("here"),
  };

  const readBody = (req: IncomingMessage) =>
    new Promise<unknown>((ok, fail) => {
      let raw = "";
      req.on("data", (d) => (raw += d));
      req.on("end", () => {
        try {
          ok(raw ? JSON.parse(raw) : undefined);
        } catch (err) {
          fail(err);
        }
      });
    });

  const control = createServer(
    async (req: IncomingMessage, res: ServerResponse) => {
      const [, provider, action] = (req.url ?? "").split("/");
      const send = (status: number, body: unknown) => {
        res.writeHead(status, { "content-type": "application/json" });
        res.end(JSON.stringify(body));
      };
      try {
        if (provider === "reset" && req.method === "POST") {
          for (const p of Object.keys(stubs) as E2eGeocoderProvider[]) {
            stubs[p].requests.length = 0;
            stubs[p].respondWith({ body: defaultGeocoderBody(p) });
          }
          return send(200, { ok: true });
        }
        const stub = stubs[provider as E2eGeocoderProvider];
        if (!stub) return send(404, { error: `unknown provider ${provider}` });
        if (action === "requests" && req.method === "GET")
          return send(
            200,
            stub.requests.map((r) => ({
              method: r.method,
              path: r.path,
              query: Object.fromEntries(r.query),
            }))
          );
        if (action === "respondWith" && req.method === "POST") {
          stub.respondWith((await readBody(req)) as StubResponse);
          return send(200, { ok: true });
        }
        if (action === "respondSequence" && req.method === "POST") {
          stub.respondSequence((await readBody(req)) as StubResponse[]);
          return send(200, { ok: true });
        }
        return send(404, { error: `unknown action ${req.method} ${req.url}` });
      } catch (err) {
        return send(500, {
          error: (err as { message?: string })?.message ?? String(err),
        });
      }
    }
  );
  await new Promise<void>((ok) => control.listen(0, "127.0.0.1", () => ok()));

  return {
    nominatim: stubs.nominatim.url,
    here: stubs.here.url,
    control: `http://127.0.0.1:${(control.address() as AddressInfo).port}`,
  };
}

/** The stubs' URLs from e2e/.state.json (throws when the stack did not start them). */
export function readGeocoderState(): E2eGeocoderState {
  const state = JSON.parse(readFileSync(STATE_FILE, "utf8"));
  if (!state.geocoder)
    throw new Error(
      "e2e/.state.json has no geocoder stubs – is the stack from this round running?"
    );
  return state.geocoder as E2eGeocoderState;
}

const call = async (path: string, init?: RequestInit) => {
  const res = await fetch(`${readGeocoderState().control}${path}`, init);
  const body = await res.json();
  if (!res.ok)
    throw new Error(
      `geocoder control ${path}: ${res.status} ${JSON.stringify(body)}`
    );
  return body;
};

const post = (path: string, body?: unknown) =>
  call(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

/** Script one stub from a spec. */
export function e2eGeocoder(provider: E2eGeocoderProvider) {
  return {
    respondWith: (r: StubResponse) => post(`/${provider}/respondWith`, r),
    respondSequence: (rs: StubResponse[]) =>
      post(`/${provider}/respondSequence`, rs),
    requests: (): Promise<
      { method: string; path: string; query: Record<string, string> }[]
    > => call(`/${provider}/requests`),
  };
}

/** Both stubs back to their default answer (one Berlin point), request logs emptied. */
export const resetGeocoderStubs = () => post("/reset");
