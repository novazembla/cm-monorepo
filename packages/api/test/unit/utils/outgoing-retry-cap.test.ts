/**
 * The geocoding clients wait through the capped retry delay: a geocoder that answers 429 with
 * `Retry-After: 120` makes the client compute a 20 s wait, not 120 s. The delay module is
 * wrapped so it records the real value and returns 0, so the test does not wait.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import {
  type ApiConfigOverwrite,
  getApiConfig,
  updateApiConfig,
} from "../../../src/config";
import { GeoCoderNominatim } from "../../../src/utils/geocoding";
import { featureCollection } from "../../support/geocoder";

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

type GeocoderQuery = Parameters<GeoCoderNominatim["query"]>[0];
interface GeocoderResult {
  features: { properties: { title: string } }[];
}

const savedUrls = { ...getApiConfig().geoCodingBaseUrls };
const servers: Server[] = [];

afterEach(async () => {
  updateApiConfig({ geoCodingBaseUrls: savedUrls } as ApiConfigOverwrite);
  computed.delays = [];
  while (servers.length) {
    const server = servers.pop();
    if (server) await new Promise<void>((ok) => server.close(() => ok()));
  }
});

describe("geocoding client retry delay", () => {
  it("a 429 with Retry-After: 120 makes the client wait 20 s (the cap), not 120 s, before the next attempt", async () => {
    let count = 0;
    const server = createServer((_req, res) => {
      count += 1;
      if (count === 1) {
        res.writeHead(429, { "retry-after": "120" });
        res.end("slow down");
        return;
      }
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify(
          featureCollection([{ lat: 52.52, lng: 13.405, title: "Capped" }])
        )
      );
    });
    servers.push(server);
    await new Promise<void>((ok) => server.listen(0, "127.0.0.1", () => ok()));
    const port = (server.address() as AddressInfo).port;
    updateApiConfig({
      geoCodingBaseUrls: { nominatim: `http://127.0.0.1:${port}/` },
    } as ApiConfigOverwrite);

    const result = (await new GeoCoderNominatim().query({
      street1: "Alexanderplatz",
    } as GeocoderQuery)) as unknown as GeocoderResult;

    expect(count).toBe(2);
    expect(computed.delays).toEqual([20_000]);
    expect(result.features.map((f) => f.properties.title)).toEqual(["Capped"]);
  });
});
