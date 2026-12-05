/**
 * Outgoing HTTP retries (geocoding clients and the berlin.de calendar import): network
 * errors, 5xx and 429 are retried up to three times; a `Retry-After` of the answer sets the
 * wait before the next attempt, but never more than 20 s. The geocoding client runs against
 * loopback servers; the 20 s cap is asserted on the computed delay, so no test waits for it.
 */
import { afterEach, describe, expect, it } from "vitest";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { AxiosError, AxiosHeaders, type AxiosResponse } from "axios";
import {
  type ApiConfigOverwrite,
  getApiConfig,
  updateApiConfig,
} from "../../../src/config";
import { GeoCoderNominatim } from "../../../src/utils/geocoding";
import {
  MAX_RETRY_DELAY_MS,
  cappedExponentialDelay,
  retryAfterDelay,
} from "../../../src/utils/retryDelay";
import {
  featureCollection,
  startGeocoderStub,
  type GeocoderStub,
} from "../../support/geocoder";

type GeocoderQuery = Parameters<GeoCoderNominatim["query"]>[0];
interface GeocoderResult {
  features: { properties: { title: string } }[];
}

const savedUrls = { ...getApiConfig().geoCodingBaseUrls };
const stubs: GeocoderStub[] = [];
const servers: Server[] = [];

afterEach(async () => {
  updateApiConfig({ geoCodingBaseUrls: savedUrls } as ApiConfigOverwrite);
  while (stubs.length) {
    const stub = stubs.pop();
    if (stub) await stub.close();
  }
  while (servers.length) {
    const server = servers.pop();
    if (server) await new Promise<void>((ok) => server.close(() => ok()));
  }
});

const answeredWith = (status: number, headers: Record<string, string> = {}) =>
  new AxiosError("answered", "ERR_BAD_RESPONSE", undefined, undefined, {
    status,
    statusText: "",
    headers,
    config: { headers: new AxiosHeaders() },
    data: "",
  } as AxiosResponse);

const point = { lat: 52.52, lng: 13.405, title: "Retried Berlin" };

describe("geocoding client retries", () => {
  it("a geocoder that answers 429 once and then 200 is asked again, and its result is returned", async () => {
    const stub = await startGeocoderStub("nominatim");
    stubs.push(stub);
    stub.respondSequence([
      { status: 429, raw: "slow down" },
      { body: featureCollection([point]) },
    ]);
    updateApiConfig({
      geoCodingBaseUrls: { nominatim: stub.url },
    } as ApiConfigOverwrite);

    const result = (await new GeoCoderNominatim().query({
      street1: "Alexanderplatz",
    } as GeocoderQuery)) as unknown as GeocoderResult;

    expect(stub.requests).toHaveLength(2);
    expect(result.features.map((f) => f.properties.title)).toEqual([
      "Retried Berlin",
    ]);
  });

  it("a 429 with Retry-After: 1 is retried only after about a second", async () => {
    const arrivals: number[] = [];
    const server = createServer((_req, res) => {
      arrivals.push(Date.now());
      if (arrivals.length === 1) {
        res.writeHead(429, { "retry-after": "1" });
        res.end("slow down");
        return;
      }
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify(featureCollection([point])));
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

    expect(arrivals).toHaveLength(2);
    expect(arrivals[1] - arrivals[0]).toBeGreaterThanOrEqual(950);
    expect(result.features).toHaveLength(1);
  });
});

describe("retry delay", () => {
  it("the cap is 20 seconds", () => {
    expect(MAX_RETRY_DELAY_MS).toBe(20_000);
  });

  it("without Retry-After the clients retry at once, as before", () => {
    expect(retryAfterDelay(1, answeredWith(429))).toBe(0);
    expect(retryAfterDelay(1, answeredWith(503))).toBe(0);
  });

  it("a Retry-After in seconds sets the wait", () => {
    expect(retryAfterDelay(1, answeredWith(429, { "retry-after": "3" }))).toBe(
      3000
    );
  });

  it("a Retry-After above 20 s is cut to 20 s (seconds and HTTP-date form)", () => {
    expect(
      retryAfterDelay(1, answeredWith(429, { "retry-after": "120" }))
    ).toBe(20_000);
    const inOneHour = new Date(Date.now() + 3_600_000).toUTCString();
    expect(
      retryAfterDelay(1, answeredWith(429, { "retry-after": inOneHour }))
    ).toBe(20_000);
  });

  it("the exponential delay honours a long Retry-After but never exceeds 20 s", () => {
    for (let retry = 1; retry <= 3; retry += 1) {
      expect(
        cappedExponentialDelay(
          retry,
          answeredWith(429, { "retry-after": "3600" })
        )
      ).toBe(20_000);
    }
  });

  it("the exponential delay without Retry-After grows from 200 ms per retry", () => {
    const first = cappedExponentialDelay(1, answeredWith(503));
    expect(first).toBeGreaterThanOrEqual(200);
    expect(first).toBeLessThanOrEqual(240);
    const third = cappedExponentialDelay(3, answeredWith(503));
    expect(third).toBeGreaterThanOrEqual(800);
    expect(third).toBeLessThanOrEqual(960);
  });
});
